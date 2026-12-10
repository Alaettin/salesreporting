import { Navigate, useNavigate, useParams } from 'react-router';
import { COMPONENTS, MAX_GRADE } from '@domain/meddpicc.ts';
import { useOpportunity, usePipeline } from '../api.ts';
import { Alert, Caption, Col, Columns, Divider, EmptyState, Metric, PlainTable, Progress, Select, StarButton, StatusBadge } from '../components/ui.tsx';
import { HistoryLine } from '../components/charts.tsx';
import { date, money } from '../format.ts';

export function Detail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const pipeline = usePipeline();
  const detail = useOpportunity(id);

  const options = (pipeline.data?.opportunities ?? []).filter((o) => o.optyId);
  if (pipeline.isLoading) return null;
  if (!options.length) return <EmptyState />;
  if (!id) return <Navigate to={`/opportunity/${encodeURIComponent(options[0].optyId!)}`} replace />;
  const labels = new Map(options.map((o) => [o.optyId!, `${o.accountName} — ${o.optyName}`]));

  const o = detail.data;
  return (
    <>
      <h1>Opportunity Detail</h1>
      <Select
        label="Opportunity auswählen"
        value={id}
        options={options.map((x) => x.optyId!)}
        format={(v) => labels.get(v) ?? v}
        onChange={(v) => navigate(`/opportunity/${encodeURIComponent(v)}`)}
      />

      {detail.error && <Alert kind="error">{detail.error.message}</Alert>}
      {o && (
        <>
          <h4>Opportunity Header</h4>
          <Columns spec={[1, 1, 1, 1]}>
            <Col>
              <Metric label="Account" value={o.accountName} />
              <Caption>Opty ID: {o.optyId}</Caption>
            </Col>
            <Col>
              <Metric label="Responsible" value={o.responsible ?? '–'} />
              <Caption>Close Date: {date(o.closeDate)}</Caption>
            </Col>
            <Col>
              <Metric label="Revenue" value={money(o.revenue)} />
              <Caption>Expected: {money(o.expectedRevenue)}</Caption>
            </Col>
            <Col>
              <Metric label="CRM Probability" value={o.probability === null ? '–' : `${o.probability}%`} />
              <div>
                <StatusBadge status={o.meddpiccStatus} />
              </div>
            </Col>
          </Columns>
          <div>
            <StarButton opp={o} labels={['⭐ Als strategisch wichtig entfernen', '☆ Als strategisch wichtig markieren']} />
          </div>

          <Divider />

          <h4>MEDDPICC Breakdown</h4>
          {!o.scores ? (
            <Alert>Für diese Opportunity liegt noch keine Scorecard vor.</Alert>
          ) : (
            <>
              <p>
                <strong>
                  Gesamt-Grade: {o.grade} / {MAX_GRADE}
                </strong>{' '}
                ({Math.round((o.grade! / MAX_GRADE) * 100)}%) — <StatusBadge status={o.meddpiccStatus} />
              </p>
              <Columns spec={[1, 1, 1, 1]}>
                {[0, 1, 2, 3].map((c) => (
                  <Col key={c}>
                    {COMPONENTS.filter((_, i) => i % 4 === c).map(([name, max]) => (
                      <div key={name} className="st-block">
                        <p>
                          <strong>{name}</strong>
                        </p>
                        <Progress label={name} value={o.scores![name] / max} text={`${o.scores![name]} / ${max}`} />
                      </div>
                    ))}
                  </Col>
                ))}
              </Columns>

              <h6>Kriterien</h6>
              <Caption>
                Größter Gap aktuell: <strong>{o.biggestGap}</strong>
              </Caption>
              {o.criteria.length ? (
                <PlainTable
                  head={['Komponente', 'Kriterium', 'Bewertung', 'Kommentar', 'Next Action']}
                  rows={o.criteria.map((c) => [c.component ?? '', c.criterion, c.rating ?? '', c.comment ?? '', c.nextAction ?? ''])}
                />
              ) : (
                <Caption>Zu diesem Scorecard-Stand wurden keine Einzelkriterien importiert (Blatt „Kriterien“ der Vorlage).</Caption>
              )}
            </>
          )}

          <Divider />

          <h4>Scorecard History</h4>
          {o.history.length < 2 ? (
            <Caption>
              {o.history.length === 1 ? 'Für diese Opportunity liegt nur ein einziger Scorecard-Stand vor — keine Zeitreihe darstellbar.' : 'Keine Scorecard vorhanden.'}
            </Caption>
          ) : (
            <>
              <HistoryLine history={o.history} />
              <h6>Veränderung gegenüber der Vorversion</h6>
              <ChangeList prev={o.history.at(-2)!} curr={o.history.at(-1)!} />
            </>
          )}
        </>
      )}
    </>
  );
}

type Version = { grade: number; date: string; scores: Record<string, number> };

function ChangeList({ prev, curr }: { prev: Version; curr: Version }) {
  const d = curr.grade - prev.grade;
  const changed = COMPONENTS.map(([n]) => [n, prev.scores[n], curr.scores[n]] as const).filter(([, a, b]) => a !== b);
  const sign = (x: number) => (x > 0 ? `+${x}` : String(x));
  return (
    <>
      <p>
        <strong>
          MEDDPICC Grade: {prev.grade} → {curr.grade} ({sign(d)})
        </strong>
      </p>
      {changed.length ? (
        <ul className="st-list">
          {changed.map(([n, a, b]) => (
            <li key={n}>
              {n}: {a} → {b} ({sign(b - a)})
            </li>
          ))}
        </ul>
      ) : (
        <Caption>Keine Veränderung der Einzelkomponenten in der letzten Version.</Caption>
      )}
    </>
  );
}
