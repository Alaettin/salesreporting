import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { openDb } from '../src/db/db.ts';
import { FIELDS } from '../src/import/fields.ts';
import { buildTemplate, preview, runImport } from '../src/import/run.ts';
import { suggestMapping, toDate, toNumber, toPercent } from '../src/import/xlsx.ts';
import { listOpportunities } from '../src/opportunities.ts';
import { matchOne, similarity } from '../src/matching/matching.ts';
import { loadDemo } from '../src/demo.ts';
import { TODAY, xlsx } from './helpers.ts';

const crmHeader = ['Opty ID', 'Opty Name', 'Account', 'Responsible', 'Close Date', 'Probability', 'Revenue'];
const scHeader = ['Opportunity', 'Account', 'Opty ID', 'Datum', 'Metrics', 'Economic Buyer', 'Decision Criteria', 'Decision Process', 'Paperwork', 'Implicate the Pain', 'Champion', 'Competition'];
const auto = (kind: 'crm' | 'scorecards', h: string[]) => suggestMapping(FIELDS[kind], h);

describe('Werte umwandeln', () => {
  const c = (v: string | number | Date | null, pct = false) => ({ v, pct });
  it('Datum', () => {
    expect(toDate(c('18.12.2026'))).toBe('2026-12-18');
    expect(toDate(c('2026-12-18'))).toBe('2026-12-18');
    expect(toDate(c(new Date('2026-12-18T00:00:00Z')))).toBe('2026-12-18');
    expect(toDate(c(46374))).toBe('2026-12-18');
    expect(toDate(c('31.02.2026'))).toBe(null);
    expect(toDate(c('morgen'))).toBe(null);
  });
  it('Zahl, deutsch und englisch', () => {
    expect(toNumber(c('91.000'))).toBe(91000);
    expect(toNumber(c('91,000'))).toBe(91000);
    expect(toNumber(c('1.234,50 €'))).toBe(1234.5);
    expect(toNumber(c('1,234.50'))).toBe(1234.5);
    expect(toNumber(c('1,5'))).toBe(1.5);
    expect(toNumber(c('abc'))).toBe(null);
  });
  it('Prozent: Excel-Prozentzelle 0,7 = 70', () => {
    expect(toPercent(c(0.7, true))).toBe(70);
    expect(toPercent(c(70))).toBe(70);
    expect(toPercent(c('70 %'))).toBe(70);
  });
});

describe('Spaltenzuordnung', () => {
  it('erkennt Synonyme unabhängig von Schreibweise', () => {
    const m = suggestMapping(FIELDS.crm, ['opportunity id', 'Opportunity Name', 'Kunde', 'Abschlussdatum', 'CRM Probability', 'Umsatz']);
    expect(m).toMatchObject({ optyId: 'opportunity id', optyName: 'Opportunity Name', accountName: 'Kunde', closeDate: 'Abschlussdatum', probability: 'CRM Probability', revenue: 'Umsatz' });
  });
  it('vergibt keine Spalte doppelt', () => {
    const m = suggestMapping(FIELDS.crm, ['Name']);
    expect(Object.values(m).filter((v) => v === 'Name')).toHaveLength(1);
  });
});

describe('Vorlagen', () => {
  it('Vorlage einlesen ergibt die Beispielwerte', async () => {
    const db = openDb(':memory:');
    const crm = await buildTemplate('crm');
    const p = await preview(db, 'crm', crm);
    expect(p.headers).toEqual(FIELDS.crm.map((f) => f.labels[0]));
    const r = await runImport(db, 'crm', crm, 'vorlage.xlsx', p.mapping);
    expect(r).toMatchObject({ rowsOk: 2, rowsError: 0 });

    const sc = await buildTemplate('scorecards');
    const ps = await preview(db, 'scorecards', sc);
    const rs = await runImport(db, 'scorecards', sc, 'vorlage.xlsx', ps.mapping);
    expect(rs).toMatchObject({ rowsOk: 2, rowsError: 0, criteria: 2 });

    const list = listOpportunities(db, TODAY);
    const kessler = list.find((o) => o.optyId === '1-A1234')!;
    expect(kessler).toMatchObject({ closeDate: '2026-12-18', probability: 70, revenue: 91000, expectedRevenue: 63700, matchStatus: 'matched' });
    expect(kessler.history).toHaveLength(1);
    // Zweite Scorecard hat keine Opty ID und einen anderen Namen: Name-Ähnlichkeit im Account
    const nordwind = list.find((o) => o.optyId === '1-B5678')!;
    expect(nordwind.matchStatus).toBe('matched');
  });
});

