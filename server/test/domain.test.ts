import { describe, expect, it } from 'vitest';
import { biggestGap, classifyStatus, deriveSalesStage, isForecastRisk, MAX_GRADE, type ComponentScores } from '../src/domain/meddpicc.ts';
import { quarterBounds, resolveDateRange } from '../src/domain/dates.ts';
import { funnelValues, isCritical, kpis, stageClusters, applyFilters } from '../src/domain/pipeline.ts';
import type { OpportunityView } from '../src/domain/types.ts';

describe('MEDDPICC', () => {
  it('Maximum ist 42', () => expect(MAX_GRADE).toBe(42));

  it.each([
    [null, 'Ohne Scorecard'],
    [0, 'Unqualified'],
    [10, 'Unqualified'],
    [11, 'At Risk'],
    [21, 'At Risk'],
    [22, 'Progressing / Validating'],
    [31, 'Progressing / Validating'],
    [32, 'High Probability'],
    [42, 'High Probability'],
  ])('Status für Grade %s', (g, s) => expect(classifyStatus(g as number | null)).toBe(s));

  it.each([
    [null, null],
    [0, 'Closed'],
    [100, 'Closed'],
    [1, 'Evaluation'],
    [10, 'Evaluation'],
    [11, 'Relationship Investigation'],
    [20, 'Relationship Investigation'],
    [21, 'Solution'],
    [30, 'Solution'],
    [31, 'Quotation'],
    [50, 'Quotation'],
    [51, 'Negotiation'],
    [80, 'Negotiation'],
    [99, 'Negotiation'],
  ])('Sales Stage für Probability %s', (p, s) => expect(deriveSalesStage(p as number | null)).toBe(s));

  it('Forecast-Risiko: Probability ≥ 50 und Grade unter 40 %', () => {
    expect(isForecastRisk(50, 16)).toBe(true); // 38 %
    expect(isForecastRisk(50, 17)).toBe(false); // 40,5 %
    expect(isForecastRisk(49, 0)).toBe(false);
    expect(isForecastRisk(null, 0)).toBe(false);
    expect(isForecastRisk(90, null)).toBe(false);
  });

  it('größter Gap ist die Komponente mit dem kleinsten Anteil, bei Gleichstand die erste', () => {
    const s: ComponentScores = {
      Metrics: 6, 'Economic Buyer': 4, 'Decision Criteria': 6, 'Decision Process': 3,
      Paperwork: 2, 'Implicate the Pain': 4, Champion: 6, Competition: 6,
    };
    expect(biggestGap(s)).toBe('Decision Process');
    expect(biggestGap(null)).toBe(null);
  });
});

describe('Zeiträume (feste Uhr 08.08.2026, Samstag)', () => {
  const T = '2026-08-08';
  it.each([
    ['diese', 'Woche', 1, ['2026-08-03', '2026-08-09']],
    ['nächste', 'Woche', 2, ['2026-08-10', '2026-08-23']],
    ['letzte', 'Woche', 1, ['2026-07-27', '2026-08-02']],
    ['diese', 'Monat', 1, ['2026-08-01', '2026-08-31']],
    ['nächste', 'Monat', 6, ['2026-09-01', '2027-02-28']],
    ['diese', 'Quartal', 1, ['2026-07-01', '2026-09-30']],
    ['nächste', 'Quartal', 2, ['2026-10-01', '2027-03-31']],
    ['letzte', 'Quartal', 3, ['2025-10-01', '2026-06-30']],
    ['diese', 'Jahr', 1, ['2026-01-01', '2026-12-31']],
    ['letzte', 'Jahr', 2, ['2024-01-01', '2025-12-31']],
    ['nächste', 'Jahr', 1, ['2027-01-01', '2027-12-31']],
  ] as const)('%s %s × %i', (dir, unit, n, exp) => expect(resolveDateRange(dir, unit, n, T)).toEqual(exp));

  it('über den Jahreswechsel', () => {
    expect(resolveDateRange('letzte', 'Monat', 1, '2026-01-15')).toEqual(['2025-12-01', '2025-12-31']);
    expect(resolveDateRange('letzte', 'Woche', 1, '2026-01-01')).toEqual(['2025-12-22', '2025-12-28']);
  });

  it('Monatsende und Schaltjahr', () => {
    expect(resolveDateRange('diese', 'Monat', 1, '2028-02-10')).toEqual(['2028-02-01', '2028-02-29']);
    expect(resolveDateRange('nächste', 'Monat', 1, '2026-01-31')).toEqual(['2026-02-01', '2026-02-28']);
  });

  it('Anzahl kleiner 1 zählt als 1', () => expect(resolveDateRange('nächste', 'Monat', 0, T)).toEqual(['2026-09-01', '2026-09-30']));

  it('Quartalsgrenzen', () => {
    expect(quarterBounds('2026-12-10')).toEqual(['2026-10-01', '2026-12-31']);
    expect(quarterBounds('2026-01-01')).toEqual(['2026-01-01', '2026-03-31']);
  });
});

