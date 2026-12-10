// Demo-Daten nach mock_data.py des Klick-Dummys, relativ zum heutigen Datum.
// Läuft über den echten Importweg (Excel im Speicher), damit Demo und Import dasselbe tun.
import ExcelJS from 'exceljs';
import type { DB } from './db/db.ts';
import { COMPONENTS, COMPONENT_NAMES, type ComponentScores } from './domain/meddpicc.ts';
import { parseIso, quarterBounds } from './domain/dates.ts';
import { CRITERIA_FIELDS, FIELDS, type FieldDef } from './import/fields.ts';
import { runImport } from './import/run.ts';
import { suggestMapping } from './import/xlsx.ts';

const ACCOUNTS = [
  'Rheinmetall Baumaschinen GmbH', 'Vosskuhl Elektrotechnik', 'Nordwind Logistik AG', 'Kessler Maschinenbau',
  'BAUER Sondermaschinen', 'Falkenstein Robotics', 'Dornhof Industrietechnik', 'Tellner Antriebssysteme',
  'Waldmann Sensorik', 'Hagedorn Automation', 'Kupfer & Stein Fertigungstechnik', 'Lindenmeyer Group',
  'Achterberg Präzisionsteile', 'Sturmwald Energietechnik', 'Reinhardt Werkzeugbau', 'Brenner Systemtechnik',
  'Neumann Industrieservice', 'Grunwald Verpackungstechnik',
];
const RESPONSIBLES = ['AGRUENER', 'LSCHULTE', 'MFISCHER', 'TWEBER'];
const PRODUCTS = ['DTI Full Licence', 'DTI Subscription', 'DPP Package', 'MVP Package', 'OnPrem Rollout', 'Digital Twin Suite', 'Asset Analytics Add-on'];

// grade|null, probability, revenue, im Quartal, Anzahl Historienstände, strategisch
const PLAN: [number | null, number, number, boolean, number, boolean][] = [
  [null, 30, 42000, false, 0, false],
  [null, 55, 18500, true, 0, false],
  [8, 8, 24000, false, 0, false],
  [16, 40, 65000, true, 0, false],
  [19, 70, 91000, true, 0, false],
  [27, 60, 48000, false, 3, false],
  [30, 45, 33000, true, 0, true],
  [38, 80, 120000, true, 4, true],
  [35, 85, 76000, false, 0, false],
  [13, 75, 55000, false, 0, false],
  [null, 25, 15000, false, 0, false],
  [24, 50, 29500, false, 0, false],
  [41, 90, 145000, true, 0, false],
  [11, 35, 21000, false, 0, false],
  [33, 65, 88000, false, 4, false],
  [6, 15, 9800, false, 0, false],
  [29, 55, 41500, true, 0, true],
  [20, 68, 62000, false, 0, false],
  [34, 100, 99000, false, 0, false],
  [12, 0, 54000, false, 0, false],
];

function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: <T,>(xs: readonly T[]) => xs[Math.floor(next() * xs.length)],
    shuffle: <T,>(xs: T[]) => {
      for (let i = xs.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [xs[i], xs[j]] = [xs[j], xs[i]];
      }
      return xs;
    },
  };
}
type Rng = ReturnType<typeof rng>;

function addDays(iso: string, n: number): string {
  const t = parseIso(iso);
  const d = new Date(Date.UTC(t.y, t.m - 1, t.d + n));
  return d.toISOString().slice(0, 10);
}
function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
}

function randScores(target: number, r: Rng): ComponentScores {
  const comps = r.shuffle([...COMPONENTS]);
  const scores = {} as ComponentScores;
  let remaining = target;
  comps.forEach(([name, max], i) => {
    const restMax = comps.slice(i + 1).reduce((s, [, m]) => s + m, 0);
    const lo = Math.max(0, remaining - restMax);
    const hi = Math.min(max, remaining);
    const v = hi >= lo ? r.int(lo, hi) : 0;
    scores[name] = v;
    remaining -= v;
  });
  return scores;
}

function history(target: number, r: Rng, n: number, today: string): { date: string; scores: ComponentScores }[] {
  const start = addDays(today, -r.pick([90, 105, 120]));
  const span = daysBetween(start, today);
  const pool = Array.from({ length: 90 }, (_, i) => i + 10);
  const steps = [...r.shuffle(pool).slice(0, n - 1).sort((a, b) => a - b), 100];
  const prev = Object.fromEntries(COMPONENT_NAMES.map((n) => [n, 0])) as ComponentScores;
  return steps.map((pct) => {
    const s = randScores(Math.max(4, Math.round((target * pct) / 100)), r);
    for (const name of COMPONENT_NAMES) s[name] = Math.max(s[name], prev[name]);
    Object.assign(prev, s);
    return { date: addDays(start, Math.floor((span * pct) / 100)), scores: { ...s } };
  });
}