describe('Import CRM', () => {
  it('meldet fehlerhafte Zeilen und importiert die übrigen', async () => {
    const db = openDb(':memory:');
    const buf = await xlsx({
      CRM: [
        crmHeader,
        ['1-A', 'A-1', 'Acme', 'X', '18.12.2026', 50, 1000],
        ['1-B', 'B-1', 'Beta', 'X', 'kein Datum', 50, 1000],
        ['1-C', 'C-1', 'Gamma', 'X', '18.12.2026', 150, 1000],
        ['', 'D-1', 'Delta', 'X', '18.12.2026', 50, 1000],
      ],
    });
    const r = await runImport(db, 'crm', buf, 'x.xlsx', auto('crm', crmHeader));
    expect(r.rowsOk).toBe(1);
    expect(r.errors.map((e) => e.row)).toEqual([3, 4, 5]);
    expect(r.errors[0].message).toContain('kein Datum');
    expect(r.errors[1].message).toContain('zwischen 0 und 100');
    expect(r.errors[2].message).toContain('Opty ID fehlt');
  });

  it('lehnt eine Zuordnung ohne Pflichtspalte ab', async () => {
    const db = openDb(':memory:');
    const buf = await xlsx({ CRM: [crmHeader, ['1-A', 'A', 'Acme', 'X', '18.12.2026', 50, 1000]] });
    await expect(runImport(db, 'crm', buf, 'x.xlsx', { ...auto('crm', crmHeader), revenue: null })).rejects.toThrow('Revenue');
  });

  it('neuer Export deaktiviert fehlende Opportunities statt sie zu löschen', async () => {
    const db = openDb(':memory:');
    const m = auto('crm', crmHeader);
    await runImport(db, 'crm', await xlsx({ CRM: [crmHeader, ['1-A', 'A', 'Acme', 'X', '18.12.2026', 50, 1000], ['1-B', 'B', 'Beta', 'X', '18.12.2026', 50, 1000]] }), 'a.xlsx', m);
    const r = await runImport(db, 'crm', await xlsx({ CRM: [crmHeader, ['1-A', 'A', 'Acme', 'X', '18.12.2026', 60, 1000]] }), 'b.xlsx', m);
    expect(r.deactivated).toBe(1);
    expect(listOpportunities(db, TODAY).map((o) => [o.optyId, o.probability])).toEqual([['1-A', 60]]);
    expect((db.prepare('SELECT COUNT(*) n FROM opportunities').get() as { n: number }).n).toBe(2);
  });
});

describe('Import Scorecards', () => {
  it('Komponente über Maximum ist ein Fehler', async () => {
    const db = openDb(':memory:');
    const buf = await xlsx({ Scorecards: [scHeader, ['X', 'Acme', '', '01.12.2026', 7, 4, 6, 6, 4, 4, 6, 6]] });
    const r = await runImport(db, 'scorecards', buf, 's.xlsx', auto('scorecards', scHeader));
    expect(r.rowsOk).toBe(0);
    expect(r.errors[0].message).toContain('Metrics');
  });

  it('mehrere Stände ergeben den Verlauf, Re-Import dupliziert nicht', async () => {
    const db = openDb(':memory:');
    await runImport(db, 'crm', await xlsx({ CRM: [crmHeader, ['1-A', 'ACME-1_DTI', 'Acme', 'X', '18.12.2026', 50, 1000]] }), 'c.xlsx', auto('crm', crmHeader));
    const sc = await xlsx({
      Scorecards: [
        scHeader,
        ['ACME-1_DTI', 'Acme', '1-A', '01.10.2026', 1, 1, 1, 1, 1, 1, 1, 1],
        ['ACME-1_DTI', 'Acme', '1-A', '01.12.2026', 3, 2, 3, 3, 2, 2, 3, 3],
      ],
    });
    await runImport(db, 'scorecards', sc, 's.xlsx', auto('scorecards', scHeader));
    await runImport(db, 'scorecards', sc, 's.xlsx', auto('scorecards', scHeader));
    const o = listOpportunities(db, TODAY)[0];
    expect(o.history.map((h) => [h.date, h.grade])).toEqual([['2026-10-01', 8], ['2026-12-01', 21]]);
    expect(o.grade).toBe(21);
    expect(o.meddpiccStatus).toBe('At Risk');
  });
});

