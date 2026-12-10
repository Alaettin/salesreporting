// Fachlogik aus dem Klick-Dummy (mock_data.py, components.py), wörtlich übernommen.

export const COMPONENTS = [
  ['Metrics', 6],
  ['Economic Buyer', 4],
  ['Decision Criteria', 6],
  ['Decision Process', 6],
  ['Paperwork', 4],
  ['Implicate the Pain', 4],
  ['Champion', 6],
  ['Competition', 6],
] as const;

export type ComponentName = (typeof COMPONENTS)[number][0];
export type ComponentScores = Record<ComponentName, number>;

export const COMPONENT_NAMES: ComponentName[] = COMPONENTS.map(([n]) => n);
export const COMPONENT_MAX: Record<ComponentName, number> = Object.fromEntries(COMPONENTS) as Record<ComponentName, number>;
export const MAX_GRADE = COMPONENTS.reduce((s, [, m]) => s + m, 0); // 42

export const STATUSES = ['Unqualified', 'At Risk', 'Progressing / Validating', 'High Probability', 'Ohne Scorecard'] as const;
export type MeddpiccStatus = (typeof STATUSES)[number];

export function classifyStatus(grade: number | null): MeddpiccStatus {
  if (grade === null) return 'Ohne Scorecard';
  if (grade <= 10) return 'Unqualified';
  if (grade <= 21) return 'At Risk';
  if (grade <= 31) return 'Progressing / Validating';
  return 'High Probability';
}

export const STAGE_ORDER = ['Evaluation', 'Relationship Investigation', 'Solution', 'Quotation', 'Negotiation', 'Closed'] as const;
export type SalesStage = (typeof STAGE_ORDER)[number];

// Kaskadierende Buckets: 0 und 100 sind Closed, alles dazwischen fällt in den
// kleinsten Bucket, dessen Schwellenwert >= Probability ist.
const STAGE_THRESHOLDS: [number, SalesStage][] = [
  [10, 'Evaluation'],
  [20, 'Relationship Investigation'],
  [30, 'Solution'],
  [50, 'Quotation'],
  [80, 'Negotiation'],
  [100, 'Negotiation'],
];

export function deriveSalesStage(probability: number | null): SalesStage | null {
  if (probability === null) return null;
  if (probability === 0 || probability === 100) return 'Closed';
  for (const [t, stage] of STAGE_THRESHOLDS) if (probability <= t) return stage;
  return null;
}

export function deriveCloseSubtype(probability: number | null): 'Won' | 'Rejected' | null {
  if (probability === 100) return 'Won';
  if (probability === 0) return 'Rejected';
  return null;
}

export const STAGE_CLUSTER_MAP: Record<SalesStage, string> = {
  Evaluation: 'Evaluation – Solution',
  'Relationship Investigation': 'Evaluation – Solution',
  Solution: 'Evaluation – Solution',
  Quotation: 'Quotation',
  Negotiation: 'Negotiation',
  Closed: 'Closed',
};
export const CLUSTER_ORDER_MERGED = ['Evaluation – Solution', 'Quotation', 'Negotiation', 'Closed'];

export function isForecastRisk(probability: number | null, grade: number | null): boolean {
  return probability !== null && grade !== null && probability >= 50 && grade / MAX_GRADE < 0.4;
}

export function biggestGap(scores: ComponentScores | null): ComponentName | null {
  if (!scores) return null;
  let best: ComponentName | null = null;
  let bestPct = Infinity;
  for (const [name, max] of COMPONENTS) {
    const pct = scores[name] / max;
    if (pct < bestPct) {
      bestPct = pct;
      best = name;
    }
  }
  return best;
}

export function sumGrade(scores: ComponentScores): number {
  return COMPONENT_NAMES.reduce((s, n) => s + scores[n], 0);
}
