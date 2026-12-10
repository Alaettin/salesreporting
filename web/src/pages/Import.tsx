import { useState, type DragEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, queryClient } from '../api.ts';
import { dateTime } from '../format.ts';
import { Alert, Button, Caption, Col, Columns, Divider, PlainTable } from '../components/ui.tsx';

type Kind = 'crm' | 'scorecards';

interface Preview {
  sheet: string;
  headers: string[];
  fields: { key: string; label: string; required: boolean }[];
  mapping: Record<string, string | null>;
  sample: Record<string, string>[];
  rowCount: number;
}

interface Result {
  rowsOk: number;
  rowsError: number;
  errors: { row: number; message: string }[];
  deactivated?: number;
  criteria?: number;
}

interface ImportRow {
  id: number;
  kind: Kind;
  filename: string;
  importedAt: string;
  rowsOk: number;
  rowsError: number;
}

const TITLES: Record<Kind, { title: string; text: string }> = {
  crm: { title: 'CRM-Export', text: 'Eine Zeile je Opportunity. Ein neuer Export ersetzt den Stand; fehlende Opportunities verschwinden aus der Pipeline.' },
  scorecards: { title: 'MEDDPICC-Scorecards', text: 'Eine Zeile je Scorecard-Stand, optional Blatt „Kriterien“. Mehrere Stände ergeben den Verlauf.' },
};

export function ImportPage() {
  const demo = useQuery({ queryKey: ['demo'], queryFn: () => api<{ empty: boolean }>('/api/demo') });
  const history = useQuery({ queryKey: ['imports'], queryFn: () => api<ImportRow[]>('/api/imports') });
  const [demoBusy, setDemoBusy] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);

  async function loadDemo() {
    setDemoBusy(true);
    setDemoError(null);
    try {
      await api('/api/demo', { method: 'POST' });
      await queryClient.invalidateQueries();
    } catch (e) {
      setDemoError(e instanceof Error ? e.message : String(e));
    } finally {
      setDemoBusy(false);
    }
  }

  return (
    <>
      <h1>Import</h1>
      <Caption>Excel-Dateien (.xlsx) hochladen. Spaltennamen dürfen abweichen, die Zuordnung wird beim ersten Import festgelegt und gemerkt.</Caption>

      {demo.data?.empty && (
        <>
          <Alert>Noch keine Daten vorhanden. Zum Ausprobieren lassen sich die 20 Beispiel-Opportunities aus dem Klick-Dummy laden.</Alert>
          <div>
            <Button onClick={loadDemo} disabled={demoBusy}>
              Demo-Daten laden
            </Button>
          </div>
        </>
      )}
      {demoError && <Alert kind="error">{demoError}</Alert>}

      <Columns spec={[1, 1]}>
        <ImportBox kind="crm" />
        <ImportBox kind="scorecards" />
      </Columns>

      <Divider />
      <h4>Importverlauf</h4>
      {history.data?.length ? (
        <PlainTable
          head={['Zeitpunkt', 'Art', 'Datei', 'Zeilen ok', 'Fehler']}
          num={[3, 4]}
          rows={history.data.map((h) => [dateTime(h.importedAt), TITLES[h.kind].title, h.filename, h.rowsOk, h.rowsError])}
        />
      ) : (
        <Caption>Noch keine Importe.</Caption>
      )}
    </>
  );
}

