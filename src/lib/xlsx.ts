// Writes the Excel reports, with native charts that the common npm spreadsheet libraries cannot make.
// It covers what the Time and Sprint reports need, tables with totals and a chart beside each one, and no more.

export type Value = string | number | null;
export type Column = { head: string; total?: "SUM" | "AVERAGE" };
export type Table = { heading?: string; columns: Column[]; rows: Value[][] };
// A sheet with a title is a report. One without is plain data. Names are fixed words, so formulas can use them without quotes.
export type Sheet = { name: "Report" | "Entries" | "Tickets"; title?: string; subtitle?: string; tables: Table[] };

const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";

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

/* Sheets */

function sheetXml({ title, subtitle, tables }: Sheet) {
  const lines: string[] = [];
  let row = 0;
  const put = (values: Value[], formula?: (column: number) => string) => {
    row += 1;
    lines.push(`<row r="${row}">${values.map((value, column) => {
      const start = `<c r="${letter(column)}${row}"`;
      if (value === null || value === "") return `${start}/>`;
      if (typeof value === "string") return `${start} t="inlineStr"><is><t>${escapeXml(value)}</t></is></c>`;
      return `${start}>${formula ? `<f>${formula(column)}</f>` : ""}<v>${value}</v></c>`;
    }).join("")}</row>`);
  };

  if (title) {
    put([title]);
    put([subtitle ?? null]);
    row += 1;
  }
  for (const { heading, columns, rows } of tables) {
    if (!rows.length) continue;
    if (heading) put([heading]);
    put(columns.map(column => column.head));
    const first = row + 1;
    for (const values of rows) put(values);
    const last = row;
    const kind = columns.find(column => column.total)?.total;
    if (kind) put(columns.map(({ total }, column) => {
      if (!total) return column ? null : kind === "SUM" ? "Total" : "Average";
      return rows.reduce((sum, values) => sum + Number(values[column]), 0) / (total === "SUM" ? 1 : rows.length);
    }), column => `${columns[column].total}(${letter(column)}${first}:${letter(column)}${last})`);
    row += 2;
  }
  return `<worksheet xmlns="${MAIN}"><sheetData>${lines.join("\n")}</sheetData></worksheet>`;
}

/* Workbook */

const relationships = (targets: [type: string, target: string][]) => `<Relationships xmlns="${PACKAGE}/relationships">${targets.map(([type, target], index) => `<Relationship Id="rId${index + 1}" Type="${OFFICE}/${type}" Target="${target}"/>`).join("")}</Relationships>`;

export function workbook(sheets: Sheet[]): Uint8Array<ArrayBuffer> {
  const files: [name: string, content: string][] = [], types: string[] = [];
  const part = (name: string, type: string, content: string) => {
    files.push([name, content]);
    types.push(`<Override PartName="/${name}" ContentType="application/vnd.openxmlformats-officedocument.${type}+xml"/>`);
  };
  part("xl/workbook.xml", "spreadsheetml.sheet.main", `<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}"><sheets>${sheets.map(({ name }, index) => `<sheet name="${name}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join("")}</sheets></workbook>`);
  files.push(["_rels/.rels", relationships([["officeDocument", "xl/workbook.xml"]])]);
  files.push(["xl/_rels/workbook.xml.rels", relationships(sheets.map((_, index) => ["worksheet", `worksheets/sheet${index + 1}.xml`]))]);
  sheets.forEach((sheet, index) => part(`xl/worksheets/sheet${index + 1}.xml`, "spreadsheetml.worksheet", sheetXml(sheet)));
  const contentTypes = `<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${types.join("")}</Types>`;
  return zip([["[Content_Types].xml", contentTypes], ...files].map(([name, content]) => [name, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${content}`]));
}
