import { useEffect, useRef, type ReactNode } from 'react';
import * as echarts from 'echarts/core';
import { BarChart, FunnelChart, HeatmapChart, LineChart, ScatterChart } from 'echarts/charts';
import { GridComponent, LegendComponent, MarkAreaComponent, TooltipComponent, VisualMapComponent } from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
import type { EChartsCoreOption } from 'echarts/core';
import { COMPONENT_MAX, COMPONENT_NAMES, MAX_GRADE, STATUSES } from '@domain/meddpicc.ts';
import { funnelValues, meddpiccPct, revenueByStatus, STATUS_COLORS, type FunnelMode } from '@domain/pipeline.ts';
import type { OpportunityView, ScorecardVersion } from '@domain/types.ts';
import { date, kEur, money, pct } from '../format.ts';

echarts.use([BarChart, FunnelChart, HeatmapChart, LineChart, ScatterChart, GridComponent, LegendComponent, MarkAreaComponent, TooltipComponent, VisualMapComponent, SVGRenderer]);

const FONT = { fontFamily: 'Raleway, sans-serif', color: '#1B1D26' };
const AXIS = { axisLine: { lineStyle: { color: '#D5D8DE' } }, axisLabel: { color: '#6B6F7E' }, splitLine: { lineStyle: { color: '#F1F1F3' } } };
const TOOLTIP = { backgroundColor: '#fff', borderColor: '#EAEAEA', textStyle: { color: '#1B1D26', fontSize: 12 }, extraCssText: 'box-shadow:0 2px 8px rgba(27,29,38,.12);' };

