// Writes the Excel reports, with native charts that the common npm spreadsheet libraries cannot make.
// It covers what the Time and Sprint reports need, tables with totals and a chart beside each one, and no more.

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
