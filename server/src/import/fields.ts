import { COMPONENTS } from '../domain/meddpicc.ts';

export type FieldType = 'text' | 'date' | 'number' | 'percent' | 'score';

export interface FieldDef {
  key: string;
  /** Erstes Synonym ist die Spaltenüberschrift der Vorlage. */
  labels: string[];
  type: FieldType;
  required: boolean;
  max?: number;
  example: [string | number, string | number];
}

export type ImportKind = 'crm' | 'scorecards';
export const IMPORT_KINDS: ImportKind[] = ['crm', 'scorecards'];

export const CRM_FIELDS: FieldDef[] = [
  { key: 'optyId', labels: ['Opty ID', 'Opportunity ID', 'Opp ID', 'ID'], type: 'text', required: true, example: ['1-A1234', '1-B5678'] },
  { key: 'optyName', labels: ['Opty Name', 'Opportunity Name', 'Opportunity', 'Name'], type: 'text', required: true, example: ['KESSLER-1-4_DTI_Subscription', 'NORDWIND-1-3_DPP_Package'] },
  { key: 'accountName', labels: ['Account', 'Account Name', 'Kunde', 'Firma'], type: 'text', required: true, example: ['Kessler Maschinenbau', 'Nordwind Logistik AG'] },
  { key: 'responsible', labels: ['Responsible', 'Owner', 'Verantwortlich', 'Vertrieb'], type: 'text', required: false, example: ['MFISCHER', 'TWEBER'] },
  { key: 'status', labels: ['Status', 'Opty Status'], type: 'text', required: false, example: ['In Progress', 'In Progress'] },
  { key: 'currency', labels: ['Currency', 'Währung'], type: 'text', required: false, example: ['EUR', 'EUR'] },
  { key: 'createDate', labels: ['Create Date', 'Created', 'Anlagedatum', 'Erstellt am'], type: 'date', required: false, example: ['2026-03-02', '2026-05-14'] },
  { key: 'closeDate', labels: ['Close Date', 'Abschlussdatum', 'Closing Date', 'Expected Close'], type: 'date', required: true, example: ['2026-12-18', '2027-03-31'] },
  { key: 'probability', labels: ['Probability', 'CRM Probability', 'Wahrscheinlichkeit', 'Prob'], type: 'percent', required: true, example: [70, 40] },
  { key: 'revenue', labels: ['Revenue', 'Umsatz', 'Amount', 'Betrag'], type: 'number', required: true, example: [91000, 48000] },
  { key: 'expectedRevenue', labels: ['Expected Revenue', 'Weighted Revenue', 'Erwarteter Umsatz'], type: 'number', required: false, example: [63700, 19200] },
];

export const SCORECARD_FIELDS: FieldDef[] = [
  { key: 'rawName', labels: ['Opportunity', 'Opportunity Name', 'Opty Name', 'Name'], type: 'text', required: true, example: ['KESSLER-1-4_DTI_Subscription', 'Nordwind DPP Rollout'] },
  { key: 'accountName', labels: ['Account', 'Account Name', 'Kunde', 'Firma'], type: 'text', required: true, example: ['Kessler Maschinenbau', 'Nordwind Logistik AG'] },
  { key: 'optyId', labels: ['Opty ID', 'Opportunity ID', 'Opp ID'], type: 'text', required: false, example: ['1-A1234', ''] },
  { key: 'responsible', labels: ['Responsible', 'Owner', 'Verantwortlich'], type: 'text', required: false, example: ['MFISCHER', 'TWEBER'] },
  { key: 'scoredAt', labels: ['Datum', 'Date', 'Scorecard Date', 'Bewertet am'], type: 'date', required: true, example: ['2026-11-20', '2026-12-01'] },
  ...COMPONENTS.map(
    ([name, max], i): FieldDef => ({
      key: name,
      labels: [name],
      type: 'score',
      required: true,
      max,
      example: [Math.min(max, 2 + (i % 3)), Math.min(max, 1 + (i % 4))],
    }),
  ),
];

export const CRITERIA_FIELDS: FieldDef[] = [
  { key: 'rawName', labels: ['Opportunity', 'Opportunity Name', 'Opty Name'], type: 'text', required: true, example: ['KESSLER-1-4_DTI_Subscription', 'KESSLER-1-4_DTI_Subscription'] },
  { key: 'accountName', labels: ['Account', 'Account Name', 'Kunde'], type: 'text', required: true, example: ['Kessler Maschinenbau', 'Kessler Maschinenbau'] },
  { key: 'scoredAt', labels: ['Datum', 'Date', 'Scorecard Date'], type: 'date', required: false, example: ['2026-11-20', '2026-11-20'] },
  { key: 'component', labels: ['Komponente', 'Component'], type: 'text', required: false, example: ['Champion', 'Decision Process'] },
  { key: 'criterion', labels: ['Kriterium', 'Criterion', 'Frage'], type: 'text', required: true, example: ['Champion vorhanden?', 'Roadmap transparent?'] },
  { key: 'rating', labels: ['Bewertung', 'Rating', 'Score'], type: 'text', required: false, example: ['1 – Ja, inkl. Beziehung', '0 – kein zeitliches Commitment'] },
  { key: 'comment', labels: ['Kommentar', 'Comment'], type: 'text', required: false, example: ['Einfluss auf Entscheidung noch unklar', 'Kunde nennt keinen Zeitrahmen'] },
  { key: 'nextAction', labels: ['Next Action', 'Nächster Schritt'], type: 'text', required: false, example: ['Rolle im Buying Center verifizieren', 'Entscheidungszeitpunkt erfragen'] },
];

export const FIELDS: Record<ImportKind, FieldDef[]> = { crm: CRM_FIELDS, scorecards: SCORECARD_FIELDS };