function sheet(wb: ExcelJS.Workbook, name: string, fields: FieldDef[], rows: Record<string, unknown>[]) {
  const ws = wb.addWorksheet(name);
  ws.addRow(fields.map((f) => f.labels[0]));
  for (const row of rows) ws.addRow(fields.map((f) => row[f.key] ?? null));
}

async function toBuffer(wb: ExcelJS.Workbook): Promise<Buffer> {
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function isEmpty(db: DB): boolean {
  const o = db.prepare('SELECT COUNT(*) AS n FROM opportunities').get() as { n: number };
  const s = db.prepare('SELECT COUNT(*) AS n FROM scorecards').get() as { n: number };
  return o.n === 0 && s.n === 0;
}

export async function loadDemo(db: DB, today: string): Promise<void> {
  const r = rng(42);
  const [qs, qe] = quarterBounds(today);
  const crm: Record<string, unknown>[] = [];
  const scs: Record<string, unknown>[] = [];
  const crit: Record<string, unknown>[] = [];
  const strategic: string[] = [];

  PLAN.forEach(([grade, prob, revenue, inQuarter, nHist, strat], i) => {
    const optyId = `1-${r.pick('ABCDEFGHJKLMNPQRSTUVWXYZ'.split(''))}${r.int(1000, 9999)}`;
    const account = ACCOUNTS[i % ACCOUNTS.length];
    const product = r.pick(PRODUCTS);
    const optyName = `${account.split(' ')[0].toUpperCase()}-1-${i + 1}_${product.replace(/ /g, '_')}`;
    const responsible = RESPONSIBLES[i % RESPONSIBLES.length];
    const closeDate = inQuarter ? addDays(qs, r.int(0, daysBetween(qs, qe))) : addDays(today, r.pick([-60, -30, 120, 150, 200]));
    const createDate = addDays(closeDate, -r.int(60, 400));
    crm.push({
      optyId, optyName, accountName: account, responsible, status: 'In Progress', currency: 'EUR',
      createDate: new Date(createDate + 'T00:00:00Z'), closeDate: new Date(closeDate + 'T00:00:00Z'),
      probability: prob, revenue, expectedRevenue: Math.round((revenue * prob) / 100),
    });
    if (strat) strategic.push(optyId);
    if (grade === null) return;
    const versions = nHist > 0 ? history(grade, r, nHist, today) : [{ date: addDays(today, -r.int(3, 40)), scores: randScores(grade, r) }];
    for (const v of versions) {
      scs.push({ rawName: optyName, accountName: account, optyId, responsible, scoredAt: new Date(v.date + 'T00:00:00Z'), ...v.scores });
    }
    if (i === 7 || i === 4) {
      crit.push(
        { rawName: optyName, accountName: account, component: 'Champion', criterion: 'Champion vorhanden?', rating: '1 – Ja, inkl. Beziehung', comment: 'Ansprechpartner identifiziert, Einfluss auf Entscheidung noch unklar', nextAction: 'Rolle im Buying Center verifizieren' },
        { rawName: optyName, accountName: account, component: 'Decision Process', criterion: 'Roadmap transparent?', rating: '0 – kein zeitliches Commitment', comment: 'Kunde nennt keinen verbindlichen Zeitrahmen', nextAction: 'Verbindlichen Entscheidungszeitpunkt erfragen' },
      );
    }
  });

  // Zwei Scorecards mit Matching-Problemen wie im Dummy (ohne Opty ID).
  scs.push({ rawName: 'GRUNWALD-2_Verpackungslinie_Retrofit', accountName: 'Grunwald Verpackungstechnik', responsible: 'MFISCHER', scoredAt: new Date(addDays(today, -5) + 'T00:00:00Z'), ...randScores(19, r) });
  scs.push({ rawName: 'Tellner Antrieb Retrofit 2026', accountName: 'Tellner Antriebssysteme', responsible: 'TWEBER', scoredAt: new Date(addDays(today, -2) + 'T00:00:00Z'), ...randScores(24, r) });

  const wbCrm = new ExcelJS.Workbook();
  sheet(wbCrm, 'CRM-Export', FIELDS.crm, crm);
  const wbSc = new ExcelJS.Workbook();
  sheet(wbSc, 'Scorecards', FIELDS.scorecards, scs);
  sheet(wbSc, 'Kriterien', CRITERIA_FIELDS, crit);

  const header = (f: FieldDef[]) => f.map((x) => x.labels[0]);
  await runImport(db, 'crm', await toBuffer(wbCrm), 'demo-crm.xlsx', suggestMapping(FIELDS.crm, header(FIELDS.crm)));
  await runImport(db, 'scorecards', await toBuffer(wbSc), 'demo-scorecards.xlsx', suggestMapping(FIELDS.scorecards, header(FIELDS.scorecards)));

  const flag = db.prepare('INSERT INTO flags (opty_id, strategically_important) VALUES (?, 1) ON CONFLICT(opty_id) DO UPDATE SET strategically_important = 1');
  for (const id of strategic) flag.run(id);
}