function opp(p: Partial<OpportunityView>): OpportunityView {
  return {
    key: p.optyId ?? 'x', optyId: 'x', optyName: 'n', rawName: null, accountName: 'A', responsible: 'R', crmStatus: null,
    currency: 'EUR', createDate: null, closeDate: '2026-08-20', probability: 50, revenue: 1000, expectedRevenue: 500,
    hasScorecard: true, grade: 21, scores: null, meddpiccStatus: 'At Risk', biggestGap: null, history: [],
    lastScorecardDate: null, lastChangedAt: null, strategicallyImportant: false, matchStatus: 'matched', candidates: [],
    isFocusQuarter: false, isForecastRisk: false, salesStage: deriveSalesStage(p.probability ?? 50), closeSubtype: null,
    ...p,
  };
}

describe('Pipeline', () => {
  it('Kritisch: Close im Zeitraum und unter Schwelle, Grenzen inklusive', () => {
    const o = opp({ closeDate: '2026-09-30', grade: 31 }); // 73,8 %
    expect(isCritical(o, '2026-07-01', '2026-09-30', 75)).toBe(true);
    expect(isCritical(o, '2026-07-01', '2026-09-29', 75)).toBe(false);
    expect(isCritical(o, '2026-07-01', '2026-09-30', 70)).toBe(false);
    expect(isCritical(opp({ grade: null }), '2026-01-01', '2026-12-31', 75)).toBe(false);
  });

  it('Funnel CRM-gewichtet: Revenue × Probability je Stage', () => {
    const r = funnelValues([opp({ probability: 40, revenue: 1000 }), opp({ probability: 50, revenue: 2000 }), opp({ probability: 90, revenue: 100 })], 'crm', 75);
    expect(r).toEqual([
      { stage: 'Quotation', value: 400 + 1000 },
      { stage: 'Negotiation', value: 90 },
    ]);
  });

  it('Funnel MEDDPICC-gefiltert: voller Revenue nur ab Schwelle, ohne Scorecard nicht gezählt', () => {
    const r = funnelValues(
      [opp({ probability: 40, revenue: 1000, grade: 32 }), opp({ probability: 40, revenue: 5000, grade: 10 }), opp({ probability: 40, revenue: 7000, grade: null })],
      'meddpicc',
      75,
    );
    expect(r).toEqual([{ stage: 'Quotation', value: 1000 }]);
  });

  it('Funnel ohne Werte zeigt alle Stages mit 0', () => {
    expect(funnelValues([], 'crm', 75)).toHaveLength(6);
  });

  it('Cluster zusammengefasst und nach Close Date sortiert', () => {
    const c = stageClusters([opp({ optyId: 'b', probability: 5, closeDate: '2026-12-01' }), opp({ optyId: 'a', probability: 25, closeDate: '2026-09-01' }), opp({ optyId: 'c', probability: 100 })], true);
    expect(c.map((x) => x.cluster)).toEqual(['Evaluation – Solution', 'Closed']);
    expect(c[0].items.map((o) => o.optyId)).toEqual(['a', 'b']);
    expect(stageClusters([opp({ probability: 5 }), opp({ probability: 25 })], false).map((x) => x.cluster)).toEqual(['Evaluation', 'Solution']);
  });

  it('KPIs zählen nicht zugeordnete Scorecards nur in der Gesamtzahl', () => {
    const k = kpis([opp({ optyId: 'a', grade: 20, revenue: 100, expectedRevenue: 50 }), opp({ optyId: 'b', hasScorecard: false, grade: null, revenue: 200, expectedRevenue: 20 }), opp({ optyId: null, grade: 40, revenue: null })]);
    expect(k).toMatchObject({ total: 3, matched: 2, withScorecard: 1, avgGrade: 20, totalRevenue: 300, weightedRevenue: 70 });
  });

  it('Zusatzfilter', () => {
    const list = [opp({ optyId: 'a', responsible: 'X', strategicallyImportant: true }), opp({ optyId: 'b', responsible: 'Y', hasScorecard: false })];
    const base = { responsible: [], status: [], strategicOnly: false, scorecardOnly: false };
    expect(applyFilters(list, { ...base, responsible: ['Y'] }).map((o) => o.optyId)).toEqual(['b']);
    expect(applyFilters(list, { ...base, strategicOnly: true }).map((o) => o.optyId)).toEqual(['a']);
    expect(applyFilters(list, { ...base, scorecardOnly: true }).map((o) => o.optyId)).toEqual(['a']);
  });
});
