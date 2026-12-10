import { useState } from 'react';
import { MAX_GRADE } from '@domain/meddpicc.ts';
import type { OpportunityView } from '@domain/types.ts';
import { api, queryClient, usePipeline } from '../api.ts';
import { DataQuality, DataTable, EmptyState, OPP_COLUMNS } from '../components/ui.tsx';
import { date } from '../format.ts';

export function Scorecards() {
  const { data, isLoading } = usePipeline();
  if (isLoading || !data) return null;
  const all = data.opportunities;
  if (!all.length) return <EmptyState />;
  const noScorecard = all.filter((o) => o.optyId && !o.hasScorecard);
  const unmatched = all.filter((o) => !o.optyId);
  const options = all.filter((o) => o.optyId).sort((a, b) => a.accountName.localeCompare(b.accountName));

  return (
    <>
      <h1>Scorecards &amp; Matching</h1>
      <p className="caption">Abdeckung der Pipeline mit MEDDPICC-Scorecards und offene Matching-Probleme.</p>
      <DataQuality all={all} />
      <hr />

      <h4>Opportunities ohne Scorecard ({noScorecard.length})</h4>
      {noScorecard.length ? <DataTable rows={noScorecard} columns={OPP_COLUMNS} /> : <p className="caption">Alle Opportunities besitzen eine Scorecard.</p>}
      <hr />

      <h4>Matching-Probleme ({unmatched.length})</h4>
      <p className="caption">
        Scorecards, die keiner Opportunity eindeutig zugeordnet werden konnten. Eine bestätigte Zuordnung gilt auch für künftige Importe derselben Scorecard.
      </p>
      {!unmatched.length && <p className="caption">Keine offenen Matching-Probleme.</p>}
      {unmatched.map((o) => (
        <MatchCase key={o.key} o={o} options={options} />
      ))}
    </>
  );
}

function MatchCase({ o, options }: { o: OpportunityView; options: OpportunityView[] }) {
  const suggested = new Set(o.candidates.map((c) => c.optyId));
  const [choice, setChoice] = useState(o.candidates[0]?.optyId ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = o.matchStatus === 'ambiguous' ? 'mehrdeutig: mehrere Kandidaten möglich' : 'kein eindeutiges Match gefunden';

  async function assign() {
    setBusy(true);
    setError(null);
    try {
      await api('/api/matching/assign', { method: 'POST', json: { rawName: o.rawName, accountName: o.accountName, optyId: choice } });
      await queryClient.invalidateQueries();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <div className="axon-card">
      <div className="card-header">
        <div>
          <div className="account">{o.rawName}</div>
          <div className="oppname">
            {o.accountName} · {status} · MEDDPICC Grade {o.grade}/{MAX_GRADE} · Stand {date(o.lastScorecardDate)}
          </div>
        </div>
      </div>
      <div className="row" style={{ alignItems: 'flex-end', marginTop: 10 }}>
        <div className="field" style={{ flex: 1, marginBottom: 0 }}>
          <label htmlFor={`m-${o.key}`}>Passende Opportunity wählen</label>
          <select id={`m-${o.key}`} value={choice} onChange={(e) => setChoice(e.target.value)}>
            <option value="" disabled>
              Bitte wählen …
            </option>
            {o.candidates.length > 0 && (
              <optgroup label="Vorschläge">
                {o.candidates.map((c) => (
                  <option key={c.optyId} value={c.optyId}>
                    {c.label}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="Alle Opportunities">
              {options
                .filter((x) => !suggested.has(x.optyId!))
                .map((x) => (
                  <option key={x.optyId} value={x.optyId!}>
                    {x.accountName} — {x.optyName}
                  </option>
                ))}
            </optgroup>
          </select>
        </div>
        <button className="btn btn-primary" disabled={!choice || busy} onClick={assign}>
          Zuordnung bestätigen
        </button>
      </div>
      {error && <div className="alert alert-error">{error}</div>}
    </div>
  );
}
