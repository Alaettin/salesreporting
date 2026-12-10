import { useEffect, useRef } from 'react';
import Plotly from 'plotly.js-dist-min';
import { COMPONENT_MAX, COMPONENT_NAMES, MAX_GRADE, STATUSES } from '@domain/meddpicc.ts';
import { funnelValues, meddpiccPct, revenueByStatus, STATUS_COLORS, type FunnelMode } from '@domain/pipeline.ts';
import type { OpportunityView, ScorecardVersion } from '@domain/types.ts';
import { date, money } from '../format.ts';

// Figuren wie in components.py des Dummys; das Streamlit-Theme für Plotly ist nachgebaut
// (Werte aus _fullLayout der laufenden Dummy-Seite ausgelesen).
const MUTED = 'rgba(47, 45, 43, 0.7)';
const GRID = 'rgba(47, 45, 43, 0.1)';
const AXIS = { automargin: true, showline: false, ticks: '', tickcolor: GRID, tickfont: { size: 12, color: MUTED } } as const;

function baseLayout(layout: Partial<Plotly.Layout>): Partial<Plotly.Layout> {
  const { xaxis, yaxis, legend, ...rest } = layout;
  return {
    font: { family: 'Raleway, sans-serif', size: 12, color: '#1B1D26' },
    paper_bgcolor: '#FFFFFF',
    plot_bgcolor: '#FFFFFF',
    separators: '.,',
    hovermode: 'closest',
    hoverlabel: { bgcolor: '#FFFFFF', bordercolor: '#DCD8D4', font: { family: '"Source Sans 3", sans-serif', size: 12, color: MUTED } },
    autosize: true,
    ...rest,
    legend: { font: { color: '#2F2D2B' }, bgcolor: '#FFFFFF', bordercolor: 'transparent', valign: 'top', ...legend },
    xaxis: { ...AXIS, showgrid: false, zeroline: false, title: { font: { size: 14, color: MUTED }, standoff: 20 }, ...xaxis },
    yaxis: { ...AXIS, showgrid: true, gridcolor: GRID, zeroline: true, zerolinecolor: GRID, title: { font: { size: 14, color: MUTED }, standoff: 24 }, ...yaxis },
  };
}

type PlotEl = HTMLDivElement & { on?: (ev: string, cb: (e: Plotly.PlotMouseEvent) => void) => void; removeAllListeners?: (ev: string) => void };

export function Plot({ data, layout, onClick }: { data: Plotly.Data[]; layout: Partial<Plotly.Layout> & { height: number }; onClick?: (e: Plotly.PlotMouseEvent) => void }) {
  const ref = useRef<PlotEl>(null);
  useEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(() => {
      // Beim Seitenwechsel meldet der Observer noch einmal, wenn das Element schon ausgehängt ist.
      if (el.isConnected && el.offsetWidth > 0 && el.querySelector('.main-svg')) void Promise.resolve(Plotly.Plots.resize(el) as unknown).catch(() => undefined); // gibt zur Laufzeit ein Promise zurück
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      Plotly.purge(el);
    };
  }, []);
  useEffect(() => {
    const el = ref.current!;
    void Plotly.react(el, data, baseLayout(layout), { displaylogo: false, responsive: false }).then(() => {
      el.removeAllListeners?.('plotly_click');
      if (onClick) el.on?.('plotly_click', onClick);
    });
  }, [data, layout, onClick]);
  return <div ref={ref} className="plot" style={{ width: '100%', height: layout.height }} />;
}

// ---------- MEDDPICC Heatmap (meddpicc_heatmap) ----------
export function MeddpiccHeatmap({ opps }: { opps: OpportunityView[] }) {
  const scored = opps.filter((o) => o.scores && o.optyId);
  if (!scored.length) return <div className="st-alert st-info">Keine Opportunities mit Scorecard vorhanden.</div>;
  const z = scored.map((o) => COMPONENT_NAMES.map((n) => o.scores![n] / COMPONENT_MAX[n]));
  z.push(COMPONENT_NAMES.map((_, i) => z.reduce((s, r) => s + r[i], 0) / z.length));
  const labels = [...scored.map((o) => o.accountName.slice(0, 22)), '⌀ Pipeline-Durchschnitt'];
  const names = [...scored.map((o) => o.accountName), 'Pipeline-Durchschnitt'];
  // Zeilen über ihren Index statt über den Namen: zwei Opportunities desselben Accounts blieben sonst eine Zeile.
  const rows = labels.map((_, i) => i);
  return (
    <Plot
      data={[
        {
          type: 'heatmap',
          z,
          x: COMPONENT_NAMES,
          y: rows,
          customdata: z.map((r, i) => r.map(() => names[i])) as unknown as Plotly.Datum[][],
          colorscale: [
            [0, '#F77039'],
            [0.5, '#EFEFEF'],
            [1, '#00A587'],
          ],
          zmin: 0,
          zmax: 1,
          colorbar: { title: { text: 'Score-Anteil', side: 'top' }, tickformat: '.0%', thickness: 30, outlinewidth: 1 },
          hovertemplate: '%{customdata}<br>%{x}: %{z:.0%}<extra></extra>',
        } as Plotly.Data,
      ]}
      layout={{
        height: Math.max(320, 28 * labels.length),
        margin: { l: 10, r: 10, t: 10, b: 10, pad: 8 },
        xaxis: { ticks: 'outside', ticklen: 5 },
        yaxis: { autorange: 'reversed', tickmode: 'array', tickvals: rows, ticktext: labels, showgrid: false, zeroline: false, ticks: 'outside', ticklen: 5 },
      }}
    />
  );
}

