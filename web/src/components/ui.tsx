import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { COMPONENTS, MAX_GRADE, type MeddpiccStatus } from '@domain/meddpicc.ts';
import { changeSummary, kpis, STATUS_COLORS } from '@domain/pipeline.ts';
import type { OpportunityView } from '@domain/types.ts';
import { setStrategic } from '../api.ts';
import { date, money } from '../format.ts';

// ======================================================================
// Streamlit-Bausteine (Maße aus dem laufenden Dummy, Streamlit 1.68)
// ======================================================================

export function Columns({ spec, children, style }: { spec: number[]; children: ReactNode; style?: CSSProperties }) {
  return (
    <div className="st-columns" style={{ gridTemplateColumns: spec.map((n) => `minmax(0, ${n}fr)`).join(' '), ...style }}>
      {children}
    </div>
  );
}

/** Eine Spalte von st.columns: Elemente untereinander mit dem Streamlit-Abstand. */
export const Col = ({ children }: { children?: ReactNode }) => <div className="st-block">{children}</div>;

export const Caption = ({ children }: { children: ReactNode }) => <p className="st-caption">{children}</p>;
export const Divider = () => <hr className="st-divider" />;

export function Alert({ kind = 'info', children }: { kind?: 'info' | 'success' | 'warning' | 'error'; children: ReactNode }) {
  return (
    <div className={`st-alert st-${kind}`} role={kind === 'error' ? 'alert' : undefined}>
      {children}
    </div>
  );
}

export function Button({ children, onClick, disabled, primary, type = 'button' }: { children: ReactNode; onClick?: () => void; disabled?: boolean; primary?: boolean; type?: 'button' | 'submit' }) {
  return (
    <button type={type} className={`st-button ${primary ? 'st-primary' : ''}`} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

const Chevron = () => (
  <svg className="st-chevron" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <path d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z" fill="currentColor" />
  </svg>
);

export function Select<T extends string>({ label, value, options, onChange, format, disabled }: { label: string; value: T; options: readonly T[]; onChange: (v: T) => void; format?: (v: T) => string; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="st-widget">
      <label className="st-label" htmlFor={id}>
        {label}
      </label>
      <div className="st-select">
        <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as T)}>
          {options.map((o) => (
            <option key={o} value={o}>
              {format ? format(o) : o}
            </option>
          ))}
        </select>
        <Chevron />
      </div>
    </div>
  );
}

export function NumberInput({ label, value, min, max, onChange, disabled }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void; disabled?: boolean }) {
  const id = useId();
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  return (
    <div className="st-widget">
      <label className="st-label" htmlFor={id}>
        {label}
      </label>
      <div className={`st-number ${disabled ? 'disabled' : ''}`}>
        <input id={id} type="number" min={min} max={max} value={value} disabled={disabled} onChange={(e) => onChange(clamp(Number(e.target.value) || min))} />
        <button type="button" aria-label="Verringern" disabled={disabled || value <= min} onClick={() => onChange(clamp(value - 1))}>
          −
        </button>
        <button type="button" aria-label="Erhöhen" disabled={disabled || value >= max} onClick={() => onChange(clamp(value + 1))}>
          +
        </button>
      </div>
    </div>
  );
}

