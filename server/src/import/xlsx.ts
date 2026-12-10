import ExcelJS from 'exceljs';
import { normalize } from '../matching/matching.ts';
import type { FieldDef } from './fields.ts';

export interface Cell {
  v: string | number | Date | null;
  pct: boolean;
}

export interface Sheet {
  name: string;
  headers: string[];
  rows: { rowNumber: number; cells: Cell[] }[];
}

function cellValue(cell: ExcelJS.Cell): Cell {
  const pct = typeof cell.numFmt === 'string' && cell.numFmt.includes('%');
  let v: unknown = cell.value;
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    const o = v as Record<string, unknown>;
    if ('result' in o) v = o.result;
    else if ('richText' in o) v = (o.richText as { text: string }[]).map((t) => t.text).join('');
    else if ('text' in o) v = o.text;
    else if ('error' in o) v = null;
    else v = null;
  }
  if (typeof v === 'string') {
    v = v.trim();
    if (v === '') v = null;
  }
  if (typeof v === 'boolean') v = String(v);
  return { v: (v ?? null) as Cell['v'], pct };
}

export async function readWorkbook(buf: Buffer): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
  } catch {
    throw new Error('Die Datei ist keine lesbare Excel-Datei (.xlsx).');
  }
  return wb;
}

export function readSheet(ws: ExcelJS.Worksheet): Sheet {
  let headerRow = 0;
  for (let r = 1; r <= Math.min(ws.rowCount, 20); r++) {
    const vals = ws.getRow(r).values as unknown[];
    if (vals.some((x) => x !== null && x !== undefined && String(x).trim() !== '')) {
      headerRow = r;
      break;
    }
  }
  if (!headerRow) return { name: ws.name, headers: [], rows: [] };
  const hr = ws.getRow(headerRow);
  const headers: string[] = [];
  for (let c = 1; c <= hr.cellCount; c++) headers.push(String(cellValue(hr.getCell(c)).v ?? '').trim());
  while (headers.length && headers.at(-1) === '') headers.pop();

  const rows: Sheet['rows'] = [];
  for (let r = headerRow + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const cells = headers.map((_, i) => cellValue(row.getCell(i + 1)));
    if (cells.every((c) => c.v === null)) continue;
    rows.push({ rowNumber: r, cells });
  }
  return { name: ws.name, headers, rows };
}

export function findSheet(wb: ExcelJS.Workbook, preferred: string[]): ExcelJS.Worksheet | undefined {
  for (const p of preferred) {
    const ws = wb.worksheets.find((w) => normalize(w.name) === normalize(p));
    if (ws) return ws;
  }
  return undefined;
}

export type Mapping = Record<string, string | null>;

export function suggestMapping(fields: FieldDef[], headers: string[], saved: Mapping = {}): Mapping {
  const result: Mapping = {};
  const used = new Set<string>();
  for (const f of fields) {
    const s = saved[f.key];
    if (s && headers.includes(s) && !used.has(s)) {
      result[f.key] = s;
      used.add(s);
      continue;
    }
    const hit = f.labels
      .map((l) => headers.find((h) => !used.has(h) && normalize(h) === normalize(l)))
      .find((h) => h !== undefined);
    result[f.key] = hit ?? null;
    if (hit) used.add(hit);
  }
  return result;
}

// ---------- Werte umwandeln ----------

function excelSerialToIso(n: number): string {
  const ms = Math.round((n - 25569) * 86400 * 1000);
  return new Date(ms).toISOString().slice(0, 10);
}

export function toDate(c: Cell): string | null {
  const v = c.v;
  if (v === null) return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  if (typeof v === 'number') return v > 20000 && v < 80000 ? excelSerialToIso(v) : null;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(v);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/.exec(v);
  if (m) return valid(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v);
  if (m) return valid(+m[3], +m[1], +m[2]);
  return null;
}

function valid(y: number, m: number, d: number): string | null {
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return t.toISOString().slice(0, 10);
}

export function toNumber(c: Cell): number | null {
  const v = c.v;
  if (v === null) return null;
  if (typeof v === 'number') return v;
  if (v instanceof Date) return null;
  let s = v.replace(/[€$\s%]|EUR|T€/gi, '');
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    s = lastComma > lastDot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (lastComma > -1) {
    // "91,000" = Tausender, "1,5" = Dezimalkomma
    s = /^-?\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');
  }
  const n = Number(s);
  return s !== '' && Number.isFinite(n) ? n : null;
}

/** Prozentwerte: Excel-Prozentzellen liefern 0,7 für 70 %. */
export function toPercent(c: Cell): number | null {
  const n = toNumber(c);
  if (n === null) return null;
  return c.pct ? Math.round(n * 100) : Math.round(n);
}

export function toText(c: Cell): string | null {
  const v = c.v;
  if (v === null) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).trim() || null;
}
