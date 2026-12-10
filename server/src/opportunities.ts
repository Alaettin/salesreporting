import type { DB } from './db/db.ts';
import {
  biggestGap,
  classifyStatus,
  deriveCloseSubtype,
  deriveSalesStage,
  isForecastRisk,
  type ComponentScores,
} from './domain/meddpicc.ts';
import { quarterBounds } from './domain/dates.ts';
import type { Candidate, Criterion, MatchStatus, OpportunityDetail, OpportunityView, ScorecardVersion } from './domain/types.ts';

interface OppRow {
  opty_id: string;
  opty_name: string;
  account_name: string;
  responsible: string | null;
  status: string | null;
  currency: string | null;
  create_date: string | null;
  close_date: string | null;
  probability: number | null;
  revenue: number | null;
  expected_revenue: number | null;
  strategically_important: number | null;
}

interface ScRow {
  id: number;
  raw_name: string;
  account_name: string;
  responsible: string | null;
  scored_at: string;
  scores: string;
  grade: number;
  opty_id: string | null;
  match_status: MatchStatus;
  candidates: string;
}

function versions(rows: ScRow[]): ScorecardVersion[] {
  return rows
    .map((r) => ({ id: r.id, date: r.scored_at, grade: r.grade, scores: JSON.parse(r.scores) as ComponentScores }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));
}

function finish(
  base: Omit<OpportunityView, 'grade' | 'scores' | 'meddpiccStatus' | 'biggestGap' | 'lastScorecardDate' | 'lastChangedAt' | 'isFocusQuarter' | 'isForecastRisk' | 'salesStage' | 'closeSubtype' | 'hasScorecard'>,
  today: string,
): OpportunityView {
  const latest = base.history.at(-1) ?? null;
  const grade = latest?.grade ?? null;
  const [qs, qe] = quarterBounds(today);
  return {
    ...base,
    hasScorecard: latest !== null,
    grade,
    scores: latest?.scores ?? null,
    meddpiccStatus: classifyStatus(grade),
    biggestGap: biggestGap(latest?.scores ?? null),
    lastScorecardDate: latest?.date ?? null,
    lastChangedAt: latest?.date ?? base.createDate,
    isFocusQuarter: base.closeDate !== null && qs <= base.closeDate && base.closeDate <= qe,
    isForecastRisk: isForecastRisk(base.probability, grade),
    salesStage: deriveSalesStage(base.probability),
    closeSubtype: base.probability === null ? null : deriveCloseSubtype(base.probability),
  };
}

/** Alle aktiven Opportunities plus nicht zugeordnete Scorecards (je Name/Account die Versionen gebündelt). */
export function listOpportunities(db: DB, today: string): OpportunityView[] {
  const opps = db
    .prepare(
      `SELECT o.*, f.strategically_important FROM opportunities o
       LEFT JOIN flags f ON f.opty_id = o.opty_id WHERE o.active = 1 ORDER BY o.account_name, o.opty_name`,
    )
    .all() as OppRow[];
  const scs = db.prepare('SELECT * FROM scorecards').all() as ScRow[];

  const byOpty = new Map<string, ScRow[]>();
  const unmatched = new Map<string, ScRow[]>();
  for (const s of scs) {
    if (s.opty_id) {
      const list = byOpty.get(s.opty_id) ?? [];
      list.push(s);
      byOpty.set(s.opty_id, list);
    } else {
      const k = JSON.stringify([s.raw_name, s.account_name]);
      const list = unmatched.get(k) ?? [];
      list.push(s);
      unmatched.set(k, list);
    }
  }

  const result: OpportunityView[] = opps.map((o) => {
    const history = versions(byOpty.get(o.opty_id) ?? []);
    return finish(
      {
        key: o.opty_id,
        optyId: o.opty_id,
        optyName: o.opty_name,
        rawName: null,
        accountName: o.account_name,
        responsible: o.responsible,
        crmStatus: o.status,
        currency: o.currency,
        createDate: o.create_date,
        closeDate: o.close_date,
        probability: o.probability,
        revenue: o.revenue,
        expectedRevenue: o.expected_revenue,
        history,
        strategicallyImportant: o.strategically_important === 1,
        matchStatus: history.length ? 'matched' : 'no_scorecard',
        candidates: [],
      },
      today,
    );
  });

  for (const rows of unmatched.values()) {
    const latest = rows.reduce((a, b) => (b.scored_at > a.scored_at ? b : a));
    result.push(
      finish(
        {
          key: `sc:${latest.id}`,
          optyId: null,
          optyName: null,
          rawName: latest.raw_name,
          accountName: latest.account_name,
          responsible: latest.responsible,
          crmStatus: null,
          currency: null,
          createDate: null,
          closeDate: null,
          probability: null,
          revenue: null,
          expectedRevenue: null,
          history: versions(rows),
          strategicallyImportant: false,
          matchStatus: latest.match_status,
          candidates: JSON.parse(latest.candidates) as Candidate[],
        },
        today,
      ),
    );
  }
  return result;
}

export function getOpportunity(db: DB, optyId: string, today: string): OpportunityDetail | null {
  const view = listOpportunities(db, today).find((o) => o.optyId === optyId);
  if (!view) return null;
  const latest = view.history.at(-1);
  const criteria = latest
    ? (db
        .prepare(
          'SELECT component, criterion, rating, comment, next_action AS nextAction FROM scorecard_criteria WHERE scorecard_id = ? ORDER BY id',
        )
        .all(latest.id) as Criterion[])
    : [];
  return { ...view, criteria };
}

export function setStrategic(db: DB, optyId: string, value: boolean): boolean {
  const exists = db.prepare('SELECT 1 FROM opportunities WHERE opty_id = ?').get(optyId);
  if (!exists) return false;
  db.prepare(
    `INSERT INTO flags (opty_id, strategically_important) VALUES (?, ?)
     ON CONFLICT(opty_id) DO UPDATE SET strategically_important = excluded.strategically_important`,
  ).run(optyId, value ? 1 : 0);
  return true;
}
