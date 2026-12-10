import ExcelJS from 'exceljs';
import { getSetting, setSetting, type DB } from '../db/db.ts';
import { COMPONENT_NAMES, sumGrade, type ComponentScores } from '../domain/meddpicc.ts';
import { rematchAll } from '../matching/matching.ts';
import { CRITERIA_FIELDS, FIELDS, type FieldDef, type ImportKind } from './fields.ts';
import { findSheet, readSheet, readWorkbook, suggestMapping, toDate, toNumber, toPercent, toText, type Cell, type Mapping, type Sheet } from './xlsx.ts';

const SHEET_NAMES: Record<ImportKind, string[]> = {
  crm: ['CRM-Export', 'CRM', 'Opportunities'],
  scorecards: ['Scorecards', 'Scorecard', 'MEDDPICC'],
};

async function mainSheet(kind: ImportKind, buf: Buffer): Promise<{ wb: ExcelJS.Workbook; sheet: Sheet }> {
  const wb = await readWorkbook(buf);
  const ws = findSheet(wb, SHEET_NAMES[kind]) ?? wb.worksheets[0];
  if (!ws) throw new Error('Die Datei enthält kein Tabellenblatt.');
  return { wb, sheet: readSheet(ws) };
}

const mappingKey = (kind: ImportKind) => `mapping.${kind}`;

export interface Preview {
  sheet: string;
  headers: string[];
  fields: { key: string; label: string; required: boolean }[];
  mapping: Mapping;
  sample: Record<string, string>[];
  rowCount: number;
}

export async function preview(db: DB, kind: ImportKind, buf: Buffer): Promise<Preview> {
  const { sheet } = await mainSheet(kind, buf);
  if (!sheet.headers.length) throw new Error('Keine Kopfzeile gefunden.');
  const fields = FIELDS[kind];
  return {
    sheet: sheet.name,
    headers: sheet.headers,
    fields: fields.map((f) => ({ key: f.key, label: f.labels[0], required: f.required })),
    mapping: suggestMapping(fields, sheet.headers, getSetting<Mapping>(db, mappingKey(kind), {})),
    sample: sheet.rows.slice(0, 5).map((r) => Object.fromEntries(sheet.headers.map((h, i) => [h, display(r.cells[i])]))),
    rowCount: sheet.rows.length,
  };
}

function display(c: Cell): string {
  if (c.v === null) return '';
  if (c.v instanceof Date) return c.v.toISOString().slice(0, 10);
  return String(c.v);
}

export interface RowError {
  row: number;
  message: string;
}

export interface ImportResult {
  importId: number;
  rowsOk: number;
  rowsError: number;
  errors: RowError[];
  deactivated?: number;
  criteria?: number;
}

type Parsed = Record<string, string | number | null>;

function parseRow(fields: FieldDef[], mapping: Mapping, headers: string[], cells: Cell[]): { value: Parsed; problems: string[] } {
  const value: Parsed = {};
  const problems: string[] = [];
  for (const f of fields) {
    const h = mapping[f.key];
    const idx = h ? headers.indexOf(h) : -1;
    const cell: Cell = idx >= 0 ? cells[idx] : { v: null, pct: false };
    let v: string | number | null;
    switch (f.type) {
      case 'text':
        v = toText(cell);
        break;
      case 'date':
        v = toDate(cell);
        if (v === null && cell.v !== null) problems.push(`${f.labels[0]}: „${display(cell)}“ ist kein Datum`);
        break;
      case 'percent':
        v = toPercent(cell);
        if (v === null && cell.v !== null) problems.push(`${f.labels[0]}: „${display(cell)}“ ist keine Zahl`);
        else if (v !== null && (v < 0 || v > 100)) problems.push(`${f.labels[0]}: ${v} liegt nicht zwischen 0 und 100`);
        break;
      case 'number':
        v = toNumber(cell);
        if (v === null && cell.v !== null) problems.push(`${f.labels[0]}: „${display(cell)}“ ist keine Zahl`);
        break;
      case 'score':
        v = toNumber(cell);
        if (v === null && cell.v !== null) problems.push(`${f.labels[0]}: „${display(cell)}“ ist keine Zahl`);
        else if (v !== null && (!Number.isInteger(v) || v < 0 || v > (f.max ?? Infinity)))
          problems.push(`${f.labels[0]}: ${v} muss eine ganze Zahl von 0 bis ${f.max} sein`);
        break;
    }
    if (v === null && f.required && !problems.some((p) => p.startsWith(f.labels[0]))) problems.push(`${f.labels[0]} fehlt`);
    value[f.key] = v;
  }
  return { value, problems };
}

