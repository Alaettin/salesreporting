import { StrictMode, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import '@fontsource/source-sans-3/400.css';
import '@fontsource/source-sans-3/600.css';
import '@fontsource/source-sans-3/700.css';
import '@fontsource/source-sans-3/800.css';
import '@fontsource/raleway/600.css';
import '@fontsource/raleway/700.css';
import '@fontsource/raleway/800.css';
import './theme.css';
import { api, ApiError, queryClient, useFilterDefaults } from './api.ts';
import { FilterProvider } from './state.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { Alert, Button, Caption } from './components/ui.tsx';
import { Overview } from './pages/Overview.tsx';
import { Management } from './pages/Management.tsx';
import { Detail } from './pages/Detail.tsx';
import { Scorecards } from './pages/Scorecards.tsx';
import { ImportPage } from './pages/Import.tsx';

function Login() {
  const [username, setUser] = useState('');
  const [password, setPass] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const me = await api<{ user: string }>('/api/login', { method: 'POST', json: { username, password } });
      queryClient.setQueryData(['me'], me);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 429 ? 'Zu viele Versuche. Bitte in 15 Minuten erneut versuchen.' : err instanceof Error ? err.message : 'Anmeldung fehlgeschlagen');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-page">
      <h1>📊 AXON Sales Pipeline</h1>
      <Caption>Bitte anmelden.</Caption>
      <form className="st-form st-block" onSubmit={submit}>
        <div className="st-widget">
          <label className="st-label" htmlFor="user">
            Benutzername
          </label>
          <input className="st-input" id="user" type="text" autoComplete="username" autoFocus value={username} onChange={(e) => setUser(e.target.value)} required />
        </div>
        <div className="st-widget">
          <label className="st-label" htmlFor="pass">
            Passwort
          </label>
          <input className="st-input" id="pass" type="password" autoComplete="current-password" value={password} onChange={(e) => setPass(e.target.value)} required />
        </div>
        <div>
          <Button type="submit" disabled={busy}>
            Anmelden
          </Button>
        </div>
        {error && <Alert kind="error">{error}</Alert>}
      </form>
    </div>
  );
}

function Shell() {
  const defaults = useFilterDefaults();
  if (!defaults.data) return null;
  return (
    <FilterProvider defaults={defaults.data}>
      <div className="layout">
        <Sidebar />
        <main className="main">
          <Routes>
            <Route path="/" element={<Overview />} />
            <Route path="/management" element={<Management />} />
            <Route path="/opportunity" element={<Detail />} />
            <Route path="/opportunity/:id" element={<Detail />} />
            <Route path="/scorecards" element={<Scorecards />} />
            <Route path="/import" element={<ImportPage />} />
            <Route path="*" element={<h1>Seite nicht gefunden</h1>} />
          </Routes>
        </main>
      </div>
    </FilterProvider>
  );
}

function App() {
  const me = useQuery({
    queryKey: ['me'],
    queryFn: () => api<{ user: string }>('/api/me').catch((e) => (e instanceof ApiError && e.status === 401 ? null : Promise.reject(e))),
  });
  if (me.isLoading) return null;
  if (me.error) return <p style={{ padding: 40 }}>Server nicht erreichbar: {me.error.message}</p>;
  return me.data ? <Shell /> : <Login />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
