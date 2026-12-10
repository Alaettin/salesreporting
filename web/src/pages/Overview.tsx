import { useNavigate } from 'react-router';
import { usePipelineView } from '../state.tsx';
import { ChangeSummary, DataQuality, DataTable, EmptyState, FocusCard, KpiBar, OPP_COLUMNS } from '../components/ui.tsx';
import { ForecastScatter, MeddpiccHeatmap, PipelineRiskBars } from '../components/charts.tsx';

export function Overview() {
  const { data, isLoading } = usePipelineView();
  const navigate = useNavigate();
  if (isLoading || !data) return null;
  if (!data.all.length) return <EmptyState />;
  const { matched, focus, rest, all } = data;

  return (
    <>
      <h1>Management Dashboard</h1>
      <p className="caption">Überblick über die gesamte Sales-Pipeline und ihre MEDDPICC-Qualifizierung.</p>

      <h4>KPI Summary</h4>
      <KpiBar opps={matched} />
      <hr />

      <div className="cols cols-main">
        <div>
          <h4>⭐ Focus Opportunities ({focus.length})</h4>
          <p className="caption">Close Date im laufenden Quartal oder manuell als strategisch wichtig markiert.</p>
          {focus.length === 0 && <div className="alert alert-info">Keine Fokus-Opportunities für die aktuelle Filterauswahl.</div>}
          {focus.map((o) => (
            <FocusCard key={o.key} o={o} />
          ))}

          <h4 style={{ marginTop: 20 }}>Übrige Opportunities ({rest.length})</h4>
          <p className="caption">Zeile anklicken öffnet die Detailansicht, Spaltenkopf sortiert.</p>
          <DataTable rows={rest} columns={OPP_COLUMNS} />
        </div>
        <div>
          <h4>Management Attention</h4>
          <p className="caption">Was hat sich seit dem letzten Stand verändert?</p>
          <ChangeSummary opps={matched} />
          <hr />
          <h4>Datenqualität</h4>
          <DataQuality all={all} />
        </div>
      </div>

      <hr />
      <div className="cols cols-charts">
        <div>
          <h4>MEDDPICC Heatmap</h4>
          <p className="caption">Score-Anteil je Komponente: wo liegen die pipeline-weiten Schwächen?</p>
          <MeddpiccHeatmap opps={matched} />
        </div>
        <div>
          <h4>Forecast Risk</h4>
          <p className="caption">CRM Probability gegen MEDDPICC-Qualität, Größe = Revenue. Punkt anklicken öffnet die Opportunity.</p>
          <ForecastScatter opps={matched} onSelect={(id) => navigate(`/opportunity/${encodeURIComponent(id)}`)} />
        </div>
      </div>

      <h4 style={{ marginTop: 20 }}>Pipeline Risk</h4>
      <p className="caption">Revenue je MEDDPICC-Status, Opportunities ohne Scorecard separat ausgewiesen.</p>
      <PipelineRiskBars opps={matched} />
    </>
  );
}
