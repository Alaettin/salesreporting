import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { COMPONENTS, MAX_GRADE, type MeddpiccStatus } from '@domain/meddpicc.ts';
import { changeSummary, kpis, STATUS_COLORS } from '@domain/pipeline.ts';
import type { OpportunityView } from '@domain/types.ts';
import { setStrategic } from '../api.ts';
import { date, kEur, money } from '../format.ts';

export function StatusBadge({ status }: { status: MeddpiccStatus }) {
  return (
    <span className="badge" style={{ background: STATUS_COLORS[status] }}>
      {status}
    </span>
  );
}

export function Metric({ label, value, sub, help, text }: { label: string; value: ReactNode; sub?: ReactNode; help?: string; text?: boolean }) {
  return (
    <div>
      <div className="metric-label">
        {label}
        {help && (
          <span className="help" title={help} aria-label={help}>
            ?
          </span>
        )}
      </div>
      <div className={`metric-value ${text ? 'metric-text' : ''}`} title={typeof value === 'string' ? value : undefined}>
        {value}
      </div>
      {sub && <div className="metric-sub">{sub}</div>}
    </div>
  );
}

export function KpiBar({ opps }: { opps: OpportunityView[] }) {
  const k = kpis(opps);
  return (
    <div className="kpis">
      <Metric label="Opportunities" value={k.total} />
      <Metric label="Mit Scorecard" value={`${k.withScorecard}/${k.matched}`} />
      <Metric label="Ø MEDDPICC Grade" value={`${k.avgGrade.toLocaleString('de-DE', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} / ${MAX_GRADE}`} />
      <Metric label="Pipeline (Revenue)" value={kEur(k.totalRevenue)} />
      <Metric label="Weighted Revenue" value={kEur(k.weightedRevenue)} />
      <Metric label="Forecast-Risiken" value={k.forecastRisks} help="Hohe CRM-Probability (≥ 50 %), aber niedrige MEDDPICC-Qualifizierung (< 40 %)" />
    </div>
  );
}

export const scoreColor = (p: number) => (p >= 0.66 ? '#00A587' : p >= 0.33 ? '#F77039' : '#D64545');