function ImportBox({ kind }: { kind: Kind }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [mapping, setMapping] = useState<Record<string, string | null>>({});
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const inputId = `file-${kind}`;

  async function choose(f: File | null) {
    if (!f) return;
    setFile(f);
    setResult(null);
    setError(null);
    setPreview(null);
    setBusy(true);
    try {
      const body = new FormData();
      body.append('file', f);
      const p = await api<Preview>(`/api/import/${kind}/preview`, { method: 'POST', body });
      setPreview(p);
      setMapping(p.mapping);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDrag(false);
    void choose(e.dataTransfer.files[0] ?? null);
  }

  async function runImport() {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const body = new FormData();
      body.append('mapping', JSON.stringify(mapping)); // Felder vor der Datei
      body.append('file', file);
      const r = await api<Result>(`/api/import/${kind}`, { method: 'POST', body });
      setResult(r);
      setPreview(null);
      setFile(null);
      await queryClient.invalidateQueries();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const missing = preview?.fields.filter((f) => f.required && !mapping[f.key]) ?? [];

  return (
    <section data-testid={`import-${kind}`}>
      <Col>
        <h4>{TITLES[kind].title}</h4>
        <Caption>{TITLES[kind].text}</Caption>
        <div>
          <a className="st-button" href={`/api/import/${kind}/template`} download>
            Vorlage herunterladen
          </a>
        </div>
        <div className="st-widget">
          <span className="st-label">Excel-Datei hochladen</span>
          <div
            className={`st-uploader ${drag ? 'drag' : ''}`}
            onDragOver={(e) => (e.preventDefault(), setDrag(true))}
            onDragLeave={() => setDrag(false)}
            onDrop={onDrop}
          >
            <svg viewBox="0 0 24 24" width="36" height="36" aria-hidden="true">
              <path
                fill="currentColor"
                d="M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM14 13v4h-4v-4H7l5-5 5 5h-3z"
              />
            </svg>
            <div className="st-uploader-text">
              <span>Drag and drop file here</span>
              <small>Limit 20MB per file • XLSX</small>
            </div>
            {/* Datei-Feld unsichtbar, das Label übernimmt die Beschriftung (sonst zeigt der Browser seine eigene). */}
            <input
              id={inputId}
              className="sr-only"
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null; // erst sichern, dann Feld leeren
                e.target.value = '';
                void choose(f);
              }}
            />
            <label htmlFor={inputId} className="st-button" tabIndex={0} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && document.getElementById(inputId)?.click()}>
              Browse files
            </label>
          </div>
        </div>
        {busy && <Caption>Wird verarbeitet …</Caption>}
        {error && <Alert kind="error">{error}</Alert>}

        {preview && file && (
          <>
            <p>
              <strong>{file.name}</strong>, Blatt „{preview.sheet}“, {preview.rowCount} Zeilen
            </p>
            <h6>Spaltenzuordnung</h6>
            <PlainTable
              head={['Feld', 'Spalte in der Datei', 'Beispiel']}
              rows={preview.fields.map((f) => [
                <>
                  {f.label} {f.required && <span className="req" title="Pflichtfeld">*</span>}
                </>,
                <div className="st-select st-select-cell">
                  <select aria-label={`Spalte für ${f.label}`} value={mapping[f.key] ?? ''} onChange={(e) => setMapping((m) => ({ ...m, [f.key]: e.target.value || null }))}>
                    <option value="">— nicht vorhanden —</option>
                    {preview.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>,
                <span className="muted">{mapping[f.key] ? (preview.sample[0]?.[mapping[f.key]!] ?? '') : ''}</span>,
              ])}
            />
            {missing.length > 0 && <Alert kind="warning">Pflichtfelder ohne Spalte: {missing.map((f) => f.label).join(', ')}</Alert>}
            <div className="st-button-row">
              <Button primary disabled={busy || missing.length > 0} onClick={runImport}>
                {preview.rowCount} Zeilen importieren
              </Button>
              <Button onClick={() => (setPreview(null), setFile(null))}>Abbrechen</Button>
            </div>
          </>
        )}

        {result && (
          <>
            <Alert kind={result.rowsError ? 'warning' : 'success'}>
              {result.rowsOk} Zeilen importiert
              {result.rowsError ? `, ${result.rowsError} mit Fehlern übersprungen` : ''}
              {result.deactivated ? `, ${result.deactivated} Opportunities nicht mehr im Export` : ''}
              {result.criteria ? `, ${result.criteria} Kriterien` : ''}.
            </Alert>
            {result.errors.length > 0 && <PlainTable head={['Zeile', 'Problem']} rows={result.errors.map((e) => [e.row || '–', e.message])} />}
          </>
        )}
      </Col>
    </section>
  );
}
