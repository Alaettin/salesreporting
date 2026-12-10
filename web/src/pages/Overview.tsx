import { useNavigate } from 'react-router';
import { usePipelineView } from '../state.tsx';
import { Alert, Caption, ChangeSummary, Col, Columns, DataQuality, DataTable, Divider, EmptyState, FocusCard, KpiBar, OPP_COLUMNS } from '../components/ui.tsx';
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
      <Caption>Überblick über die gesamte Sales-Pipeline und ihre MEDDPICC-Qualifizierung.</Caption>

      <h4>KPI Summary</h4>
      <KpiBar opps={matched} />
      <Divider />

      <Columns spec={[2.4, 1]}>
        <Col>
          <h4>⭐ Focus Opportunities ({focus.length})</h4>
          <Caption>Close Date im laufenden Quartal ODER manuell als strategisch wichtig markiert.</Caption>
          {focus.length === 0 && <Alert>Keine Fokus-Opportunities für die aktuelle Filterauswahl.</Alert>}
          {focus.map((o) => (
            <FocusCard key={o.key} o={o} />
          ))}

          <h4>Übrige Opportunities ({rest.length})</h4>
          <DataTable rows={rest} columns={OPP_COLUMNS} />
          <Caption>Zeile anklicken öffnet die Detailansicht.</Caption>
        </Col>
        <Col>
          <h4>Management Attention</h4>
          <Caption>Was hat sich seit dem letzten Stand verändert?</Caption>
          <ChangeSummary opps={matched} />
          <Divider />
          <h4>Datenqualität</h4>
          <DataQuality all={all} />
        </Col>
      </Columns>

      <Divider />
      <Columns spec={[1.3, 1]}>
        <Col>
          <h4>MEDDPICC Heatmap</h4>
          <Caption>Normalisierte Scores je Komponente – wo liegen die Pipeline-weiten Schwächen?</Caption>
          <MeddpiccHeatmap opps={matched} />
        </Col>
        <Col>
          <h4>Forecast Risk</h4>
          <Caption>CRM Probability vs. MEDDPICC-Qualität</Caption>
          <ForecastScatter opps={matched} onSelect={(id) => navigate(`/opportunity/${encodeURIComponent(id)}`)} />
        </Col>
      </Columns>

      <h4>Pipeline Risk</h4>
      <Caption>Revenue je MEDDPICC-Status – Opportunities ohne Scorecard separat ausgewiesen.</Caption>
      <PipelineRiskBars opps={matched} />
    </>
  );
}