// ---------- Forecast Risk (probability_vs_meddpicc_scatter, px.scatter) ----------
export function ForecastScatter({ opps, onSelect }: { opps: OpportunityView[]; onSelect?: (optyId: string) => void }) {
  const scored = opps.filter((o) => o.grade !== null && o.optyId);
  if (!scored.length) return <div className="st-alert st-info">Keine Opportunities mit Scorecard vorhanden.</div>;
  const maxRev = Math.max(...scored.map((o) => o.revenue ?? 0), 1);
  const statuses = STATUSES.filter((s) => scored.some((o) => o.meddpiccStatus === s));
  const data: Plotly.Data[] = statuses.map((s) => {
    const group = scored.filter((o) => o.meddpiccStatus === s);
    return {
      type: 'scatter',
      mode: 'markers',
      name: s,
      legendgroup: s, // wie px.scatter: ergibt die gruppierte, waagerechte Legende
      x: group.map((o) => o.probability),
      y: group.map((o) => Math.round(meddpiccPct(o.grade)! * 10) / 10),
      customdata: group.map((o) => [o.optyId, o.accountName, money(o.revenue)]),
      marker: { color: STATUS_COLORS[s], opacity: 0.7, size: group.map((o) => o.revenue ?? 0), sizemode: 'area', sizeref: maxRev / (38 * 38), sizemin: 0, line: { width: 0 } },
      hovertemplate: '<b>%{customdata[1]}</b><br><br>CRM Probability: %{x} %<br>MEDDPICC: %{y} %<br>Revenue: %{customdata[2]}<extra></extra>',
    } as Plotly.Data;
  });
  const risky = scored.filter((o) => o.isForecastRisk);
  return (
    <>
      <Plot
        data={data}
        onClick={onSelect ? (e) => onSelect(String((e.points[0].customdata as unknown as string[])[0])) : undefined}
        layout={{
          height: 380,
          margin: { l: 10, r: 10, t: 30, b: 10, pad: 8 },
          xaxis: { title: { text: 'CRM Probability' } },
          yaxis: { title: { text: 'MEDDPICC %' } },
          legend: { orientation: 'h', yanchor: 'bottom', y: -0.35, x: 0, title: { text: 'Status', side: 'top', font: { size: 12, color: MUTED } }, itemsizing: 'constant', tracegroupgap: 0 },
          shapes: [{ type: 'rect', x0: 50, x1: 100, y0: 0, y1: 40, fillcolor: '#D64545', opacity: 0.08, line: { width: 0 } }],
          annotations: [{ x: 75, y: 42, text: 'Forecast-Risiko-Zone', showarrow: false, font: { color: '#A64E20', size: 11 } }],
        }}
      />
      {risky.length > 0 && (
        <div className="axon-alert axon-alert-warning">
          ⚠️ {risky.length} Opportunity(s) mit hoher CRM-Probability, aber niedriger MEDDPICC-Qualifizierung: mögliches Forecast-Risiko.
        </div>
      )}
    </>
  );
}

// ---------- Pipeline Risk (pipeline_risk_chart) ----------
export function PipelineRiskBars({ opps }: { opps: OpportunityView[] }) {
  const sums = revenueByStatus(opps);
  return (
    <Plot
      data={[
        {
          type: 'bar',
          x: sums.map((s) => s.status),
          y: sums.map((s) => s.revenue),
          marker: { color: sums.map((s) => STATUS_COLORS[s.status]) },
          text: sums.map((s) => `${Math.round(s.revenue / 1000)} T€`),
          textposition: 'outside',
          cliponaxis: false,
          hovertemplate: '%{x}<br>%{y:,.0f} €<extra></extra>',
        } as Plotly.Data,
      ]}
      layout={{ height: 320, margin: { l: 10, r: 10, t: 20, b: 10, pad: 8 }, yaxis: { title: { text: 'Revenue (€)' } } }}
    />
  );
}

// ---------- Pipeline Funnel (stage_funnel_chart) ----------
const FUNNEL_COLORS = ['#1C5DB3', '#8D3CC6', '#F77039', '#00A587', '#6B6F7E', '#1B1D26'];

export function StageFunnel({ opps, mode, threshold }: { opps: OpportunityView[]; mode: FunnelMode; threshold: number }) {
  const values = funnelValues(opps, mode, threshold);
  return (
    <Plot
      data={[
        {
          type: 'funnel',
          y: values.map((v) => v.stage),
          x: values.map((v) => v.value),
          textinfo: 'value+percent initial',
          marker: { color: FUNNEL_COLORS.slice(0, values.length) },
          hovertemplate: '%{y}<br>%{x:,.0f} €<extra></extra>',
        } as Plotly.Data,
      ]}
      layout={{ height: 380, margin: { l: 10, r: 10, t: 20, b: 10, pad: 8 }, yaxis: { showgrid: false, zeroline: false } }}
    />
  );
}

// ---------- Scorecard History (st.line_chart) ----------
export function HistoryLine({ history }: { history: ScorecardVersion[] }) {
  return (
    <Plot
      data={[
        {
          type: 'scatter',
          mode: 'lines',
          x: history.map((h) => h.date.slice(0, 10)),
          y: history.map((h) => h.grade),
          customdata: history.map((h) => date(h.date)),
          line: { color: '#0068C9', width: 2 },
          hovertemplate: `%{customdata}<br>MEDDPICC Grade: %{y} / ${MAX_GRADE}<extra></extra>`,
        } as Plotly.Data,
      ]}
      layout={{
        height: 220,
        margin: { l: 10, r: 10, t: 10, b: 10, pad: 8 },
        showlegend: false,
        font: { family: '"Source Sans 3", sans-serif', size: 12, color: '#2F2D2B' },
        xaxis: { type: 'date', tickfont: { size: 12, color: MUTED } },
        yaxis: { rangemode: 'tozero', zeroline: false },
      }}
    />
  );
}
