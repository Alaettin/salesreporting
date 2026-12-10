import { useState } from 'react';
import { isCritical, meddpiccPct, stageClusters, type FunnelMode } from '@domain/pipeline.ts';
import type { OpportunityView } from '@domain/types.ts';
import { usePipelineView } from '../state.tsx';
import { Caption, DataTable, Divider, EmptyState, KpiBar, Radio, Toggle, type Column } from '../components/ui.tsx';
import { StageFunnel } from '../components/charts.tsx';
import { date, money } from '../format.ts';

export function Management() {
  const { data, isLoading } = usePipelineView();
  const [allStages, setAllStages] = useState(false);
  const [mode, setMode] = useState<FunnelMode>('crm');
  if (isLoading || !data) return null;
  if (!data.all.length) return <EmptyState />;
  const { matched, range, threshold } = data;
  const critical = (o: OpportunityView) => isCritical(o, range[0], range[1], threshold);
  const modeLabel: Record<FunnelMode, string> = {
    crm: 'CRM-gewichtet (Revenue × CRM Probability)',
    meddpicc: `MEDDPICC-gefiltert (nur Opportunities ≥ ${threshold}%)`,
  };

  const columns: Column<OpportunityView>[] = [
    { key: 'crit', label: '⚠', value: (o) => (critical(o) ? 1 : 0), render: (o) => (critical(o) ? <span title="Kritisch">🔴</span> : '') },
    { key: 'account', label: 'Account', value: (o) => o.accountName },
    { key: 'opp', label: 'Opportunity', value: (o) => o.optyName },
    { key: 'close', label: 'Close Date', value: (o) => o.closeDate, render: (o) => date(o.closeDate) },
    { key: 'rev', label: 'Revenue', value: (o) => o.revenue, render: (o) => money(o.revenue), num: true },
    { key: 'pct', label: 'MEDDPICC %', value: (o) => meddpiccPct(o.grade), render: (o) => (o.grade === null ? '–' : `${Math.round(meddpiccPct(o.grade)!)}%`) },
    { key: 'status', label: 'Status', value: (o) => o.meddpiccStatus },
  ];

  return (
    <>
      <h1>Management-Überblick</h1>
      <Caption>
        Vereinfachte Pipeline-Sicht nach Sales Stage – für Kollegen, die nicht tief im Sales-Detailprozess stecken, aber von Vertriebsinformationen abhängig sind.
      </Caption>
      <div className="axon-alert axon-alert-info">
        ℹ️ Sales Stage wird aktuell aus der CRM Probability abgeleitet (kein direktes Stage-Feld im Master-Export vorhanden). Sobald ein Export mit echtem Stage-Feld existiert, löst dieser die Ableitung ab.
      </div>

      <KpiBar opps={matched} />
      <Divider />

      <Toggle label="Alle 6 Sales Stages einzeln anzeigen (statt zusammengefasst)" checked={allStages} onChange={setAllStages} />

      <h4>Pipeline nach Sales Stage</h4>
      <Caption>
        🔴 markiert Opportunities, deren Close Date im gewählten Zeitraum ({date(range[0])} – {date(range[1])}) liegt, aber deren MEDDPICC-Wert unter dem Schwellenwert von {threshold}% liegt.
      </Caption>
      {stageClusters(matched, !allStages).map(({ cluster, items }) => {
        const n = items.filter(critical).length;
        return (
          <section key={cluster} className="st-block">
            <h5>
              {cluster} · {items.length} Opportunities
            </h5>
            <DataTable rows={items} columns={columns} />
            {n > 0 && (
              <div className="axon-alert axon-alert-warning">
                🔴 {n} Opportunity(s) in diesem Cluster closen im gewählten Zeitraum, aber liegen unter dem MEDDPICC-Schwellenwert von {threshold}%.
              </div>
            )}
            {/* Leerabsatz wie st.markdown("") im Dummy */}
            <div aria-hidden="true" />
          </section>
        );
      })}

      <Divider />
      <h4>Pipeline Funnel</h4>
      <Radio label="Gewichtung" horizontal options={['crm', 'meddpicc'] as FunnelMode[]} value={mode} onChange={setMode} format={(m) => modeLabel[m]} />
      <StageFunnel opps={matched} mode={mode} threshold={threshold} />
    </>
  );
}
