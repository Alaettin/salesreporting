import { useState } from 'react';
import { isCritical, meddpiccPct, stageClusters, type FunnelMode } from '@domain/pipeline.ts';
import type { OpportunityView } from '@domain/types.ts';
import { usePipelineView } from '../state.tsx';
import { DataTable, EmptyState, KpiBar, StatusBadge, type Column } from '../components/ui.tsx';
import { StageFunnel } from '../components/charts.tsx';
import { date, money, pct } from '../format.ts';

export function Management() {
  const { data, isLoading } = usePipelineView();
  const [allStages, setAllStages] = useState(false);
  const [mode, setMode] = useState<FunnelMode>('crm');
  if (isLoading || !data) return null;
  if (!data.all.length) return <EmptyState />;
  const { matched, range, threshold } = data;
  const critical = (o: OpportunityView) => isCritical(o, range[0], range[1], threshold);

  const columns: Column<OpportunityView>[] = [
    { key: 'crit', label: '⚠', value: (o) => (critical(o) ? 1 : 0), render: (o) => (critical(o) ? <span title="Kritisch">🔴</span> : '') },
    { key: 'account', label: 'Account', value: (o) => o.accountName },
    { key: 'opp', label: 'Opportunity', value: (o) => o.optyName },
    { key: 'close', label: 'Close Date', value: (o) => o.closeDate, render: (o) => date(o.closeDate) },
    { key: 'rev', label: 'Revenue', value: (o) => o.revenue, render: (o) => money(o.revenue), num: true },
    { key: 'pct', label: 'MEDDPICC %', value: (o) => meddpiccPct(o.grade), render: (o) => pct(meddpiccPct(o.grade)), num: true },
    { key: 'status', label: 'Status', value: (o) => o.meddpiccStatus, render: (o) => <StatusBadge status={o.meddpiccStatus} /> },
  ];

  return (
    <>
      <h1>Management-Überblick</h1>
      <p className="caption">
        Vereinfachte Pipeline-Sicht nach Sales Stage für Kollegen, die nicht tief im Sales-Detailprozess stecken, aber von Vertriebsinformationen abhängig sind.
      </p>
      <div className="alert alert-info">
        ℹ️ Die Sales Stage wird aus der CRM Probability abgeleitet (kein Stage-Feld im Export). Sobald ein Export mit echtem Stage-Feld existiert, löst dieser die Ableitung ab.
      </div>

      <KpiBar opps={matched} />
      <hr />

      <label className="switch">
        <input type="checkbox" checked={allStages} onChange={(e) => setAllStages(e.target.checked)} />
        Alle 6 Sales Stages einzeln anzeigen (statt zusammengefasst)
      </label>

      <h4 style={{ marginTop: 16 }}>Pipeline nach Sales Stage</h4>
      <p className="caption">
        🔴 markiert Opportunities, deren Close Date im gewählten Zeitraum ({date(range[0])} – {date(range[1])}) liegt, deren MEDDPICC-Wert aber unter dem Schwellenwert von {threshold} % liegt.
      </p>
      {stageClusters(matched, !allStages).map(({ cluster, items }) => {
        const n = items.filter(critical).length;
        return (
          <section key={cluster}>
            <h5>
              {cluster} · {items.length} {items.length === 1 ? 'Opportunity' : 'Opportunities'}
            </h5>
            <DataTable rows={items} columns={columns} />
            {n > 0 && (
              <div className="alert alert-warning">
                🔴 {n} Opportunity(s) in diesem Cluster schließen im gewählten Zeitraum, liegen aber unter dem MEDDPICC-Schwellenwert von {threshold} %.
              </div>
            )}
          </section>
        );
      })}

      <hr />
      <h4>Pipeline je Sales Stage</h4>
      <div className="segmented" role="radiogroup" aria-label="Gewichtung" style={{ margin: '6px 0 4px' }}>
        <button role="radio" aria-checked={mode === 'crm'} className={mode === 'crm' ? 'on' : ''} onClick={() => setMode('crm')}>
          CRM-gewichtet (Revenue × CRM Probability)
        </button>
        <button role="radio" aria-checked={mode === 'meddpicc'} className={mode === 'meddpicc' ? 'on' : ''} onClick={() => setMode('meddpicc')}>
          MEDDPICC-gefiltert (nur Opportunities ≥ {threshold} %)
        </button>
      </div>
      <p className="caption">
        {mode === 'crm'
          ? 'Jede Opportunity zählt mit Revenue × CRM Probability in ihrer Stage.'
          : `Nur Opportunities mit MEDDPICC ≥ ${threshold} % zählen, dann mit vollem Revenue. Ohne Scorecard zählt nichts.`}
      </p>
      <StageFunnel opps={matched} mode={mode} threshold={threshold} />
    </>
  );
}
