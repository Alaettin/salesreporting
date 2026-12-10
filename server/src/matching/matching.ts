import type { DB } from '../db/db.ts';
import type { Candidate, MatchStatus } from '../domain/types.ts';

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function tokens(s: string): Set<string> {
  return new Set(normalize(s).split(' ').filter((t) => t.length > 0));
}

/** Anteil der Scorecard-Wörter, die im Opportunity-Namen vorkommen. */
export function similarity(scorecardName: string, optyName: string): number {
  const a = tokens(scorecardName);
  if (a.size === 0) return 0;
  const b = tokens(optyName);
  let hit = 0;
  for (const t of a) if (b.has(t)) hit++;
  return hit / a.size;
}

export const SIMILARITY_MIN = 0.5;

interface Opp {
  opty_id: string;
  opty_name: string;
  account_name: string;
}

export interface MatchInput {
  rawName: string;
  accountName: string;
  optyIdHint: string | null;
}

export interface MatchResult {
  optyId: string | null;
  status: MatchStatus;
  candidates: Candidate[];
}

const label = (o: Opp): Candidate => ({ optyId: o.opty_id, label: `${o.account_name} — ${o.opty_name}` });

/**
 * Reihenfolge: Opty ID aus der Scorecard → manuelle Regel → Name exakt (normalisiert) →
 * Namensähnlichkeit innerhalb desselben Accounts.
 */
export function matchOne(input: MatchInput, opps: Opp[], rules: Map<string, string>): MatchResult {
  const byId = new Map(opps.map((o) => [o.opty_id, o]));

  if (input.optyIdHint && byId.has(input.optyIdHint.trim())) {
    return { optyId: input.optyIdHint.trim(), status: 'matched', candidates: [] };
  }

  const ruled = rules.get(ruleKey(input.rawName, input.accountName));
  if (ruled && byId.has(ruled)) return { optyId: ruled, status: 'matched', candidates: [] };

  const n = normalize(input.rawName);
  const exact = opps.filter((o) => normalize(o.opty_name) === n);
  if (exact.length === 1) return { optyId: exact[0].opty_id, status: 'matched', candidates: [] };
  if (exact.length > 1) return { optyId: null, status: 'ambiguous', candidates: exact.map(label) };

  const acc = normalize(input.accountName);
  const sameAccount = opps.filter((o) => normalize(o.account_name) === acc);
  const similar = sameAccount
    .map((o) => ({ o, s: similarity(input.rawName, o.opty_name) }))
    .filter((x) => x.s >= SIMILARITY_MIN)
    .sort((x, y) => y.s - x.s);

  if (similar.length === 1) return { optyId: similar[0].o.opty_id, status: 'matched', candidates: [] };
  if (similar.length > 1) return { optyId: null, status: 'ambiguous', candidates: similar.map((x) => label(x.o)) };
  // Kein ähnlicher Name: Opportunities desselben Accounts als Vorschlag anbieten.
  return { optyId: null, status: 'no_candidate', candidates: sameAccount.map(label) };
}

export function ruleKey(rawName: string, accountName: string): string {
  return JSON.stringify([rawName, accountName]);
}

/** Gleicht alle Scorecards neu ab. Läuft nach jedem Import und jeder manuellen Zuordnung. */
export function rematchAll(db: DB): void {
  const opps = db.prepare('SELECT opty_id, opty_name, account_name FROM opportunities WHERE active = 1').all() as Opp[];
  const rules = new Map(
    (db.prepare('SELECT raw_name, account_name, opty_id FROM match_rules').all() as { raw_name: string; account_name: string; opty_id: string }[]).map(
      (r) => [ruleKey(r.raw_name, r.account_name), r.opty_id],
    ),
  );
  const rows = db.prepare('SELECT id, raw_name, account_name, opty_id_hint FROM scorecards').all() as {
    id: number;
    raw_name: string;
    account_name: string;
    opty_id_hint: string | null;
  }[];
  const upd = db.prepare('UPDATE scorecards SET opty_id = ?, match_status = ?, candidates = ? WHERE id = ?');
  db.transaction(() => {
    for (const r of rows) {
      const m = matchOne({ rawName: r.raw_name, accountName: r.account_name, optyIdHint: r.opty_id_hint }, opps, rules);
      upd.run(m.optyId, m.status, JSON.stringify(m.candidates), r.id);
    }
  })();
}

export function assignManually(db: DB, rawName: string, accountName: string, optyId: string): boolean {
  const exists = db.prepare('SELECT 1 FROM opportunities WHERE opty_id = ? AND active = 1').get(optyId);
  if (!exists) return false;
  db.prepare(
    `INSERT INTO match_rules (raw_name, account_name, opty_id) VALUES (?, ?, ?)
     ON CONFLICT(raw_name, account_name) DO UPDATE SET opty_id = excluded.opty_id`,
  ).run(rawName, accountName, optyId);
  rematchAll(db);
  return true;
}
