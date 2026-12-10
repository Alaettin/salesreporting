import { useState } from 'react';
import { MAX_GRADE } from '@domain/meddpicc.ts';
import type { OpportunityView } from '@domain/types.ts';
import { api, queryClient, usePipeline } from '../api.ts';
import { Alert, Button, Caption, DataQuality, DataTable, Divider, EmptyState, Expander, OPP_COLUMNS, Select } from '../components/ui.tsx';

export function Scorecards() {
  const { data, isLoading } = usePipeline();
  if (isLoading || !data) return null;
  const all = data.opportunities;
  if (!all.length) return <EmptyState />;
  const noScorecard = all.filter((o) => o.optyId && !o.hasScorecard);
  const unmatched = all.filter((o) => !o.optyId);
  const options = all.filter((o) => o.optyId);

  return (
    <>
      <h1>Scorecards &amp; Matching</h1>
      <Caption>Coverage der Pipeline mit MEDDPICC-Scorecards und offene Matching-Probleme.</Caption>

      <DataQuality all={all} />
      <Divider />

      <h4>Opportunities ohne Scorecard</h4>
      {noScorecard.length ? (
        <>
          <DataTable rows={noScorecard} columns={OPP_COLUMNS} />
          <Caption>Zeile anklicken öffnet die Detailansicht.</Caption>
        </>
      ) : (
        <Caption>Alle Opportunities besitzen aktuell eine Scorecard.</Caption>
      )}

      <Divider />

      <h4>Matching-Probleme</h4>
      {!unmatched.length && <Caption>Keine offenen Matching-Probleme.</Caption>}
      {unmatched.map((o) => (
        <MatchCase key={o.key} o={o} options={options} />
      ))}
    </>
  );
}

function MatchCase({ o, options }: { o: OpportunityView; options: OpportunityView[] }) {
  // Vorschläge des Matchings zuerst, danach alle übrigen Opportunities.
  const suggested = o.candidates.map((c) => c.optyId);
  const ids = [...suggested, ...options.map((x) => x.optyId!).filter((id) => !suggested.includes(id))];
  const labels = new Map(options.map((x) => [x.optyId!, `${x.accountName} — ${x.optyName}`]));
  const [choice, setChoice] = useState(ids[0] ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = o.matchStatus === 'ambiguous' ? 'mehrdeutig – mehrere Kandidaten möglich' : 'kein eindeutiges Match gefunden';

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
    <div className="st-block" data-testid="match-case">
      <div className="axon-alert axon-alert-info">
        <strong>{o.rawName}</strong> ({o.accountName}) — {status}. MEDDPICC Grade laut Scorecard: {o.grade}/{MAX_GRADE}.
      </div>
      <Expander label="Manuell zuordnen">
        <Select label="Passende Opportunity wählen" value={choice} options={ids} format={(v) => `${suggested.includes(v) ? '★ ' : ''}${labels.get(v) ?? v}`} onChange={setChoice} />
        <div>
          <Button disabled={!choice || busy} onClick={assign}>
            Zuordnung bestätigen
          </Button>
        </div>
        <Caption>★ = Vorschlag aus dem Matching. Die Zuordnung gilt auch für künftige Importe derselben Scorecard.</Caption>
        {error && <Alert kind="error">{error}</Alert>}
      </Expander>
    </div>
  );
}
