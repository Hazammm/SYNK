// Writes the Excel reports, with native charts that the common npm spreadsheet libraries cannot make.
// It covers what the Time and Sprint reports need, tables with totals and a chart beside each one, and no more.

export type Value = string | number | null;
export type Style = "title" | "subtitle" | "heading" | "head" | "headRight" | "label" | "text" | "muted" | "stat" | "date" | "time" | "count" | "decimal" | "hours" | "percent";
export type Column = { head: string; style?: Style; total?: "SUM" | "AVERAGE" };
// `series` holds column numbers: the main series and, on a line chart, the one it is compared with. The first column has
// the labels. Without `alt`, a chart is described to screen readers by its title, labels and values.
export type Chart = { kind: "column" | "bar" | "line"; title: string; series: number[]; alt?: string };
export type Table = { heading?: string; columns: Column[]; rows: Value[][]; chart?: Chart };
// A sheet with a title is a report. One without is plain data, with a frozen header row and a filter.
// Names are fixed words, so formulas can use them without quotes.
export type Sheet = { name: "Report" | "Entries" | "Tickets"; widths: number[]; title?: string; subtitle?: string; tables: Table[] };

const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const DRAWING = "http://schemas.openxmlformats.org/drawingml/2006";
const OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const INK = "19201D", MUTED = "5D6662", GREEN = "17785F", GREY = "878F8B", RULE = "E3E7E4";

// Characters that XML forbids, such as control codes and halves of an emoji, would make Excel refuse the file.
export const escapeXml = (text: string) => text.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
  .replace(/[&<>"]/g, char => `&#${char.charCodeAt(0)};`);

// Excel stores a moment as days since 30 December 1899 on the wall clock, so the reader's own time zone goes in first.
export const serial = (date: Date) => (date.getTime() - date.getTimezoneOffset() * 60_000) / 86_400_000 + 25_569;
export const serialDay = (date: Date) => Math.floor(serial(date));
const letter = (column: number) => String.fromCharCode(65 + column);

/* Zip container */

const CRC = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value;
});
function crc32(data: Uint8Array) {
  let crc = -1;
  for (const byte of data) crc = CRC[(crc ^ byte) & 255] ^ (crc >>> 8);
  return ~crc >>> 0;
}
const u16 = (...values: number[]) => values.flatMap(value => [value & 255, value >>> 8 & 255]);
const u32 = (...values: number[]) => values.flatMap(value => u16(value, value >>> 16));

// Files are stored without compression, which keeps this short; the reports are small.
export function zip(files: [name: string, content: string][]): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder(), parts: Uint8Array[] = [], directory: Uint8Array[] = [];
  let size = 0;
  for (const [name, content] of files) {
    const path = encoder.encode(name), data = encoder.encode(content);
    // In both headers: version 2.0, no flags, stored, 1 January 1980, checksum, sizes and name length.
    const info = [...u16(20, 0, 0, 0, 33), ...u32(crc32(data), data.length, data.length), ...u16(path.length, 0)];
    parts.push(Uint8Array.from([...u32(0x04034b50), ...info, ...path]), data);
    directory.push(Uint8Array.from([...u32(0x02014b50), ...u16(20), ...info, ...u16(0, 0, 0), ...u32(0, size), ...path]));
    size += 30 + path.length + data.length;
  }
  const directorySize = directory.reduce((sum, part) => sum + part.length, 0);
  const end = Uint8Array.from([...u32(0x06054b50), ...u16(0, 0, files.length, files.length), ...u32(directorySize, size), ...u16(0)]);
  const bytes = new Uint8Array(size + directorySize + end.length);
  let at = 0;
  for (const part of [...parts, ...directory, end]) { bytes.set(part, at); at += part.length; }
  return bytes;
}

/* Styles */

