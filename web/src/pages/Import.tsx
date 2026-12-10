import { useState, type ChangeEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, queryClient } from '../api.ts';
import { dateTime } from '../format.ts';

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
      <p className="caption">Excel-Dateien (.xlsx) hochladen. Spaltennamen dürfen abweichen, die Zuordnung wird beim ersten Import festgelegt und gemerkt.</p>

      {demo.data?.empty && (
        <div className="alert alert-info" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
          <span>Noch keine Daten vorhanden. Zum Ausprobieren lassen sich die 20 Beispiel-Opportunities aus dem Klick-Dummy laden.</span>
          <button className="btn btn-primary" onClick={loadDemo} disabled={demoBusy}>
            Demo-Daten laden
          </button>
        </div>
      )}
      {demoError && <div className="alert alert-error">{demoError}</div>}

      <div className="cols cols-2" style={{ marginTop: 12 }}>
        <ImportBox kind="crm" />
        <ImportBox kind="scorecards" />
      </div>

      <hr />
      <h4>Importverlauf</h4>
      {history.data?.length ? (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Zeitpunkt</th>
                <th>Art</th>
                <th>Datei</th>
                <th className="num">Zeilen ok</th>
                <th className="num">Fehler</th>
              </tr>
            </thead>
            <tbody>
              {history.data.map((h) => (
                <tr key={h.id}>
                  <td>{dateTime(h.importedAt)}</td>
                  <td>{TITLES[h.kind].title}</td>
                  <td>{h.filename}</td>
                  <td className="num">{h.rowsOk}</td>
                  <td className="num">{h.rowsError}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="caption">Noch keine Importe.</p>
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
  const inputId = `file-${kind}`;

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0] ?? null; // erst sichern, dann Feld leeren
    e.target.value = '';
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
    <section className="axon-card" data-testid={`import-${kind}`}>
      <h4>{TITLES[kind].title}</h4>
      <p className="caption">{TITLES[kind].text}</p>
      <div className="row" style={{ gap: 8 }}>
        <a className="btn" href={`/api/import/${kind}/template`} download>
          Vorlage herunterladen
        </a>
        <input id={inputId} className="sr-only" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={onFile} />
        <label htmlFor={inputId} className="btn btn-primary" tabIndex={0} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && document.getElementById(inputId)?.click()}>
          Excel-Datei wählen …
        </label>
      </div>
      {busy && <p className="caption">Wird verarbeitet …</p>}
      {error && <div className="alert alert-error">{error}</div>}

      {preview && file && (
        <>
          <p style={{ marginTop: 12, fontSize: '0.88rem' }}>
            <b>{file.name}</b>, Blatt „{preview.sheet}“, {preview.rowCount} Zeilen
          </p>
          <h6>Spaltenzuordnung</h6>
          <div className="table-wrap mapping">
            <table className="data">
              <thead>
                <tr>
                  <th>Feld</th>
                  <th>Spalte in der Datei</th>
                  <th>Beispiel</th>
                </tr>
              </thead>
              <tbody>
                {preview.fields.map((f) => (
                  <tr key={f.key}>
                    <td>
                      {f.label} {f.required && <span className="req" title="Pflichtfeld">*</span>}
                    </td>
                    <td>
                      <select
                        aria-label={`Spalte für ${f.label}`}
                        value={mapping[f.key] ?? ''}
                        onChange={(e) => setMapping((m) => ({ ...m, [f.key]: e.target.value || null }))}
                      >
                        <option value="">— nicht vorhanden —</option>
                        {preview.headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="muted">{mapping[f.key] ? (preview.sample[0]?.[mapping[f.key]!] ?? '') : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {missing.length > 0 && <div className="alert alert-warning">Pflichtfelder ohne Spalte: {missing.map((f) => f.label).join(', ')}</div>}
          <div className="row" style={{ marginTop: 10, gap: 8 }}>
            <button className="btn btn-primary" disabled={busy || missing.length > 0} onClick={runImport}>
              {preview.rowCount} Zeilen importieren
            </button>
            <button className="btn" onClick={() => (setPreview(null), setFile(null))}>
              Abbrechen
            </button>
          </div>
        </>
      )}

      {result && (
        <>
          <div className={`alert ${result.rowsError ? 'alert-warning' : 'alert-success'}`} style={{ marginTop: 12 }}>
            {result.rowsOk} Zeilen importiert
            {result.rowsError ? `, ${result.rowsError} mit Fehlern übersprungen` : ''}
            {result.deactivated ? `, ${result.deactivated} Opportunities nicht mehr im Export` : ''}
            {result.criteria ? `, ${result.criteria} Kriterien` : ''}.
          </div>
          {result.errors.length > 0 && (
            <div className="table-wrap" style={{ maxHeight: 240, overflowY: 'auto' }}>
              <table className="data">
                <thead>
                  <tr>
                    <th>Zeile</th>
                    <th>Problem</th>
                  </tr>
                </thead>
                <tbody>
                  {result.errors.map((e, i) => (
                    <tr key={i}>
                      <td>{e.row || '–'}</td>
                      <td style={{ whiteSpace: 'normal' }}>{e.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
