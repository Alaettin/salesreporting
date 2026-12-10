import { describe, expect, it } from 'vitest';
import { login, multipart, testApp, xlsx } from './helpers.ts';
import { buildTemplate } from '../src/import/run.ts';

describe('Login', () => {
  it('ohne Sitzung ist jede API gesperrt', async () => {
    const { app } = await testApp();
    for (const url of ['/api/me', '/api/opportunities', '/api/settings/filters', '/api/imports', '/api/import/crm/template', '/api/demo']) {
      const res = await app.inject({ url });
      expect(res.statusCode, url).toBe(401);
    }
    expect((await app.inject({ method: 'POST', url: '/api/demo' })).statusCode).toBe(401);
  });

  it('falsches Passwort oder falscher Benutzer ergibt 401 ohne Cookie', async () => {
    const { app } = await testApp();
    for (const payload of [{ username: 'admin', password: 'falsch' }, { username: 'root', password: 'password' }]) {
      const res = await app.inject({ method: 'POST', url: '/api/login', payload });
      expect(res.statusCode).toBe(401);
      expect(res.cookies).toHaveLength(0);
    }
  });

  it('richtige Daten öffnen die API, Cookie ist httpOnly und über HTTP nicht secure', async () => {
    const { app } = await testApp();
    const res = await app.inject({ method: 'POST', url: '/api/login', payload: { username: 'admin', password: 'password' } });
    expect(res.statusCode).toBe(200);
    const c = res.cookies[0];
    expect(c).toMatchObject({ name: 'sr_session', httpOnly: true, sameSite: 'Lax' });
    expect(c.secure).toBeFalsy();
    const me = await app.inject({ url: '/api/me', headers: { cookie: `sr_session=${c.value}` } });
    expect(me.json()).toEqual({ user: 'admin' });
  });

  it('Logout macht die Sitzung ungültig', async () => {
    const { app } = await testApp();
    const cookie = await login(app);
    await app.inject({ method: 'POST', url: '/api/logout', headers: { cookie } });
    expect((await app.inject({ url: '/api/me', headers: { cookie } })).statusCode).toBe(401);
  });

  it('abgelaufene Sitzung ist ungültig', async () => {
    const { app, db } = await testApp();
    const cookie = await login(app);
    db.prepare('UPDATE sessions SET expires_at = 0').run();
    expect((await app.inject({ url: '/api/me', headers: { cookie } })).statusCode).toBe(401);
  });

  it('Rate-Limit nach 10 Versuchen', async () => {
    const { app } = await testApp();
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) {
      codes.push((await app.inject({ method: 'POST', url: '/api/login', payload: { username: 'admin', password: 'x' } })).statusCode);
    }
    expect(codes.slice(0, 10).every((c) => c === 401)).toBe(true);
    expect(codes.slice(10)).toEqual([429, 429]);
  });
});