const FONTS: [size: number, color: string, bold?: true][] = [[11, INK], [11, INK, true], [11, MUTED], [11, "136B55", true], [13, INK, true], [18, INK, true]];
// `font`, `fill` and `border` are positions in the lists that stylesXml writes. `typed` marks text that comes from people.
const STYLES: Record<Style, { font?: number; fill?: number; border?: number; right?: true; typed?: true; wrap?: true; format?: string }> = {
  title: { font: 5 }, subtitle: { font: 2 }, heading: { font: 4 }, head: { font: 3, fill: 2 }, headRight: { font: 3, fill: 2, right: true },
  label: { border: 1, typed: true }, text: { border: 1, typed: true, wrap: true }, muted: { border: 1, font: 2, typed: true, wrap: true }, stat: { border: 1, font: 1, right: true },
  date: { border: 1, format: "ddd d mmm yyyy" }, time: { border: 1, format: "hh:mm" },
  count: { border: 1, right: true, format: "0" }, decimal: { border: 1, right: true, format: "0.0" },
  hours: { border: 1, right: true, format: "0.00" }, percent: { border: 1, right: true, format: "0%" },
};
const STYLE_NAMES = Object.keys(STYLES) as Style[];
const FORMATS = [...new Set(STYLE_NAMES.map(name => STYLES[name].format ?? "General"))];
// Style 0 is Excel's own default. After the styles come their total versions: bold, with a line above.
const styleId = (style: Style, total = false) => 1 + STYLE_NAMES.indexOf(style) + (total ? STYLE_NAMES.length : 0);