describe('Matching', () => {
  const opps = [
    { opty_id: '1-A', opty_name: 'KESSLER-1-4_DTI_Subscription', account_name: 'Kessler Maschinenbau' },
    { opty_id: '1-B', opty_name: 'KESSLER-1-9_DPP_Package', account_name: 'Kessler Maschinenbau' },
    { opty_id: '1-C', opty_name: 'TELLNER-1-8_OnPrem_Rollout', account_name: 'Tellner Antriebssysteme' },
  ];
  const none = new Map<string, string>();

  it('Opty ID gewinnt', () => expect(matchOne({ rawName: 'egal', accountName: 'egal', optyIdHint: '1-B' }, opps, none)).toMatchObject({ optyId: '1-B', status: 'matched' }));
  it('unbekannte Opty ID fällt auf Namen zurück', () =>
    expect(matchOne({ rawName: 'kessler 1 4 dti subscription', accountName: 'x', optyIdHint: '1-ZZ' }, opps, none)).toMatchObject({ optyId: '1-A' }));
  it('manuelle Regel', () =>
    expect(matchOne({ rawName: 'Retrofit', accountName: 'Tellner Antriebssysteme', optyIdHint: null }, opps, new Map([[JSON.stringify(['Retrofit', 'Tellner Antriebssysteme']), '1-C']]))).toMatchObject({ optyId: '1-C', status: 'matched' }));
  it('Ähnlichkeit im selben Account', () =>
    expect(matchOne({ rawName: 'Kessler DPP Package', accountName: 'Kessler Maschinenbau', optyIdHint: null }, opps, none)).toMatchObject({ optyId: '1-B', status: 'matched' }));
  it('mehrdeutig', () => {
    const r = matchOne({ rawName: 'Kessler Rollout', accountName: 'Kessler Maschinenbau', optyIdHint: null }, opps, none);
    expect(r.status).toBe('ambiguous');
    expect(r.candidates.map((c) => c.optyId).sort()).toEqual(['1-A', '1-B']);
  });
  it('kein Kandidat, Account-Opportunities als Vorschlag', () => {
    const r = matchOne({ rawName: 'Tellner Antrieb Retrofit 2026', accountName: 'Tellner Antriebssysteme', optyIdHint: null }, opps, none);
    expect(r).toMatchObject({ optyId: null, status: 'no_candidate' });
    expect(r.candidates.map((c) => c.optyId)).toEqual(['1-C']);
  });
  it('Ähnlichkeit zählt Wörter der Scorecard', () => expect(similarity('a b c d', 'a-b_x')).toBe(0.5));
});

describe('Demo-Daten', () => {
  it('ergeben 20 Opportunities und 2 offene Matching-Fälle wie im Dummy', async () => {
    const db = openDb(':memory:');
    await loadDemo(db, TODAY);
    const list = listOpportunities(db, TODAY);
    expect(list.filter((o) => o.optyId)).toHaveLength(20);
    expect(list.filter((o) => o.optyId && !o.hasScorecard)).toHaveLength(3);
    expect(list.filter((o) => !o.optyId).map((o) => o.rawName).sort()).toEqual(['GRUNWALD-2_Verpackungslinie_Retrofit', 'Tellner Antrieb Retrofit 2026']);
    expect(list.filter((o) => o.strategicallyImportant)).toHaveLength(3);
    expect(list.filter((o) => o.history.length >= 3)).toHaveLength(3);
    expect(list.some((o) => o.isForecastRisk)).toBe(true);
  });

  it('Kriterien landen an der Opportunity', async () => {
    const db = openDb(':memory:');
    await loadDemo(db, TODAY);
    const n = (db.prepare('SELECT COUNT(*) n FROM scorecard_criteria').get() as { n: number }).n;
    expect(n).toBe(4);
  });
});

void ExcelJS;
