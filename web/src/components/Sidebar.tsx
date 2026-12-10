import { useState } from 'react';
import { NavLink } from 'react-router';
import { DIRECTIONS, UNITS, type Direction, type Unit } from '@domain/dates.ts';
import { STATUSES } from '@domain/meddpicc.ts';
import { api, queryClient, usePipeline } from '../api.ts';
import { date } from '../format.ts';
import { useFilters, usePipelineView } from '../state.tsx';

const NAV = [
  ['/', 'Überblick'],
  ['/management', 'Management-Überblick'],
  ['/opportunity', 'Opportunity-Detail'],
  ['/scorecards', 'Scorecards & Matching'],
  ['/import', 'Import'],
] as const;

export function Sidebar() {
  const f = useFilters();
  const { data } = usePipelineView();
  const pipeline = usePipeline();
  const [saved, setSaved] = useState<'time' | 'threshold' | null>(null);
  const responsibles = [...new Set((pipeline.data?.opportunities ?? []).filter((o) => o.optyId && o.responsible).map((o) => o.responsible!))].sort();

  async function save(kind: 'time' | 'threshold') {
    const body = kind === 'time' ? { direction: f.direction, unit: f.unit, count: f.count } : { threshold: f.threshold };
    const next = await api('/api/settings/filters', { method: 'PUT', json: body });
    queryClient.setQueryData(['filters'], next);
    setSaved(kind);
    setTimeout(() => setSaved(null), 2500);
  }

  async function logout() {
    await api('/api/logout', { method: 'POST' }).catch(() => undefined);
    // Nicht clear(): das entfernt auch die beobachtete me-Abfrage, und die App merkt die Abmeldung nicht.
    queryClient.setQueryData(['me'], null);
    queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
  }

  return (
    <aside className="sidebar">
      <h3>📊 AXON Sales Pipeline</h3>
      <nav className="nav">
        {NAV.map(([to, label]) => (
          <NavLink key={to} to={to} end={to === '/'}>
            {label}
          </NavLink>
        ))}
      </nav>
      {data && (
        <p className="caption">
          Laufendes Quartal: {date(data.quarter[0]).slice(0, 6)} – {date(data.quarter[1])}
        </p>
      )}
      <hr />

      <div className="side-label">Globaler Zeitraum-Filter</div>
      <p className="caption">Wirkt auf die Kritisch-Markierung im Management-Überblick.</p>
      <div className="row" style={{ gap: 8 }}>
        <div className="field" style={{ flex: 1 }}>
          <label htmlFor="f-dir">Richtung</label>
          <select id="f-dir" value={f.direction} onChange={(e) => f.set({ direction: e.target.value as Direction })}>
            {DIRECTIONS.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </div>
        <div className="field" style={{ flex: 1 }}>
          <label htmlFor="f-unit">Einheit</label>
          <select id="f-unit" value={f.unit} onChange={(e) => f.set({ unit: e.target.value as Unit })}>
            {UNITS.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="f-count">Anzahl Perioden</label>
        <input
          id="f-count"
          type="number"
          min={1}
          max={12}
          value={f.count}
          disabled={f.direction === 'diese'}
          onChange={(e) => f.set({ count: Math.min(12, Math.max(1, Number(e.target.value) || 1)) })}
        />
      </div>
      {data && (
        <p className="caption">
          → {date(data.range[0])} – {date(data.range[1])}
        </p>
      )}
      <button className="btn btn-small" onClick={() => save('time')}>
        Als Standard speichern
      </button>
      {saved === 'time' && <span className="caption"> ✓ gespeichert</span>}

      <div className="side-label" style={{ marginTop: 18 }}>
        Globaler MEDDPICC-Schwellenwert
      </div>
      <div className="field">
        <label htmlFor="f-thr">Ab wie viel % gilt eine Opportunity als ausreichend qualifiziert? <b style={{ color: 'var(--text)' }}>{f.threshold} %</b></label>
        <input id="f-thr" type="range" min={0} max={100} step={5} value={f.threshold} onChange={(e) => f.set({ threshold: Number(e.target.value) })} />
      </div>
      <button className="btn btn-small" onClick={() => save('threshold')}>
        Als Standard speichern
      </button>
      {saved === 'threshold' && <span className="caption"> ✓ gespeichert</span>}
      <hr />

      <div className="side-label">Weitere Filter</div>
      <p className="caption">Gelten für Überblick und Management-Überblick.</p>
      <div className="field">
        <span className="lbl">Responsible</span>
        <div className="chips">
          {responsibles.map((r) => {
            const on = f.extra.responsible.includes(r);
            return (
              <button key={r} className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => f.setExtra({ responsible: on ? f.extra.responsible.filter((x) => x !== r) : [...f.extra.responsible, r] })}>
                {r}
              </button>
            );
          })}
        </div>
      </div>
      <div className="field">
        <span className="lbl">MEDDPICC Status</span>
        <div className="chips">
          {STATUSES.map((s) => {
            const on = f.extra.status.includes(s);
            return (
              <button key={s} className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => f.setExtra({ status: on ? f.extra.status.filter((x) => x !== s) : [...f.extra.status, s] })}>
                {s}
              </button>
            );
          })}
        </div>
      </div>
      <label className="check">
        <input type="checkbox" checked={f.extra.strategicOnly} onChange={(e) => f.setExtra({ strategicOnly: e.target.checked })} />
        Nur strategisch wichtig
      </label>
      <label className="check">
        <input type="checkbox" checked={f.extra.scorecardOnly} onChange={(e) => f.setExtra({ scorecardOnly: e.target.checked })} />
        Nur mit Scorecard
      </label>
      <hr />
      <button className="btn btn-small" onClick={logout}>
        Abmelden
      </button>
    </aside>
  );
}
