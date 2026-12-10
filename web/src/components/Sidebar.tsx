import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { DIRECTIONS, UNITS } from '@domain/dates.ts';
import { STATUSES } from '@domain/meddpicc.ts';
import { api, queryClient, usePipeline } from '../api.ts';
import { date } from '../format.ts';
import { useFilters, usePipelineView } from '../state.tsx';
import { Alert, Button, Caption, Checkbox, Columns, Divider, MultiSelect, NumberInput, Radio, Select, Slider } from './ui.tsx';

const NAV = {
  Überblick: '/',
  'Management-Überblick': '/management',
  'Opportunity-Detail': '/opportunity',
  'Scorecards & Matching': '/scorecards',
  Import: '/import',
} as const;
type NavLabel = keyof typeof NAV;
const NAV_LABELS = Object.keys(NAV) as NavLabel[];

function current(path: string): NavLabel | null {
  const hit = NAV_LABELS.filter((l) => (NAV[l] === '/' ? path === '/' : path.startsWith(NAV[l])));
  return hit[0] ?? null;
}

export function Sidebar() {
  const f = useFilters();
  const { data } = usePipelineView();
  const pipeline = usePipeline();
  const location = useLocation();
  const navigate = useNavigate();
  const imports = useQuery({ queryKey: ['imports'], queryFn: () => api<{ importedAt: string }[]>('/api/imports') });
  const [saved, setSaved] = useState<'time' | 'threshold' | null>(null);
  const responsibles = [...new Set((pipeline.data?.opportunities ?? []).filter((o) => o.optyId && o.responsible).map((o) => o.responsible!))].sort();
  const lastImport = imports.data?.map((i) => i.importedAt).sort().at(-1);

  async function save(kind: 'time' | 'threshold') {
    const body = kind === 'time' ? { direction: f.direction, unit: f.unit, count: f.count } : { threshold: f.threshold };
    const next = await api('/api/settings/filters', { method: 'PUT', json: body });
    queryClient.setQueryData(['filters'], next);
    setSaved(kind);
  }

  async function logout() {
    await api('/api/logout', { method: 'POST' }).catch(() => undefined);
    // Nicht clear(): das entfernt auch die beobachtete me-Abfrage, und die App merkt die Abmeldung nicht.
    queryClient.setQueryData(['me'], null);
    queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
  }

  return (
    <aside className="sidebar">
      <div className="st-block">
        <h3>📊 AXON Sales Pipeline</h3>
        <Caption>{lastImport ? `Stand: letzter Import ${date(lastImport)}` : 'Stand: noch kein Import'}</Caption>
        <Radio label="Navigation" hideLabel options={NAV_LABELS} value={current(location.pathname)} onChange={(l) => navigate(NAV[l])} />
        <Divider />
        {data && (
          <Caption>
            Laufendes Quartal: {date(data.quarter[0]).slice(0, 6)} – {date(data.quarter[1])}
          </Caption>
        )}
        <Divider />

        <p className="st-strong">Globaler Zeitraum-Filter</p>
        <Caption>Wirkt auf die Kritisch-Markierung im Management-Überblick.</Caption>
        <Columns spec={[1, 1]}>
          <Select label="Richtung" value={f.direction} options={DIRECTIONS} onChange={(direction) => (f.set({ direction }), setSaved(null))} />
          <Select label="Einheit" value={f.unit} options={UNITS} onChange={(unit) => (f.set({ unit }), setSaved(null))} />
        </Columns>
        <NumberInput label="Anzahl Perioden" value={f.count} min={1} max={12} disabled={f.direction === 'diese'} onChange={(count) => (f.set({ count }), setSaved(null))} />
        {data && (
          <Caption>
            → {date(data.range[0])} – {date(data.range[1])}
          </Caption>
        )}
        <div>
          <Button onClick={() => save('time')}>Als Default speichern</Button>
        </div>
        {saved === 'time' && <Alert kind="success">Als Default gespeichert.</Alert>}

        <p className="st-strong">Globaler MEDDPICC-Schwellenwert</p>
        <Slider
          label="Ab wieviel % gilt eine Opportunity als ausreichend qualifiziert?"
          value={f.threshold}
          min={0}
          max={100}
          step={5}
          onChange={(threshold) => (f.set({ threshold }), setSaved(null))}
        />
        <div>
          <Button onClick={() => save('threshold')}>Als Default speichern</Button>
        </div>
        {saved === 'threshold' && <Alert kind="success">Als Default gespeichert.</Alert>}
        <Divider />

        <p className="st-strong">Weitere Filter (nur Überblick/Tabelle)</p>
        <MultiSelect label="Responsible" options={responsibles} value={f.extra.responsible} onChange={(responsible) => f.setExtra({ responsible })} />
        <MultiSelect label="MEDDPICC Status" options={STATUSES} value={f.extra.status} onChange={(status) => f.setExtra({ status: status as typeof f.extra.status })} />
        <Checkbox label="Nur strategisch wichtig" checked={f.extra.strategicOnly} onChange={(strategicOnly) => f.setExtra({ strategicOnly })} />
        <Checkbox label="Nur mit Scorecard" checked={f.extra.scorecardOnly} onChange={(scorecardOnly) => f.setExtra({ scorecardOnly })} />
        <Divider />
        <div>
          <Button onClick={logout}>Abmelden</Button>
        </div>
      </div>
    </aside>
  );
}