const list = (name: string, items: string[]) => `<${name} count="${items.length}">${items.join("")}</${name}>`;
function stylesXml() {
  const color = (value: string) => `<color rgb="FF${value}"/>`;
  const styles: (typeof STYLES)[Style][] = [{}, ...STYLE_NAMES.map(name => STYLES[name]), ...STYLE_NAMES.map(name => ({ ...STYLES[name], font: 1, border: 2 }))];
  return `<styleSheet xmlns="${MAIN}">${list("numFmts", FORMATS.map((format, index) => `<numFmt numFmtId="${164 + index}" formatCode="${format}"/>`))}
${list("fonts", FONTS.map(([size, ink, bold]) => `<font>${bold ? "<b/>" : ""}<sz val="${size}"/>${color(ink)}<name val="Calibri"/><family val="2"/></font>`))}
${list("fills", ['<patternFill patternType="none"/>', '<patternFill patternType="gray125"/>', '<patternFill patternType="solid"><fgColor rgb="FFE2F4ED"/></patternFill>'].map(pattern => `<fill>${pattern}</fill>`))}
${list("borders", ["<top/><bottom/>", `<top/><bottom style="thin">${color(RULE)}</bottom>`, `<top style="thin">${color(MUTED)}</top><bottom/>`].map(sides => `<border><left/><right/>${sides}<diagonal/></border>`))}
<cellStyleXfs count="1"><xf/></cellStyleXfs>
${list("cellXfs", styles.map(({ font = 0, fill = 0, border = 0, right, typed, wrap, format = "General" }) => {
    // quotePrefix keeps such text as text even after someone edits the cell, like an apostrophe typed in front.
    const attributes = `numFmtId="${164 + FORMATS.indexOf(format)}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"${typed ? ' quotePrefix="1"' : ""}`;
    // The indent keeps numbers clear of the text in the next column.
    return `<xf ${attributes}><alignment ${right ? 'horizontal="right" indent="1"' : 'horizontal="left"'} vertical="top"${wrap ? ' wrapText="1"' : ""}/></xf>`;
  }))}
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
}

/* Charts */

const fill = (color: string) => `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill>`;
const line = (color: string, width = 9525, dash = "") => `<a:ln w="${width}" cap="rnd">${fill(color)}${dash}<a:round/></a:ln>`;
const NO_LINE = "<a:ln><a:noFill/></a:ln>";
const font = (size: number, color: string, bold = 0) => `sz="${size}" b="${bold}">${fill(color)}<a:latin typeface="Calibri"/>`;
const textStyle = (color: string) => `<c:txPr><a:bodyPr/><a:p><a:pPr><a:defRPr ${font(900, color)}</a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr>`;

// Charts the rows of a table that start at sheet row `first`. Series point at the cells, so the chart follows edits.
function chartXml(sheet: string, { columns, rows }: Table, { kind, title, series }: Chart, first: number) {
  const range = (column: number) => `${sheet}!$${letter(column)}$${first}:$${letter(column)}$${first + rows.length - 1}`;
  const cache = (values: Value[]) => `<c:ptCount val="${values.length}"/>${values.map((value, index) => value === null ? "" : `<c:pt idx="${index}"><c:v>${escapeXml(String(value))}</c:v></c:pt>`).join("")}`;
  const texts = (reference: string, values: Value[]) => `<c:strRef><c:f>${reference}</c:f><c:strCache>${cache(values)}</c:strCache></c:strRef>`;
  const numbers = (column: number, format: string) => `<c:numRef><c:f>${range(column)}</c:f><c:numCache><c:formatCode>${format}</c:formatCode>${cache(rows.map(row => row[column]))}</c:numCache></c:numRef>`;
  const { format } = STYLES[columns[series[0]].style ?? "text"], plotted = rows.flatMap(row => series.map(column => Number(row[column])));
  // Past a month of days, the dots on a line would run into each other.
  const bar = kind === "bar", dots = rows.filter(row => row[series[0]] !== null).length <= 31;
  const look = (index: number) => kind !== "line"
    // The empty sections of the number format hide the label of a bar that has no length.
    ? `<c:spPr>${fill(GREEN)}</c:spPr><c:invertIfNegative val="0"/><c:dLbls><c:numFmt formatCode="${format};;;" sourceLinked="0"/><c:spPr><a:noFill/>${NO_LINE}</c:spPr>${textStyle(INK)}<c:dLblPos val="outEnd"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>`
    : index ? `<c:spPr>${line(GREY, 19_050, '<a:prstDash val="dash"/>')}</c:spPr><c:marker><c:symbol val="none"/></c:marker>`
      : `<c:spPr>${line(GREEN, 28_575)}</c:spPr><c:marker>${dots ? `<c:symbol val="circle"/><c:size val="6"/><c:spPr>${fill(GREEN)}${line("FFFFFF")}</c:spPr>` : '<c:symbol val="none"/>'}</c:marker>`;
  const data = series.map((column, index) => `<c:ser><c:idx val="${index}"/><c:order val="${index}"/><c:tx>${texts(`${sheet}!$${letter(column)}$${first - 1}`, [columns[column].head])}</c:tx>${look(index)}
<c:cat>${typeof rows[0][0] === "number" ? numbers(0, "d mmm") : texts(range(0), rows.map(row => row[0]))}</c:cat><c:val>${numbers(column, "General")}</c:val>${kind === "line" ? '<c:smooth val="0"/>' : ""}</c:ser>`).join("");
  // Fewer bars get wider gaps, so a single bar does not fill the chart.
  const gap = Math.round(Math.min(500, Math.max(60, 700 / rows.length - 40)));
  const axis = (id: number, position: string, scaling: string, gridlines: string, format: string, border: string) => `<c:axId val="${id}"/><c:scaling>${scaling}</c:scaling><c:delete val="0"/><c:axPos val="${position}"/>${gridlines}<c:numFmt formatCode="${format}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr>${border}</c:spPr><c:crossAx val="${3 - id}"/>`;
  return `<c:chartSpace xmlns:c="${DRAWING}/chart" xmlns:a="${DRAWING}/main"><c:roundedCorners val="0"/><c:chart>
<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:pPr><a:defRPr ${font(1200, INK, 1)}</a:defRPr></a:pPr><a:r><a:rPr lang="en-US" ${font(1200, INK, 1)}</a:rPr><a:t>${escapeXml(title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>
<c:plotArea><c:layout/>${kind === "line"
    ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${data}<c:marker val="1"/><c:axId val="1"/><c:axId val="2"/></c:lineChart>`
    : `<c:barChart><c:barDir val="${bar ? "bar" : "col"}"/><c:grouping val="clustered"/><c:varyColors val="0"/>${data}<c:gapWidth val="${gap}"/><c:axId val="1"/><c:axId val="2"/></c:barChart>`}
<c:catAx>${axis(1, bar ? "l" : "b", `<c:orientation val="${bar ? "maxMin" : "minMax"}"/>`, "", "d mmm", line("C7CEC9"))}<c:crosses val="autoZero"/><c:auto val="0"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:tickLblSkip val="${kind === "line" ? Math.ceil(rows.length / 7) : 1}"/><c:noMultiLvlLbl val="0"/></c:catAx>
<c:valAx>${axis(2, bar ? "b" : "l", '<c:orientation val="minMax"/><c:min val="0"/>', `<c:majorGridlines><c:spPr>${line(RULE)}</c:spPr></c:majorGridlines>`, "General", NO_LINE)}<c:crosses val="${bar ? "max" : "autoZero"}"/><c:crossBetween val="between"/>${
    // A short axis of whole tickets would otherwise be marked at every half.
    format === "0" && Math.max(...plotted) <= 5 ? '<c:majorUnit val="1"/>' : ""}</c:valAx></c:plotArea>