describe('Ablauf über die API', () => {
  it('Demo laden, Stern setzen, Filter speichern, Matching zuordnen', async () => {
    const { app } = await testApp();
    const cookie = await login(app);
    const h = { cookie };

    expect((await app.inject({ url: '/api/demo', headers: h })).json()).toEqual({ empty: true });
    expect((await app.inject({ method: 'POST', url: '/api/demo', headers: h })).statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: '/api/demo', headers: h })).statusCode).toBe(409);

    const data = (await app.inject({ url: '/api/opportunities', headers: h })).json();
    expect(data.quarter).toEqual(['2026-07-01', '2026-09-30']);
    const first = data.opportunities.find((o: { optyId: string | null; strategicallyImportant: boolean }) => o.optyId && !o.strategicallyImportant);

    const put = await app.inject({ method: 'PUT', url: `/api/opportunities/${first.optyId}/strategic`, headers: h, payload: { value: true } });
    expect(put.statusCode).toBe(200);
    const detail = (await app.inject({ url: `/api/opportunities/${first.optyId}`, headers: h })).json();
    expect(detail.strategicallyImportant).toBe(true);
    expect((await app.inject({ url: '/api/opportunities/gibtsnicht', headers: h })).statusCode).toBe(404);

    const f = await app.inject({ method: 'PUT', url: '/api/settings/filters', headers: h, payload: { unit: 'Monat', threshold: 60 } });
    expect(f.json()).toEqual({ direction: 'diese', unit: 'Monat', count: 1, threshold: 60 });
    expect((await app.inject({ method: 'PUT', url: '/api/settings/filters', headers: h, payload: { threshold: 200 } })).statusCode).toBe(400);

    const open = data.opportunities.filter((o: { optyId: string | null }) => !o.optyId);
    const tellner = open.find((o: { rawName: string }) => o.rawName.startsWith('Tellner'));
    const assign = await app.inject({
      method: 'POST', url: '/api/matching/assign', headers: h,
      payload: { rawName: tellner.rawName, accountName: tellner.accountName, optyId: tellner.candidates[0].optyId },
    });
    expect(assign.statusCode).toBe(200);
    const after = (await app.inject({ url: '/api/opportunities', headers: h })).json();
    expect(after.opportunities.filter((o: { optyId: string | null }) => !o.optyId)).toHaveLength(1);
  });

  it('Import per Upload: Vorschau, Import, Zuordnung wird gemerkt', async () => {
    const { app } = await testApp();
    const cookie = await login(app);
    const file = await xlsx({ Export: [['Opportunity ID', 'Name', 'Kunde', 'Abschlussdatum', 'Prob', 'Umsatz', 'Zusatz'], ['1-X', 'X-1', 'Xenon', '01.09.2026', '60 %', '12.500', 'egal']] });

    const pv = await app.inject({ method: 'POST', url: '/api/import/crm/preview', ...withCookie(multipart(file, 'export.xlsx'), cookie) });
    expect(pv.statusCode).toBe(200);
    const p = pv.json();
    expect(p.mapping).toMatchObject({ optyId: 'Opportunity ID', optyName: 'Name', accountName: 'Kunde', closeDate: 'Abschlussdatum', probability: 'Prob', revenue: 'Umsatz' });
    expect(p.sample[0].Zusatz).toBe('egal');

    const imp = await app.inject({ method: 'POST', url: '/api/import/crm', ...withCookie(multipart(file, 'export.xlsx', { mapping: JSON.stringify(p.mapping) }), cookie) });
    expect(imp.json()).toMatchObject({ rowsOk: 1, rowsError: 0 });
    const o = (await app.inject({ url: '/api/opportunities/1-X', headers: { cookie } })).json();
    expect(o).toMatchObject({ probability: 60, revenue: 12500, expectedRevenue: 7500, closeDate: '2026-09-01', isFocusQuarter: true });

    const hist = (await app.inject({ url: '/api/imports', headers: { cookie } })).json();
    expect(hist[0]).toMatchObject({ kind: 'crm', filename: 'export.xlsx', rowsOk: 1 });
  });

  it('kaputte Datei und fehlende Datei ergeben 400 mit Meldung', async () => {
    const { app } = await testApp();
    const cookie = await login(app);
    const bad = await app.inject({ method: 'POST', url: '/api/import/crm/preview', ...withCookie(multipart(Buffer.from('kein excel'), 'x.xlsx'), cookie) });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toContain('Excel');
    expect((await app.inject({ method: 'POST', url: '/api/import/nix/preview', ...withCookie(multipart(Buffer.from(''), 'x.xlsx'), cookie) })).statusCode).toBe(404);
  });

  it('Vorlage herunterladen', async () => {
    const { app } = await testApp();
    const cookie = await login(app);
    const res = await app.inject({ url: '/api/import/scorecards/template', headers: { cookie } });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-disposition']).toContain('vorlage-scorecards.xlsx');
    expect(res.rawPayload.subarray(0, 2).toString()).toBe('PK');
    expect(res.rawPayload.length).toBeGreaterThan(1000);
    void buildTemplate;
  });
});

function withCookie(m: { payload: Buffer; headers: Record<string, string> }, cookie: string) {
  return { payload: m.payload, headers: { ...m.headers, cookie } };
}
