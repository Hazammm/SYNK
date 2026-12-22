import { toCsv } from "@/lib/csv";

// Saves a file made in the browser.
function save(filename: string, content: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// The byte-order mark makes Excel read the text as UTF-8.
export const downloadCsv = (filename: string, rows: (string | number | null)[][]) => save(filename, `\uFEFF${toCsv(rows)}`, "text/csv;charset=utf-8");
export const downloadXlsx = (filename: string, workbook: Uint8Array<ArrayBuffer>) => save(filename, workbook, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

export const fileSafe = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "sprint";
