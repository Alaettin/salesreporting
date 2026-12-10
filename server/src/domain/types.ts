import type { ComponentName, ComponentScores, MeddpiccStatus, SalesStage } from './meddpicc.ts';

export type MatchStatus = 'matched' | 'no_scorecard' | 'ambiguous' | 'no_candidate';

export interface ScorecardVersion {
  id: number;
  date: string;
  grade: number;
  scores: ComponentScores;
}

export interface Criterion {
  component: string | null;
  criterion: string;
  rating: string | null;
  comment: string | null;
  nextAction: string | null;
}

export interface Candidate {
  optyId: string;
  label: string;
}

/** Eine Zeile der Pipeline: eine Opportunity aus dem CRM-Export oder eine nicht zugeordnete Scorecard. */
export interface OpportunityView {
  key: string;
  optyId: string | null;
  optyName: string | null;
  rawName: string | null;
  accountName: string;
  responsible: string | null;
  crmStatus: string | null;
  currency: string | null;
  createDate: string | null;
  closeDate: string | null;
  probability: number | null;
  revenue: number | null;
  expectedRevenue: number | null;
  hasScorecard: boolean;
  grade: number | null;
  scores: ComponentScores | null;
  meddpiccStatus: MeddpiccStatus;
  biggestGap: ComponentName | null;
  history: ScorecardVersion[];
  lastScorecardDate: string | null;
  lastChangedAt: string | null;
  strategicallyImportant: boolean;
  matchStatus: MatchStatus;
  candidates: Candidate[];
  isFocusQuarter: boolean;
  isForecastRisk: boolean;
  salesStage: SalesStage | null;
  closeSubtype: 'Won' | 'Rejected' | null;
}

export interface OpportunityDetail extends OpportunityView {
  criteria: Criterion[];
}

export interface FilterDefaults {
  direction: 'letzte' | 'diese' | 'nächste';
  unit: 'Woche' | 'Monat' | 'Quartal' | 'Jahr';
  count: number;
  threshold: number;
}

export const DEFAULT_FILTERS: FilterDefaults = { direction: 'diese', unit: 'Quartal', count: 1, threshold: 75 };