export function MiniBars({ scores }: { scores: OpportunityView['scores'] }) {
  if (!scores) return null;
  return (
    <div className="minibars" aria-label="MEDDPICC je Komponente">
      {COMPONENTS.map(([name, max]) => {
        const p = scores[name] / max;
        return (
          <div key={name} title={`${name}: ${scores[name]}/${max}`}>
            <div className="barwrap">
              <div className="bar" style={{ width: `${p * 100}%`, background: scoreColor(p) }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function StarButton({ opp, small }: { opp: OpportunityView; small?: boolean }) {
  const [busy, setBusy] = useState(false);
  if (!opp.optyId) return null;
  const on = opp.strategicallyImportant;
  return (
    <button
      className={`btn ${small ? 'btn-small' : ''}`}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await setStrategic(opp.optyId!, !on);
        } finally {
          setBusy(false);
        }
      }}
    >
      {on ? '⭐ Als strategisch wichtig entfernen' : '☆ Als strategisch wichtig markieren'}
    </button>
  );
}

export function OppBadges({ o }: { o: OpportunityView }) {
  return (
    <div className="badges">
      <StatusBadge status={o.meddpiccStatus} />
      {o.strategicallyImportant && <span className="badge-outline">⭐ Strategisch wichtig</span>}
      {o.isFocusQuarter && <span className="badge-outline">🗓️ Dieses Quartal</span>}
      {o.isForecastRisk && <span className="badge-outline badge-risk">⚠️ Forecast-Risiko</span>}
    </div>
  );
}

export function FocusCard({ o }: { o: OpportunityView }) {
  return (
    <div className="axon-card">
      <div className="card-header">
        <div>
          <div className="account">{o.accountName}</div>
          <div className="oppname">{o.optyName}</div>
        </div>
        <OppBadges o={o} />
      </div>
      <div className="card-facts">
        <Fact label="Close Date" value={date(o.closeDate)} />
        <Fact label="Responsible" value={o.responsible ?? '–'} />
        <Fact label="Revenue" value={money(o.revenue)} />
        <Fact label="CRM Probability" value={o.probability === null ? '–' : `${o.probability} %`} />
        <Fact label="MEDDPICC Grade" value={o.grade === null ? '–' : `${o.grade}/${MAX_GRADE}`} />
        <Fact label="Größter Gap" value={o.biggestGap ?? '–'} />
        <Fact label="Letzte Veränderung" value={date(o.lastChangedAt)} />
      </div>
      <MiniBars scores={o.scores} />
      <div className="card-actions">
        <Link className="btn btn-small btn-primary" to={`/opportunity/${encodeURIComponent(o.optyId!)}`}>
          Details ansehen
        </Link>
        <StarButton opp={o} small />
      </div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <div className="caption">{label}</div>
      {value}
    </div>
  );
}

export interface Column<T> {
  key: string;
  label: string;
  value: (row: T) => string | number | null;
  render?: (row: T) => ReactNode;
  num?: boolean;
  wrap?: boolean;
}

/** Sortierbare Tabelle; Zeilen mit Opty ID führen zur Detailseite. */
export function DataTable<T extends { key: string; optyId?: string | null }>({ rows, columns, link = true }: { rows: T[]; columns: Column<T>[]; link?: boolean }) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const navigate = useNavigate();
  const sorted = sort
    ? [...rows].sort((a, b) => {
        const col = columns.find((c) => c.key === sort.key)!;
        const va = col.value(a);
        const vb = col.value(b);
        if (va === vb) return 0;
        if (va === null) return 1;
        if (vb === null) return -1;
        return (va < vb ? -1 : 1) * sort.dir;
      })
    : rows;
  return (
    <div className="table-wrap">
      <table className="data">
        <thead>
          <tr>
            {columns.map((c) => (
              <th
                key={c.key}
                className={`sortable ${c.num ? 'num' : ''}`}
                onClick={() => setSort((s) => (s?.key === c.key ? { key: c.key, dir: s.dir === 1 ? -1 : 1 } : { key: c.key, dir: 1 }))}
                aria-sort={sort?.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}
              >
                {c.label}
                {sort?.key === c.key ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => {
            const to = link && r.optyId ? `/opportunity/${encodeURIComponent(r.optyId)}` : null;
            return (
              <tr
                key={r.key}
                className={to ? 'clickable' : undefined}
                tabIndex={to ? 0 : undefined}
                onClick={to ? () => navigate(to) : undefined}
                onKeyDown={to ? (e) => e.key === 'Enter' && navigate(to) : undefined}
              >
                {columns.map((c) => (
                  <td key={c.key} className={c.num ? 'num' : c.wrap ? 'wrap' : undefined}>
                    {c.render ? c.render(r) : (c.value(r) ?? '–')}
                  </td>
                ))}
              </tr>
            );
          })}
          {sorted.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="muted">
                Keine Einträge.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export const OPP_COLUMNS: Column<OpportunityView>[] = [
  { key: 'account', label: 'Account', value: (o) => o.accountName, wrap: true },
  { key: 'opp', label: 'Opportunity', value: (o) => o.optyName, wrap: true },
  { key: 'id', label: 'Opty ID', value: (o) => o.optyId },
  { key: 'resp', label: 'Responsible', value: (o) => o.responsible },
  { key: 'close', label: 'Close Date', value: (o) => o.closeDate, render: (o) => date(o.closeDate) },
  { key: 'rev', label: 'Revenue', value: (o) => o.revenue, render: (o) => money(o.revenue), num: true },
  { key: 'prob', label: 'CRM Prob.', value: (o) => o.probability, render: (o) => (o.probability === null ? '–' : `${o.probability} %`), num: true },
  { key: 'grade', label: 'MEDDPICC Grade', value: (o) => o.grade, num: true },
  { key: 'status', label: 'Status', value: (o) => o.meddpiccStatus, render: (o) => <StatusBadge status={o.meddpiccStatus} /> },
  { key: 'gap', label: 'Größter Gap', value: (o) => o.biggestGap },
];

export function DataQuality({ all }: { all: OpportunityView[] }) {
  const matched = all.filter((o) => o.optyId);
  const withSc = matched.filter((o) => o.hasScorecard);
  const unmatched = all.filter((o) => !o.optyId);
  return (
    <div className="cols cols-2" style={{ gap: 14 }}>
      <Metric label="Mit Scorecard" value={`${withSc.length} / ${matched.length}`} />
      <Metric label="Ohne Scorecard" value={matched.length - withSc.length} />
      <Metric label="Kein Match gefunden" value={unmatched.filter((o) => o.matchStatus === 'no_candidate').length} />
      <Metric label="Mehrdeutig" value={unmatched.filter((o) => o.matchStatus === 'ambiguous').length} />
    </div>
  );
}

export function ChangeSummary({ opps }: { opps: OpportunityView[] }) {
  const entries = changeSummary(opps).slice(0, 6);
  if (!entries.length) return <p className="caption">Keine wesentlichen Veränderungen.</p>;
  return (
    <ul style={{ paddingLeft: 18, margin: '4px 0', fontSize: '0.86rem', lineHeight: 1.5 }}>
      {entries.map((e) => (
        <li key={e.key}>
          <Link to={`/opportunity/${encodeURIComponent(e.optyId)}`} style={{ fontWeight: 700, color: 'inherit' }}>
            {e.account}
          </Link>{' '}
          – {e.text}
        </li>
      ))}
    </ul>
  );
}

export function EmptyState() {
  return (
    <div className="empty">
      <h2>Noch keine Daten</h2>
      <p>
        CRM-Export und Scorecards unter <Link to="/import">Import</Link> hochladen oder dort die Demo-Daten laden.
      </p>
    </div>
  );
}