function checkMapping(fields: FieldDef[], mapping: Mapping, headers: string[]): void {
  const missing = fields.filter((f) => f.required && !(mapping[f.key] && headers.includes(mapping[f.key]!)));
  if (missing.length) throw new Error(`Pflichtfelder ohne Spalte: ${missing.map((f) => f.labels[0]).join(', ')}`);
}

export async function runImport(db: DB, kind: ImportKind, buf: Buffer, filename: string, mapping: Mapping): Promise<ImportResult> {
  const { wb, sheet } = await mainSheet(kind, buf);
  const fields = FIELDS[kind];
  checkMapping(fields, mapping, sheet.headers);

  const errors: RowError[] = [];
  const valid: { row: number; value: Parsed }[] = [];
  for (const r of sheet.rows) {
    const { value, problems } = parseRow(fields, mapping, sheet.headers, r.cells);
    if (problems.length) errors.push({ row: r.rowNumber, message: problems.join('; ') });
    else valid.push({ row: r.rowNumber, value });
  }

  // Kriterien-Blatt (nur Scorecards, optional, Spalten automatisch erkannt)
  let criteriaRows: Parsed[] = [];
  if (kind === 'scorecards') {
    const ws = findSheet(wb, ['Kriterien', 'Criteria']);
    if (ws) {
      const cs = readSheet(ws);
      const cm = suggestMapping(CRITERIA_FIELDS, cs.headers);
      for (const r of cs.rows) {
        const { value, problems } = parseRow(CRITERIA_FIELDS, cm, cs.headers, r.cells);
        if (problems.length) errors.push({ row: r.rowNumber, message: `Blatt ${cs.name}: ${problems.join('; ')}` });
        else criteriaRows.push(value);
      }
    }
  }

  const now = new Date().toISOString();
  const result = db.transaction((): ImportResult => {
    const info = db
      .prepare('INSERT INTO imports (kind, filename, imported_at, rows_ok, rows_error, errors) VALUES (?, ?, ?, ?, ?, ?)')
      .run(kind, filename, now, valid.length, errors.length, JSON.stringify(errors.slice(0, 500)));
    const importId = Number(info.lastInsertRowid);
    const res: ImportResult = { importId, rowsOk: valid.length, rowsError: errors.length, errors: errors.slice(0, 200) };

    if (kind === 'crm') {
      const ids = new Set<string>();
      const up = db.prepare(
        `INSERT INTO opportunities (opty_id, opty_name, account_name, responsible, status, currency, create_date, close_date, probability, revenue, expected_revenue, active, import_id)
         VALUES (@optyId, @optyName, @accountName, @responsible, @status, @currency, @createDate, @closeDate, @probability, @revenue, @expectedRevenue, 1, @importId)
         ON CONFLICT(opty_id) DO UPDATE SET opty_name = excluded.opty_name, account_name = excluded.account_name, responsible = excluded.responsible,
           status = excluded.status, currency = excluded.currency, create_date = excluded.create_date, close_date = excluded.close_date,
           probability = excluded.probability, revenue = excluded.revenue, expected_revenue = excluded.expected_revenue, active = 1, import_id = excluded.import_id`,
      );
      for (const { row, value } of valid) {
        const id = String(value.optyId);
        if (ids.has(id)) {
          res.errors.push({ row, message: `Opty ID ${id} kommt mehrfach vor, letzte Zeile gilt` });
        }
        ids.add(id);
        const revenue = value.revenue as number;
        const prob = value.probability as number;
        up.run({ ...value, optyId: id, expectedRevenue: value.expectedRevenue ?? Math.round((revenue * prob) / 100), importId });
      }
      // Was im neuen Export fehlt, ist nicht mehr in der Pipeline: deaktivieren statt löschen.
      if (ids.size > 0) {
        const all = db.prepare('SELECT opty_id FROM opportunities WHERE active = 1').all() as { opty_id: string }[];
        const off = all.filter((o) => !ids.has(o.opty_id));
        const deact = db.prepare('UPDATE opportunities SET active = 0 WHERE opty_id = ?');
        for (const o of off) deact.run(o.opty_id);
        res.deactivated = off.length;
      }
    } else {
      const up = db.prepare(
        `INSERT INTO scorecards (raw_name, account_name, opty_id_hint, responsible, scored_at, scores, grade, import_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(raw_name, account_name, scored_at) DO UPDATE SET opty_id_hint = excluded.opty_id_hint,
           responsible = excluded.responsible, scores = excluded.scores, grade = excluded.grade, import_id = excluded.import_id
         RETURNING id`,
      );
      const idOf = new Map<string, { id: number; date: string }[]>();
      for (const { value } of valid) {
        const scores = Object.fromEntries(COMPONENT_NAMES.map((n) => [n, value[n] as number])) as ComponentScores;
        const row = up.get(
          value.rawName,
          value.accountName,
          value.optyId,
          value.responsible,
          value.scoredAt,
          JSON.stringify(scores),
          sumGrade(scores),
          importId,
        ) as { id: number };
        const k = JSON.stringify([value.rawName, value.accountName]);
        idOf.set(k, [...(idOf.get(k) ?? []), { id: row.id, date: String(value.scoredAt) }]);
      }
      // Kriterien hängen an der Version mit gleichem Datum, sonst an der jüngsten Version dieser Datei.
      const targets = new Map<number, Parsed[]>();
      for (const c of criteriaRows) {
        const versions = idOf.get(JSON.stringify([c.rawName, c.accountName]));
        if (!versions) {
          res.errors.push({ row: 0, message: `Kriterium „${c.criterion}“: Scorecard ${c.rawName} (${c.accountName}) nicht in dieser Datei` });
          continue;
        }
        const v = (c.scoredAt && versions.find((x) => x.date === c.scoredAt)) || versions.reduce((a, b) => (b.date > a.date ? b : a));
        targets.set(v.id, [...(targets.get(v.id) ?? []), c]);
      }
      const del = db.prepare('DELETE FROM scorecard_criteria WHERE scorecard_id = ?');
      const ins = db.prepare(
        'INSERT INTO scorecard_criteria (scorecard_id, component, criterion, rating, comment, next_action) VALUES (?, ?, ?, ?, ?, ?)',
      );
      for (const [id, list] of targets) {
        del.run(id);
        for (const c of list) ins.run(id, c.component, c.criterion, c.rating, c.comment, c.nextAction);
      }
      res.criteria = [...targets.values()].reduce((s, l) => s + l.length, 0);
    }
    setSetting(db, mappingKey(kind), mapping);
    return res;
  })();

  rematchAll(db);
  return result;
}

