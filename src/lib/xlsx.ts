// Writes the Excel reports, with native charts that the common npm spreadsheet libraries cannot make.
// It covers what the Time and Sprint reports need, tables with totals and a chart beside each one, and no more.

export type Value = string | number | null;
export type Style = "title" | "subtitle" | "heading" | "head" | "headRight" | "label" | "text" | "muted" | "stat" | "date" | "time" | "count" | "decimal" | "hours" | "percent";
export type Column = { head: string; style?: Style; total?: "SUM" | "AVERAGE" };
export type Table = { heading?: string; columns: Column[]; rows: Value[][] };
// A sheet with a title is a report. One without is plain data, with a frozen header row and a filter.
// Names are fixed words, so formulas can use them without quotes.
export type Sheet = { name: "Report" | "Entries" | "Tickets"; widths: number[]; title?: string; subtitle?: string; tables: Table[] };

const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const INK = "19201D", MUTED = "5D6662", RULE = "E3E7E4";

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

/* Sheets */

function sheetXml({ widths, title, subtitle, tables }: Sheet, position: number) {
  const lines: string[] = [];
  let row = 0, filter = "";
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
  for (const { heading, columns, rows } of tables) {
    if (!rows.length) continue;
    const styleOf = (column: number) => columns[column].style ?? "text";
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
    row += 2;
  }

  return `<worksheet xmlns="${MAIN}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<sheetViews><sheetView workbookViewId="0"${position ? "" : ' tabSelected="1"'}${title ? ' showGridLines="0"/>' : '><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView>'}</sheetViews>
<cols>${widths.map((width, column) => `<col min="${column + 1}" max="${column + 1}" width="${width}" customWidth="1"/>`).join("")}</cols>
<sheetData>${lines.join("\n")}</sheetData>${filter}
<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/></worksheet>`;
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
  sheets.forEach((sheet, index) => part(`xl/worksheets/sheet${index + 1}.xml`, "spreadsheetml.worksheet", sheetXml(sheet, index)));
  const contentTypes = `<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${types.join("")}</Types>`;
  return zip([["[Content_Types].xml", contentTypes], ...files].map(([name, content]) => [name, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${content}`]));
}
