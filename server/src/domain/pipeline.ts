// Rechenlogik aus components.py und app.py des Dummys. Rein, ohne DOM und ohne Node.
import { CLUSTER_ORDER_MERGED, MAX_GRADE, STAGE_CLUSTER_MAP, STAGE_ORDER, STATUSES, type MeddpiccStatus, type SalesStage } from './meddpicc.ts';
import type { OpportunityView } from './types.ts';

export interface Kpis {
  total: number;
  matched: number;
  withScorecard: number;
  avgGrade: number;
  totalRevenue: number;
  weightedRevenue: number;
  forecastRisks: number;
}

export function kpis(opps: OpportunityView[]): Kpis {
  const matched = opps.filter((o) => o.optyId !== null);
  const sc = matched.filter((o) => o.hasScorecard);
  return {
    total: opps.length,
    matched: matched.length,
    withScorecard: sc.length,
    avgGrade: sc.length ? sc.reduce((s, o) => s + (o.grade ?? 0), 0) / sc.length : 0,
    totalRevenue: matched.reduce((s, o) => s + (o.revenue ?? 0), 0),
    weightedRevenue: matched.reduce((s, o) => s + (o.expectedRevenue ?? 0), 0),
    forecastRisks: matched.filter((o) => o.isForecastRisk).length,
  };
}

export interface ExtraFilters {
  responsible: string[];
  status: MeddpiccStatus[];
  strategicOnly: boolean;
  scorecardOnly: boolean;
}

export function applyFilters(opps: OpportunityView[], f: ExtraFilters): OpportunityView[] {
  return opps.filter(
    (o) =>
      (!f.responsible.length || (o.responsible !== null && f.responsible.includes(o.responsible))) &&
      (!f.status.length || f.status.includes(o.meddpiccStatus)) &&
      (!f.strategicOnly || o.strategicallyImportant) &&
      (!f.scorecardOnly || o.hasScorecard),
  );
}

export const meddpiccPct = (grade: number | null) => (grade === null ? null : (grade / MAX_GRADE) * 100);

/** Close Date im Zeitraum, aber MEDDPICC unter dem Schwellenwert. */
export function isCritical(o: OpportunityView, start: string, end: string, threshold: number): boolean {
  const pct = meddpiccPct(o.grade);
  return o.closeDate !== null && start <= o.closeDate && o.closeDate <= end && pct !== null && pct < threshold;
}

export type FunnelMode = 'crm' | 'meddpicc';

export function funnelValues(opps: OpportunityView[], mode: FunnelMode, threshold: number): { stage: SalesStage; value: number }[] {
  const values = new Map<SalesStage, number>(STAGE_ORDER.map((s) => [s, 0]));
  for (const o of opps) {
    if (!o.salesStage) continue;
    let v: number;
    if (mode === 'crm') v = ((o.revenue ?? 0) * (o.probability ?? 0)) / 100;
    else {
      if (o.grade === null) continue;
      v = meddpiccPct(o.grade)! >= threshold ? (o.revenue ?? 0) : 0;
    }
    values.set(o.salesStage, values.get(o.salesStage)! + v);
  }
  const present = STAGE_ORDER.filter((s) => values.get(s)! > 0);
  return (present.length ? present : [...STAGE_ORDER]).map((stage) => ({ stage, value: values.get(stage)! }));
}

export function stageClusters(opps: OpportunityView[], merged: boolean): { cluster: string; items: OpportunityView[] }[] {
  const order = merged ? CLUSTER_ORDER_MERGED : [...STAGE_ORDER];
  const grouped = new Map<string, OpportunityView[]>(order.map((c) => [c, []]));
  for (const o of opps) {
    if (!o.salesStage) continue;
    grouped.get(merged ? STAGE_CLUSTER_MAP[o.salesStage] : o.salesStage)!.push(o);
  }
  return order
    .map((cluster) => ({ cluster, items: [...grouped.get(cluster)!].sort((a, b) => (a.closeDate ?? '').localeCompare(b.closeDate ?? '')) }))
    .filter((c) => c.items.length > 0);
}

export function revenueByStatus(opps: OpportunityView[]): { status: MeddpiccStatus; revenue: number }[] {
  const matched = opps.filter((o) => o.optyId !== null);
  return STATUSES.map((status) => ({
    status,
    revenue: matched.filter((o) => o.meddpiccStatus === status).reduce((s, o) => s + (o.revenue ?? 0), 0),
  }));
}

export interface ChangeEntry {
  key: string;
  optyId: string;
  account: string;
  text: string;
}

/** Management Attention: Veränderung zur Vorversion und Forecast-Risiken. */
export function changeSummary(opps: OpportunityView[]): ChangeEntry[] {
  const out: ChangeEntry[] = [];
  for (const o of opps) {
    if (!o.optyId) continue;
    if (o.history.length >= 2) {
      const [prev, curr] = o.history.slice(-2);
      const d = curr.grade - prev.grade;
      if (d !== 0) out.push({ key: `${o.key}:d`, optyId: o.optyId, account: o.accountName, text: `MEDDPICC ${prev.grade} → ${curr.grade} (${d > 0 ? '+' : ''}${d})` });
    }
    if (o.isForecastRisk) out.push({ key: `${o.key}:r`, optyId: o.optyId, account: o.accountName, text: `hohe Probability (${o.probability}%) trotz ${o.meddpiccStatus}` });
  }
  return out;
}

export const STATUS_COLORS: Record<MeddpiccStatus, string> = {
  Unqualified: '#D64545',
  'At Risk': '#F77039',
  'Progressing / Validating': '#8D3CC6',
  'High Probability': '#00A587',
  'Ohne Scorecard': '#9AA0AC',
};