export function Chart({ option, height, onClick }: { option: EChartsCoreOption; height: number; onClick?: (p: { data: unknown }) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const inst = useRef<echarts.ECharts | null>(null);
  useEffect(() => {
    const el = ref.current!;
    const c = echarts.init(el, undefined, { renderer: 'svg' });
    inst.current = c;
    const ro = new ResizeObserver(() => c.resize());
    ro.observe(el);
    return () => {
      ro.disconnect();
      c.dispose();
      inst.current = null;
    };
  }, []);
  useEffect(() => {
    inst.current?.setOption({ textStyle: FONT, animationDuration: 300, ...option }, true);
  }, [option]);
  useEffect(() => {
    const c = inst.current;
    if (!c || !onClick) return;
    c.on('click', onClick);
    return () => {
      c.off('click', onClick);
    };
  }, [onClick]);
  return <div ref={ref} style={{ width: '100%', height }} />;
}

function TableView({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <details className="chart-table">
      <summary>Als Tabelle anzeigen</summary>
      <div className="table-wrap" style={{ marginTop: 6 }}>
        <table className="data">
          <thead>
            <tr>{head.map((h) => <th key={h}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

// ---------- MEDDPICC Heatmap ----------
export function MeddpiccHeatmap({ opps }: { opps: OpportunityView[] }) {
  const scored = opps.filter((o) => o.scores && o.optyId);
  if (!scored.length) return <p className="caption">Keine Opportunities mit Scorecard vorhanden.</p>;
  const rows = scored.map((o) => COMPONENT_NAMES.map((n) => o.scores![n] / COMPONENT_MAX[n]));
  const avg = COMPONENT_NAMES.map((_, i) => rows.reduce((s, r) => s + r[i], 0) / rows.length);
  const labels = [...scored.map((o) => (o.accountName.length > 24 ? o.accountName.slice(0, 23) + '…' : o.accountName)), '⌀ Pipeline-Durchschnitt'];
  const all = [...rows, avg];
  const data = all.flatMap((r, y) => r.map((v, x) => [x, y, v]));
  const option = {
    tooltip: { ...TOOLTIP, formatter: (p: { data: [number, number, number] }) => `${[...scored.map((o) => o.accountName), 'Pipeline-Durchschnitt'][p.data[1]]}<br/>${COMPONENT_NAMES[p.data[0]]}: <b>${Math.round(p.data[2] * 100)} %</b>` },
    grid: { left: 10, right: 20, top: 10, bottom: 70, containLabel: true },
    xAxis: { type: 'category', data: COMPONENT_NAMES, ...AXIS, axisLabel: { color: '#6B6F7E', interval: 0, rotate: 30, fontSize: 11 }, splitArea: { show: false } },
    yAxis: { type: 'category', data: labels, inverse: true, ...AXIS, axisLabel: { color: '#1B1D26', fontSize: 11, fontWeight: (v: string) => (v.startsWith('⌀') ? 700 : 400) } },
    visualMap: {
      min: 0, max: 1, calculable: false, orient: 'horizontal', left: 'center', bottom: 0, itemWidth: 12, itemHeight: 160,
      inRange: { color: ['#F77039', '#EFEFEF', '#00A587'] }, text: ['100 %', '0 %'], textStyle: { color: '#6B6F7E', fontSize: 11 },
    },
    series: [{ type: 'heatmap', data, itemStyle: { borderColor: '#fff', borderWidth: 2, borderRadius: 3 }, emphasis: { itemStyle: { borderColor: '#1B1D26', borderWidth: 1 } } }],
  };
  return (
    <>
      <Chart option={option} height={Math.max(340, 26 * labels.length + 110)} />
      <TableView
        head={['Account', ...COMPONENT_NAMES]}
        rows={all.map((r, i) => [i < scored.length ? scored[i].accountName : '⌀ Pipeline-Durchschnitt', ...r.map((v) => `${Math.round(v * 100)} %`)])}
      />
    </>
  );
}

// ---------- Forecast Risk ----------
// Statusfarben aus dem Styleguide; Rot und Orange liegen nah beieinander, deshalb trägt jede Gruppe eine eigene Markerform.
const SYMBOLS: Record<string, string> = {
  Unqualified: 'triangle',
  'At Risk': 'diamond',
  'Progressing / Validating': 'rect',
  'High Probability': 'circle',
  'Ohne Scorecard': 'pin',
};

export function ForecastScatter({ opps, onSelect }: { opps: OpportunityView[]; onSelect?: (optyId: string) => void }) {
  const scored = opps.filter((o) => o.grade !== null && o.optyId);
  if (!scored.length) return <p className="caption">Keine Opportunities mit Scorecard vorhanden.</p>;
  const maxRev = Math.max(...scored.map((o) => o.revenue ?? 0), 1);
  const statuses = STATUSES.filter((s) => scored.some((o) => o.meddpiccStatus === s));
  const option = {
    legend: { bottom: 0, icon: 'circle', itemWidth: 10, textStyle: { color: '#1B1D26', fontSize: 11 } },
    tooltip: {
      ...TOOLTIP,
      formatter: (p: { data: { o: OpportunityView } }) => {
        const o = p.data.o;
        return `<b>${o.accountName}</b><br/>${o.optyName}<br/>CRM Probability: ${o.probability} %<br/>MEDDPICC: ${pct(meddpiccPct(o.grade), 1)} (${o.grade}/${MAX_GRADE})<br/>Revenue: ${money(o.revenue)}`;
      },
    },
    grid: { left: 10, right: 20, top: 30, bottom: 50, containLabel: true },
    xAxis: { type: 'value', name: 'CRM Probability (%)', nameLocation: 'middle', nameGap: 28, min: 0, max: 100, ...AXIS },
    yAxis: { type: 'value', name: 'MEDDPICC (%)', nameLocation: 'middle', nameRotate: 90, nameGap: 36, min: 0, max: 100, ...AXIS },
    series: statuses.map((s, i) => ({
      type: 'scatter',
      name: s,
      symbol: SYMBOLS[s],
      cursor: onSelect ? 'pointer' : 'default',
      itemStyle: { color: STATUS_COLORS[s], opacity: 0.85, borderColor: '#fff', borderWidth: 2 },
      data: scored
        .filter((o) => o.meddpiccStatus === s)
        .map((o) => ({ value: [o.probability, meddpiccPct(o.grade)], symbolSize: 10 + 30 * Math.sqrt((o.revenue ?? 0) / maxRev), o })),
      ...(i === 0
        ? {
            markArea: {
              silent: true,
              itemStyle: { color: 'rgba(214,69,69,0.08)' },
              label: { show: true, position: 'insideTop', color: '#A64E20', fontSize: 11, fontWeight: 600 },
              data: [[{ name: 'Forecast-Risiko-Zone', coord: [50, 0] }, { coord: [100, 40] }]],
            },
          }
        : {}),
    })),
  };
  const risky = scored.filter((o) => o.isForecastRisk);
  return (
    <>
      <Chart option={option} height={400} onClick={onSelect ? (p) => onSelect((p.data as { o: OpportunityView }).o.optyId!) : undefined} />
      {risky.length > 0 && (
        <div className="alert alert-warning">
          ⚠️ {risky.length} Opportunity(s) mit hoher CRM-Probability, aber niedriger MEDDPICC-Qualifizierung: mögliches Forecast-Risiko ({risky.map((o) => o.accountName).join(', ')}).
        </div>
      )}
      <TableView
        head={['Account', 'CRM Probability', 'MEDDPICC', 'Revenue', 'Status']}
        rows={scored.map((o) => [o.accountName, `${o.probability} %`, pct(meddpiccPct(o.grade), 1), money(o.revenue), o.meddpiccStatus])}
      />
    </>
  );
}

// ---------- Pipeline Risk ----------
export function PipelineRiskBars({ opps }: { opps: OpportunityView[] }) {
  const sums = revenueByStatus(opps);
  const option = {
    tooltip: { ...TOOLTIP, trigger: 'item', formatter: (p: { name: string; value: number }) => `${p.name}<br/><b>${money(p.value)}</b>` },
    grid: { left: 10, right: 20, top: 30, bottom: 10, containLabel: true },
    xAxis: { type: 'category', data: sums.map((s) => s.status), ...AXIS, axisLabel: { color: '#1B1D26', interval: 0 } },
    yAxis: { type: 'value', name: 'Revenue (€)', ...AXIS, axisLabel: { color: '#6B6F7E', formatter: (v: number) => kEur(v) } },
    series: [
      {
        type: 'bar',
        barMaxWidth: 90,
        data: sums.map((s) => ({ value: s.revenue, itemStyle: { color: STATUS_COLORS[s.status], borderRadius: [4, 4, 0, 0] } })),
        label: { show: true, position: 'top', color: '#1B1D26', fontWeight: 600, formatter: (p: { value: number }) => kEur(p.value) },
      },
    ],
  };
  return <Chart option={option} height={320} />;
}

// ---------- Pipeline je Stage ----------
// Bewusst Balken statt Trichter: im MEDDPICC-Modus steigen die Werte zwischen den Stages oft an,
// ein Trichter würde dann eine Verengung vortäuschen, die es nicht gibt.
export function StageFunnel({ opps, mode, threshold }: { opps: OpportunityView[]; mode: FunnelMode; threshold: number }) {
  const values = funnelValues(opps, mode, threshold);
  const total = values.reduce((s, v) => s + v.value, 0) || 1;
  const share = (v: number) => `${Math.round((v / total) * 100)} %`;
  const option = {
    tooltip: { ...TOOLTIP, trigger: 'item', formatter: (p: { name: string; value: number }) => `${p.name}<br/><b>${money(p.value)}</b> (${share(p.value)} der Summe)` },
    grid: { left: 10, right: 110, top: 10, bottom: 10, containLabel: true },
    xAxis: { type: 'value', ...AXIS, axisLabel: { color: '#6B6F7E', formatter: (v: number) => kEur(v) } },
    yAxis: { type: 'category', inverse: true, data: values.map((v) => v.stage), ...AXIS, axisLabel: { color: '#1B1D26', fontWeight: 600 } },
    series: [
      {
        type: 'bar',
        barMaxWidth: 34,
        itemStyle: { color: '#1C5DB3', borderRadius: [0, 4, 4, 0] },
        label: { show: true, position: 'right', color: '#1B1D26', fontWeight: 600, formatter: (p: { value: number }) => `${kEur(p.value)} · ${share(p.value)}` },
        data: values.map((v) => v.value),
      },
    ],
  };
  return (
    <>
      <Chart option={option} height={Math.max(220, values.length * 52 + 40)} />
      <TableView head={['Sales Stage', 'Wert', 'Anteil an der Summe']} rows={values.map((v) => [v.stage, money(v.value), share(v.value)])} />
    </>
  );
}

// ---------- Verlauf ----------
export function HistoryLine({ history }: { history: ScorecardVersion[] }) {
  const option = {
    tooltip: { ...TOOLTIP, trigger: 'axis', formatter: (ps: { value: [string, number] }[]) => `${date(ps[0].value[0])}<br/>MEDDPICC Grade: <b>${ps[0].value[1]} / ${MAX_GRADE}</b>` },
    grid: { left: 10, right: 20, top: 20, bottom: 10, containLabel: true },
    xAxis: { type: 'time', ...AXIS, splitNumber: 5, axisLabel: { color: '#6B6F7E', hideOverlap: true, formatter: (v: number) => date(new Date(v).toISOString()) } },
    yAxis: { type: 'value', min: 0, max: MAX_GRADE, ...AXIS },
    series: [
      {
        type: 'line',
        data: history.map((h, i) => ({
          value: [h.date, h.grade],
          label: { show: i === history.length - 1, position: 'top', color: '#1B1D26', fontSize: 11, fontWeight: 700 },
        })),
        symbol: 'circle',
        symbolSize: 8,
        lineStyle: { width: 2, color: '#1C5DB3' },
        itemStyle: { color: '#1C5DB3', borderColor: '#fff', borderWidth: 2 },
      },
    ],
  };
  return <Chart option={option} height={240} />;
}