${series.length > 1 ? '<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>' : ""}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>
<c:spPr>${fill("FFFFFF")}${line(RULE)}</c:spPr>${textStyle(MUTED)}</c:chartSpace>`;
}

/* Sheets */

const ROW_EMU = 190_500; // 15 points, the height of a row with one line of text
const PAGE_ROWS = 40; // rows on a printed A4 page once a report is fitted to its width
const MOST_BARS = 10;

function sheetXml({ name, widths, title, subtitle, tables }: Sheet, position: number) {
  const lines: string[] = [], charts: { xml: string; anchor: string }[] = [], breaks: number[] = [];
  let row = 0, used = 3, filter = "";
  const put = (values: Value[], style: (column: number) => number, formula?: (column: number) => string) => {
    row += 1;
    lines.push(`<row r="${row}">${values.map((value, column) => {
      const start = `<c r="${letter(column)}${row}" s="${style(column)}"`;
      if (value === null || value === "") return `${start}/>`;
      if (typeof value === "string") return `${start} t="inlineStr"><is><t>${escapeXml(value)}</t></is></c>`;
      return `${start}>${formula ? `<f>${formula(column)}</f>` : ""}<v>${value}</v></c>`;
    }).join("")}</row>`);
  };

  if (title) {
    put([title], () => styleId("title"));
    put([subtitle ?? null], () => styleId("subtitle"));
    row += 1;
  }
  for (const table of tables) {
    const { heading, columns, rows, chart } = table, top = row;
    if (!rows.length) continue;
    const styleOf = (column: number) => columns[column].style ?? "text";
    const charted = chart?.kind === "bar" ? rows.slice(0, MOST_BARS) : rows;
    const height = !chart ? 0 : chart.kind === "bar" ? Math.max(8, charted.length + 5) : 15;

    // On paper no chart may be cut in two, and a table that fits on one page stays on one. Long titles take several lines.
    const printed = Math.max(height, 3 + rows.reduce((sum, values) => sum + Math.max(...values.map((value, column) => STYLES[styleOf(column)].wrap ? Math.ceil(String(value).length / widths[column]) : 1)), 0));
    if (title && used + (printed > PAGE_ROWS ? height : printed) > PAGE_ROWS) { breaks.push(row); used = 0; }
    used += printed + 2;

    if (heading) put([heading], () => styleId("heading"));
    // A filter button would cover a header on the right of its cell, so data sheets keep them on the left.
    put(columns.map(column => column.head), column => styleId(title && STYLES[styleOf(column)].right ? "headRight" : "head"));
    const first = row + 1;
    for (const values of rows) put(values, column => styleId(styleOf(column)));
    const last = row;
    // Excel takes the row right below into the filter, and sorting would then move the total: an empty row keeps it out.
    if (!title) { filter = `<autoFilter ref="A${first - 1}:${letter(columns.length - 1)}${last}"/>`; row += 1; }
    const kind = columns.find(column => column.total)?.total;
    if (kind) put(columns.map(({ total }, column) => {
      if (!total) return column ? null : kind === "SUM" ? "Total" : "Average";
      return rows.reduce((sum, values) => sum + Number(values[column]), 0) / (total === "SUM" ? 1 : rows.length);
    }), column => styleId(kind === "AVERAGE" && columns[column].total ? "decimal" : styleOf(column), true), column => `${columns[column].total}(${letter(column)}${first}:${letter(column)}${last})`);

    if (chart) {
      const chartTitle = charted.length < rows.length ? `${chart.title} (${MOST_BARS} largest)` : chart.title;
      const alt = chart.alt ?? `${chartTitle}: ${charted.map(values => `${values[0]} ${Math.round(Number(values[chart.series[0]]) * 100) / 100}`).join(", ")}.`;
      charts.push({
        xml: chartXml(name, { ...table, rows: charted }, { ...chart, title: chartTitle }, first),
        // A fixed size, level with the text of the heading. Rows are never lower than 15 points, so it ends above the next table.
        anchor: `<xdr:oneCellAnchor><xdr:from><xdr:col>${columns.length + 1}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${top}</xdr:row><xdr:rowOff>76200</xdr:rowOff></xdr:from><xdr:ext cx="5334000" cy="${height * ROW_EMU}"/>
