import ExcelJS from "exceljs";
import { AppError } from "@/lib/errors";

export const MAX_IMPORT_ROWS = 1000;
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

/** Small CSV reader: quotes, escaped quotes, commas and line breaks inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") {
    if ("result" in value) return cellText(value.result as ExcelJS.CellValue);
    if ("richText" in value) return value.richText.map((r) => r.text).join("");
    if ("text" in value) return String(value.text);
    return "";
  }
  return String(value);
}

export async function readTable(file: File): Promise<{ headers: string[]; rows: string[][] }> {
  if (file.size > MAX_IMPORT_BYTES) throw new AppError("fileTooLarge");
  const bytes = await file.arrayBuffer();
  const head = new Uint8Array(bytes.slice(0, 4));
  let table: string[][];
  if (head[0] === 0x50 && head[1] === 0x4b) {
    const book = new ExcelJS.Workbook();
    try {
      await book.xlsx.load(bytes);
    } catch {
      throw new AppError("fileType");
    }
    const sheet = book.worksheets[0];
    if (!sheet) throw new AppError("fileEmpty");
    table = [];
    sheet.eachRow((row) => {
      const cells: string[] = [];
      for (let i = 1; i <= Math.min(sheet.columnCount, 50); i++) cells.push(cellText(row.getCell(i).value).trim());
      table.push(cells);
    });
  } else {
    const text = new TextDecoder("utf-8").decode(bytes);
    if (text.includes("\u0000")) throw new AppError("fileType");
    table = parseCsv(text).map((r) => r.slice(0, 50).map((c) => c.trim()));
  }
  table = table.filter((r) => r.some((c) => c !== ""));
  if (table.length < 2) throw new AppError("fileEmpty");
  if (table.length - 1 > MAX_IMPORT_ROWS) throw new AppError("tooManyRows");
  const width = Math.max(...table.map((r) => r.length));
  const pad = (r: string[]) => Array.from({ length: width }, (_, i) => (r[i] ?? "").slice(0, 1000));
  return { headers: pad(table[0]), rows: table.slice(1).map(pad) };
}