export function Slider({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  const id = useId();
  const p = ((value - min) / (max - min)) * 100;
  return (
    <div className="st-widget">
      <label className="st-label" htmlFor={id}>
        {label}
      </label>
      <div className="st-slider" style={{ '--p': `${p}%` } as CSSProperties}>
        <span className="st-slider-value" style={{ left: `calc(6px + (100% - 12px) * ${p / 100})` }}>
          {value}
        </span>
        <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      </div>
    </div>
  );
}

export function MultiSelect({ label, options, value, onChange }: { label: string; options: readonly string[]; value: string[]; onChange: (v: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const rest = options.filter((o) => !value.includes(o));
  return (
    <div className="st-widget st-ms-wrap" ref={ref}>
      <span className="st-label" id={`${id}-l`}>
        {label}
      </span>
      <div
        className={`st-ms ${open ? 'focus' : ''}`}
        role="combobox"
        aria-labelledby={`${id}-l`}
        aria-expanded={open}
        aria-controls={`${id}-menu`}
        tabIndex={0}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
          }
          if (e.key === 'Escape') setOpen(false);
        }}
      >
        <div className="st-ms-values">
          {value.length ? (
            value.map((v) => (
              <span key={v} className="st-chip">
                <span className="st-chip-text">{v}</span>
                <button
                  type="button"
                  aria-label={`${v} entfernen`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onChange(value.filter((x) => x !== v));
                  }}
                >
                  ×
                </button>
              </span>
            ))
          ) : (
            <span className="st-placeholder">Choose options</span>
          )}
        </div>
        {value.length > 0 && (
          <button
            type="button"
            className="st-ms-clear"
            aria-label="Alle entfernen"
            onClick={(e) => {
              e.stopPropagation();
              onChange([]);
            }}
          >
            ×
          </button>
        )}
        <Chevron />
      </div>
      {open && (
        <ul className="st-menu" role="listbox" id={`${id}-menu`} aria-multiselectable="true">
          {rest.length === 0 && <li className="st-menu-empty">No results</li>}
          {rest.map((o) => (
            <li
              key={o}
              role="option"
              aria-selected="false"
              tabIndex={0}
              onClick={() => onChange([...value, o])}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onChange([...value, o]);
                }
                if (e.key === 'Escape') setOpen(false);
              }}
            >
              {o}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Checkbox({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="st-check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="st-check-box" aria-hidden="true" />
      <span>{label}</span>
    </label>
  );
}

export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="st-toggle">
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="st-toggle-track" aria-hidden="true" />
      <span>{label}</span>
    </label>
  );
}

export function Radio<T extends string>({ label, options, value, onChange, horizontal, hideLabel, format }: { label: string; options: readonly T[]; value: T | null; onChange: (v: T) => void; horizontal?: boolean; hideLabel?: boolean; format?: (v: T) => ReactNode }) {
  const name = useId();
  return (
    <div className="st-widget" role="radiogroup" aria-label={label}>
      {!hideLabel && <span className="st-label">{label}</span>}
      <div className={`st-radio ${horizontal ? 'horizontal' : ''}`}>
        {options.map((o) => (
          <label key={o}>
            <input type="radio" name={name} checked={value === o} onChange={() => onChange(o)} />
            <span className="st-radio-dot" aria-hidden="true" />
            <span>{format ? format(o) : o}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

export function Expander({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="st-expander">
      <summary>
        <Chevron />
        <span>{label}</span>
      </summary>
      <div className="st-expander-body st-block">{children}</div>
    </details>
  );
}

export function Progress({ value, text, label }: { value: number; text: string; label: string }) {
  return (
    <div className="st-progress">
      <p>{text}</p>
      <div className="st-progress-track" role="progressbar" aria-label={label} aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}>
        <div style={{ width: `${value * 100}%` }} />
      </div>
    </div>
  );
}

/** st.metric mit dem AXON-Stil aus theme.py (Raleway, Blau, Großbuchstaben). */
export function Metric({ label, value, help }: { label: string; value: ReactNode; help?: string }) {
  return (
    <div className="st-metric">
      <div className="st-metric-label">
        <span>{label}</span>
        {help && (
          <span className="st-help" title={help} aria-label={help}>
            ?
          </span>
        )}
      </div>
      <div className="st-metric-value" title={typeof value === 'string' || typeof value === 'number' ? String(value) : undefined}>
        {value}
      </div>
    </div>
  );
}

// ======================================================================
// Fachliche Bausteine (components.py)
// ======================================================================

export function StatusBadge({ status }: { status: MeddpiccStatus }) {
  return (
    <span className="axon-badge" style={{ background: STATUS_COLORS[status] }}>
      {status}
    </span>
  );
}

export function KpiBar({ opps }: { opps: OpportunityView[] }) {
  const k = kpis(opps);
  return (
    <Columns spec={[1, 1, 1, 1, 1, 1]}>
      <Metric label="Opportunities" value={k.total} />
      <Metric label="Mit Scorecard" value={`${k.withScorecard}/${k.matched}`} />
      <Metric label="Ø MEDDPICC Grade" value={`${k.avgGrade.toFixed(1)} / ${MAX_GRADE}`} />
      <Metric label="Pipeline (Revenue)" value={`${Math.round(k.totalRevenue / 1000)} T€`} />
      <Metric label="Weighted Revenue" value={`${Math.round(k.weightedRevenue / 1000)} T€`} />
      <Metric label="Forecast-Risiken" value={k.forecastRisks} help="Hohe CRM-Probability (≥50%), aber niedrige MEDDPICC-Qualifizierung (<40%)" />
    </Columns>
  );
}

export const scoreColor = (p: number) => (p >= 0.66 ? '#00A587' : p >= 0.33 ? '#F77039' : '#D64545');

function MiniBars({ scores }: { scores: OpportunityView['scores'] }) {
  if (!scores) return null;
  return (
    <div className="axon-minibars" aria-label="MEDDPICC je Komponente">
      {COMPONENTS.map(([name, max]) => {
        const p = scores[name] / max;
        return (
          <div key={name} title={`${name}: ${scores[name]}/${max}`}>
            <div className="axon-barwrap">
              <div className="axon-bar" style={{ width: `${Math.round(p * 100)}%`, background: scoreColor(p) }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function StarButton({ opp, labels }: { opp: OpportunityView; labels: [on: string, off: string] }) {
  const [busy, setBusy] = useState(false);
  if (!opp.optyId) return null;
  const on = opp.strategicallyImportant;
  return (
    <Button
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
      {on ? labels[0] : labels[1]}
    </Button>
  );
}

export function OppBadges({ o }: { o: OpportunityView }) {
  return (
    <div style={{ textAlign: 'right' }}>
      <StatusBadge status={o.meddpiccStatus} />
      {o.strategicallyImportant && <> <span className="axon-badge-outline">⭐ Strategisch wichtig</span></>}
      {o.isFocusQuarter && <> <span className="axon-badge-outline">🗓️ Dieses Quartal</span></>}
      {o.isForecastRisk && (
        <>
          {' '}
          <span className="axon-badge-outline" style={{ borderColor: '#F77039', color: '#A64E20', background: 'rgba(247,112,57,0.12)' }}>
            ⚠️ Forecast-Risiko
          </span>
        </>
      )}
    </div>
  );
}

export function FocusCard({ o }: { o: OpportunityView }) {
  const navigate = useNavigate();
  return (
    <div className="st-block">
      <div className="axon-card">
        <div className="axon-card-header">
          <div>
            <div className="axon-account">{o.accountName}</div>
            <div className="axon-oppname">{o.optyName}</div>
          </div>
          <OppBadges o={o} />
        </div>
        <div className="axon-facts">
          <Fact label="Close Date" value={date(o.closeDate)} />
          <Fact label="Responsible" value={o.responsible ?? '–'} />
          <Fact label="Revenue" value={money(o.revenue)} />
          <Fact label="CRM Probability" value={o.probability === null ? '–' : `${o.probability}%`} />
          <Fact label="MEDDPICC Grade" value={o.grade === null ? '–' : `${o.grade}/${MAX_GRADE}`} />
          <Fact label="Größter Gap" value={o.biggestGap ?? '–'} />
          <Fact label="Letzte Veränderung" value={date(o.lastChangedAt)} />
        </div>
        <MiniBars scores={o.scores} />
      </div>
      <div className="st-button-row">
        <Button onClick={() => navigate(`/opportunity/${encodeURIComponent(o.optyId!)}`)}>Details ansehen</Button>
        <StarButton opp={o} labels={['⭐ Entfernen', '☆ Als wichtig markieren']} />
      </div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <span className="axon-caption">{label}</span>
      <br />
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
}

/** Tabelle in st.dataframe-Optik: Spaltenkopf sortiert, Zeilen mit Opty ID öffnen die Detailseite. */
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
    <div className="st-dataframe">
      <table>
        <thead>
          <tr>
            {columns.map((c) => (
              <th
                key={c.key}
                className={c.num ? 'num' : undefined}
                onClick={() => setSort((s) => (s?.key === c.key ? { key: c.key, dir: s.dir === 1 ? -1 : 1 } : { key: c.key, dir: 1 }))}
                aria-sort={sort?.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}
              >
                {c.label}
                {sort?.key === c.key ? (sort.dir === 1 ? ' ↑' : ' ↓') : ''}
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
                  <td key={c.key} className={c.num ? 'num' : undefined}>
                    {c.render ? c.render(r) : (c.value(r) ?? '')}
                  </td>
                ))}
              </tr>
            );
          })}
          {sorted.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="empty">
                empty
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

/** Einfache Tabelle in derselben Optik, ohne Sortierung (Kriterien, Importverlauf, Fehlerliste). */
export function PlainTable({ head, rows, num = [] }: { head: string[]; rows: ReactNode[][]; num?: number[] }) {
  return (
    <div className="st-dataframe">
      <table>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={h} className={num.includes(i) ? 'num' : undefined}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} className={num.includes(j) ? 'num' : undefined}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Spalten wie compact_table im Dummy; Status als Klartext wie in st.dataframe.
export const OPP_COLUMNS: Column<OpportunityView>[] = [
  { key: 'account', label: 'Account', value: (o) => o.accountName },
  { key: 'opp', label: 'Opportunity', value: (o) => o.optyName },
  { key: 'id', label: 'Opty ID', value: (o) => o.optyId },
  { key: 'resp', label: 'Responsible', value: (o) => o.responsible },
  { key: 'close', label: 'Close Date', value: (o) => o.closeDate, render: (o) => date(o.closeDate) },
  { key: 'rev', label: 'Revenue', value: (o) => o.revenue, render: (o) => money(o.revenue), num: true },
  { key: 'prob', label: 'CRM Prob.', value: (o) => o.probability, render: (o) => (o.probability === null ? '' : `${o.probability}%`), num: true },
  { key: 'grade', label: 'MEDDPICC Grade', value: (o) => o.grade, num: true },
  { key: 'status', label: 'Status', value: (o) => o.meddpiccStatus },
  { key: 'sc', label: 'Scorecard', value: (o) => (o.hasScorecard ? '✓' : '–') },
  { key: 'gap', label: 'Größter Gap', value: (o) => o.biggestGap ?? '–' },
];

export function DataQuality({ all }: { all: OpportunityView[] }) {
  const matched = all.filter((o) => o.optyId);
  const withSc = matched.filter((o) => o.hasScorecard);
  const unmatched = all.filter((o) => !o.optyId);
  return (
    <Columns spec={[1, 1, 1, 1]}>
      <Metric label="Opportunities mit Scorecard" value={`${withSc.length} / ${matched.length}`} />
      <Metric label="Ohne Scorecard" value={matched.length - withSc.length} />
      <Metric label="Kein Match gefunden" value={unmatched.filter((o) => o.matchStatus === 'no_candidate').length} />
      <Metric label="Mehrdeutig" value={unmatched.filter((o) => o.matchStatus === 'ambiguous').length} />
    </Columns>
  );
}

export function ChangeSummary({ opps }: { opps: OpportunityView[] }) {
  const entries = changeSummary(opps).slice(0, 6);
  if (!entries.length) return <Caption>Keine wesentlichen Veränderungen.</Caption>;
  return (
    <ul className="st-list">
      {entries.map((e) => (
        <li key={e.key}>
          <Link to={`/opportunity/${encodeURIComponent(e.optyId)}`} className="st-strong-link">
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
    <>
      <h1>Noch keine Daten</h1>
      <Alert>
        CRM-Export und Scorecards unter <Link to="/import">Import</Link> hochladen oder dort die Demo-Daten laden.
      </Alert>
    </>
  );
}