<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${charts.length + 2}" name="${escapeXml(chart.title)}" descr="${escapeXml(alt)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${DRAWING}/chart"><c:chart xmlns:c="${DRAWING}/chart" r:id="rId${charts.length + 1}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:oneCellAnchor>`,
      });
      row = Math.max(row, top + height);
    }
    row += 2;
  }

  const xml = `<worksheet xmlns="${MAIN}" xmlns:r="${OFFICE}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<sheetViews><sheetView workbookViewId="0"${position ? "" : ' tabSelected="1"'}${title ? ' showGridLines="0"/>' : '><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView>'}</sheetViews>
<cols>${widths.map((width, column) => `<col min="${column + 1}" max="${column + 1}" width="${width}" customWidth="1"/>`).join("")}</cols>
<sheetData>${lines.join("\n")}</sheetData>${filter}
<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/>${
    breaks.length ? `<rowBreaks count="${breaks.length}" manualBreakCount="${breaks.length}">${breaks.map(after => `<brk id="${after}" max="16383" man="1"/>`).join("")}</rowBreaks>` : ""}${charts.length ? '<drawing r:id="rId1"/>' : ""}</worksheet>`;
  return { xml, charts };
}

/* Workbook */

const relationships = (targets: [type: string, target: string][]) => `<Relationships xmlns="${PACKAGE}/relationships">${targets.map(([type, target], index) => `<Relationship Id="rId${index + 1}" Type="${OFFICE}/${type}" Target="${target}"/>`).join("")}</Relationships>`;

export function workbook(sheets: Sheet[]): Uint8Array<ArrayBuffer> {
  const files: [name: string, content: string][] = [], types: string[] = [];
  const part = (name: string, type: string, content: string) => {
    files.push([name, content]);
    types.push(`<Override PartName="/${name}" ContentType="application/vnd.openxmlformats-officedocument.${type}+xml"/>`);
  };
  part("xl/workbook.xml", "spreadsheetml.sheet.main", `<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}"><bookViews><workbookView/></bookViews>
<sheets>${sheets.map(({ name }, index) => `<sheet name="${name}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join("")}</sheets>
<definedNames>${
    // Data sheets repeat their header row on every printed page.
    sheets.map(({ name, title }, index) => title ? "" : `<definedName name="_xlnm.Print_Titles" localSheetId="${index}">${name}!$1:$1</definedName>`).join("")}</definedNames></workbook>`);
  files.push(["_rels/.rels", relationships([["officeDocument", "xl/workbook.xml"]])]);
  files.push(["xl/_rels/workbook.xml.rels", relationships([...sheets.map((_, index): [string, string] => ["worksheet", `worksheets/sheet${index + 1}.xml`]), ["styles", "styles.xml"]])]);
  part("xl/styles.xml", "spreadsheetml.styles", stylesXml());
  let drawn = 0;
  sheets.forEach((sheet, index) => {
    const { xml, charts } = sheetXml(sheet, index), number = index + 1;
    part(`xl/worksheets/sheet${number}.xml`, "spreadsheetml.worksheet", xml);
    if (!charts.length) return;
    files.push([`xl/worksheets/_rels/sheet${number}.xml.rels`, relationships([["drawing", `../drawings/drawing${number}.xml`]])]);
    part(`xl/drawings/drawing${number}.xml`, "drawing", `<xdr:wsDr xmlns:xdr="${DRAWING}/spreadsheetDrawing" xmlns:a="${DRAWING}/main" xmlns:r="${OFFICE}">${charts.map(chart => chart.anchor).join("")}</xdr:wsDr>`);
    files.push([`xl/drawings/_rels/drawing${number}.xml.rels`, relationships(charts.map((_, chart) => ["chart", `../charts/chart${drawn + chart + 1}.xml`]))]);
    for (const chart of charts) part(`xl/charts/chart${++drawn}.xml`, "drawingml.chart", chart.xml);
  });
  const contentTypes = `<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${types.join("")}</Types>`;
  return zip([["[Content_Types].xml", contentTypes], ...files].map(([name, content]) => [name, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${content}`]));
}