export async function buildTemplate(kind: ImportKind): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const add = (name: string, fields: FieldDef[]) => {
    const ws = wb.addWorksheet(name);
    ws.addRow(fields.map((f) => f.labels[0]));
    ws.getRow(1).font = { bold: true };
    for (const i of [0, 1]) {
      ws.addRow(fields.map((f) => (f.type === 'date' ? new Date(String(f.example[i]) + 'T00:00:00Z') : f.example[i])));
    }
    fields.forEach((f, i) => {
      const col = ws.getColumn(i + 1);
      col.width = Math.max(14, f.labels[0].length + 4);
      if (f.type === 'date') col.numFmt = 'dd.mm.yyyy';
    });
  };
  if (kind === 'crm') add('CRM-Export', FIELDS.crm);
  else {
    add('Scorecards', FIELDS.scorecards);
    add('Kriterien', CRITERIA_FIELDS);
  }
  const hint = wb.addWorksheet('Hinweise');
  const lines =
    kind === 'crm'
      ? [
          'Eine Zeile je Opportunity. Pflicht: Opty ID, Opty Name, Account, Close Date, Probability, Revenue.',
          'Probability in Prozent (70 oder 70 %). Expected Revenue wird sonst aus Revenue × Probability berechnet.',
          'Opportunities, die in einem neuen Export fehlen, verschwinden aus der Pipeline (werden nicht gelöscht).',
          'Andere Spaltennamen sind erlaubt, die Zuordnung erfolgt beim Upload.',
        ]
      : [
          'Blatt Scorecards: eine Zeile je Scorecard-Stand. Mehrere Stände derselben Opportunity ergeben den Verlauf.',
          'Komponenten mit ganzen Zahlen bis zum Maximum: Metrics 6, Economic Buyer 4, Decision Criteria 6, Decision Process 6, Paperwork 4, Implicate the Pain 4, Champion 6, Competition 6.',
          'Opty ID ist optional. Ohne sie wird über den Namen abgeglichen; offene Fälle erscheinen unter Scorecards & Matching.',
          'Blatt Kriterien ist optional: Einzelkriterien mit Bewertung, Kommentar und Next Action.',
        ];
  hint.getColumn(1).width = 120;
  for (const l of lines) hint.addRow([l]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
