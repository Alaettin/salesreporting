import { Navigate, useNavigate, useParams } from 'react-router';
import { COMPONENTS, MAX_GRADE } from '@domain/meddpicc.ts';
import { useOpportunity, usePipeline } from '../api.ts';
import { EmptyState, Metric, OppBadges, StarButton, scoreColor } from '../components/ui.tsx';
import { HistoryLine } from '../components/charts.tsx';
import { date, money } from '../format.ts';

export function Detail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const pipeline = usePipeline();
  const detail = useOpportunity(id);

  const options = (pipeline.data?.opportunities ?? []).filter((o) => o.optyId).sort((a, b) => a.accountName.localeCompare(b.accountName));
  if (pipeline.isLoading) return null;
  if (!options.length) return <EmptyState />;
  if (!id) return <Navigate to={`/opportunity/${encodeURIComponent(options[0].optyId!)}`} replace />;

  const o = detail.data;
  return (
    <>
      <h1>Opportunity Detail</h1>
      <div className="field" style={{ maxWidth: 640, marginTop: 12 }}>
        <label htmlFor="opp-select">Opportunity auswählen</label>
        <select id="opp-select" value={id} onChange={(e) => navigate(`/opportunity/${encodeURIComponent(e.target.value)}`)}>
          {options.map((x) => (
            <option key={x.optyId} value={x.optyId!}>
              {x.accountName} — {x.optyName}
            </option>
          ))}
        </select>
      </div>

      {detail.error && <div className="alert alert-error">{detail.error.message}</div>}
      {o && (
        <>
          <h4 style={{ marginTop: 16 }}>Opportunity Header</h4>
          <div className="cols cols-4" style={{ gap: 18 }}>
            <Metric label="Account" value={o.accountName} sub={`Opty ID: ${o.optyId}`} text />
            <Metric label="Responsible" value={o.responsible ?? '–'} sub={`Close Date: ${date(o.closeDate)}`} text />
            <Metric label="Revenue" value={money(o.revenue)} sub={`Expected: ${money(o.expectedRevenue)}`} />
            <Metric label="CRM Probability" value={o.probability === null ? '–' : `${o.probability} %`} sub={o.salesStage ? `Sales Stage: ${o.salesStage}${o.closeSubtype ? ` (${o.closeSubtype})` : ''}` : undefined} />
          </div>
          <div className="row" style={{ marginTop: 12, alignItems: 'center', justifyContent: 'space-between' }}>
            <StarButton opp={o} />
            <OppBadges o={o} />
          </div>
          <hr />

          <h4>MEDDPICC Breakdown</h4>
          {!o.scores ? (
            <div className="alert alert-info">Für diese Opportunity liegt noch keine Scorecard vor.</div>
          ) : (
            <>
              <p>
                <b>
                  Gesamt-Grade: {o.grade} / {MAX_GRADE}
                </b>{' '}
                ({Math.round((o.grade! / MAX_GRADE) * 100)} %), Stand {date(o.lastScorecardDate)}
              </p>
              <div className="cols cols-4" style={{ gap: '14px 24px' }}>
                {COMPONENTS.map(([name, max]) => {
                  const v = o.scores![name];
                  return (
                    <div key={name}>
                      <b style={{ fontSize: '0.88rem' }}>{name}</b>
                      <div className="progress" role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={max} aria-label={name}>
                        <div style={{ width: `${(v / max) * 100}%`, background: scoreColor(v / max) }} />
                      </div>
                      <span className="caption">
                        {v} / {max}
                      </span>
                    </div>
                  );
                })}
              </div>

              <h6>Kriterien</h6>
              <p className="caption">
                Größter Gap aktuell: <b>{o.biggestGap}</b>
              </p>
              {o.criteria.length ? (
                <div className="table-wrap">
                  <table className="data">
                    <thead>
                      <tr>
                        <th>Komponente</th>
                        <th>Kriterium</th>
                        <th>Bewertung</th>
                        <th>Kommentar</th>
                        <th>Next Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {o.criteria.map((c, i) => (
                        <tr key={i}>
                          <td>{c.component ?? '–'}</td>
                          <td>{c.criterion}</td>
                          <td>{c.rating ?? '–'}</td>
                          <td style={{ whiteSpace: 'normal' }}>{c.comment ?? '–'}</td>
                          <td style={{ whiteSpace: 'normal' }}>{c.nextAction ?? '–'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="caption">Zu diesem Scorecard-Stand wurden keine Einzelkriterien importiert (Blatt „Kriterien“ der Vorlage).</p>
              )}
            </>
          )}
          <hr />

          <h4>Scorecard History</h4>
          {o.history.length < 2 ? (
            <p className="caption">
              {o.history.length === 1 ? 'Für diese Opportunity liegt nur ein Scorecard-Stand vor, keine Zeitreihe darstellbar.' : 'Keine Scorecard vorhanden.'}
            </p>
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

function ChangeList({ prev, curr }: { prev: { grade: number; date: string; scores: Record<string, number> }; curr: { grade: number; date: string; scores: Record<string, number> } }) {
  const d = curr.grade - prev.grade;
  const changed = COMPONENTS.map(([n]) => [n, prev.scores[n], curr.scores[n]] as const).filter(([, a, b]) => a !== b);
  const sign = (x: number) => (x > 0 ? `+${x}` : String(x));
  return (
    <>
      <p>
        <b>
          MEDDPICC Grade: {prev.grade} → {curr.grade} ({sign(d)})
        </b>{' '}
        <span className="caption">
          {date(prev.date)} → {date(curr.date)}
        </span>
      </p>
      {changed.length ? (
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: '0.88rem' }}>
          {changed.map(([n, a, b]) => (
            <li key={n}>
              {n}: {a} → {b} ({sign(b - a)})
            </li>
          ))}
        </ul>
      ) : (
        <p className="caption">Keine Veränderung der Einzelkomponenten in der letzten Version.</p>
      )}
    </>
  );
}
