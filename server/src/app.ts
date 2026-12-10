import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import { registerAuth } from './auth.ts';
import { getSetting, setSetting, type DB } from './db/db.ts';
import { quarterBounds, todayIso, DIRECTIONS, UNITS } from './domain/dates.ts';
import { DEFAULT_FILTERS, type FilterDefaults } from './domain/types.ts';
import { getOpportunity, listOpportunities, setStrategic } from './opportunities.ts';
import { assignManually } from './matching/matching.ts';
import { IMPORT_KINDS, type ImportKind } from './import/fields.ts';
import { buildTemplate, preview, runImport } from './import/run.ts';
import type { Mapping } from './import/xlsx.ts';
import { isEmpty, loadDemo } from './demo.ts';

export interface AppConfig {
  db: DB;
  adminUser: string;
  adminPassword: string;
  today?: () => string;
  webDist?: string;
  logger?: boolean;
}

const MAX_UPLOAD = 20 * 1024 * 1024;

export async function buildApp(cfg: AppConfig): Promise<FastifyInstance> {
  const { db } = cfg;
  const today = cfg.today ?? (() => todayIso());
  const app = Fastify({ logger: cfg.logger ?? false, trustProxy: true });

  await app.register(cookie);
  await app.register(rateLimit, { global: false, hook: 'preHandler' });
  await app.register(multipart, { limits: { fileSize: MAX_UPLOAD, files: 1, fields: 5 } });

  registerAuth(app, db, cfg);

  app.setErrorHandler((err: Error & { statusCode?: number }, _req, reply) => {
    const code = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
    if (code >= 500) app.log.error(err);
    reply.code(code).send({ error: code >= 500 ? 'Interner Fehler' : err.message });
  });

  // ---------- Opportunities ----------
  app.get('/api/opportunities', async () => {
    const t = today();
    return { today: t, quarter: quarterBounds(t), opportunities: listOpportunities(db, t) };
  });

  app.get('/api/opportunities/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const opp = getOpportunity(db, id, today());
    if (!opp) return reply.code(404).send({ error: 'Opportunity nicht gefunden' });
    return opp;
  });

  app.put(
    '/api/opportunities/:id/strategic',
    { schema: { body: { type: 'object', required: ['value'], properties: { value: { type: 'boolean' } } } } },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const { value } = req.body as { value: boolean };
      if (!setStrategic(db, id, value)) return reply.code(404).send({ error: 'Opportunity nicht gefunden' });
      return { ok: true };
    },
  );

  // ---------- Filter-Standards ----------
  app.get('/api/settings/filters', async () => getSetting<FilterDefaults>(db, 'filters', DEFAULT_FILTERS));

  app.put(
    '/api/settings/filters',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          properties: {
            direction: { type: 'string', enum: DIRECTIONS },
            unit: { type: 'string', enum: UNITS },
            count: { type: 'integer', minimum: 1, maximum: 12 },
            threshold: { type: 'integer', minimum: 0, maximum: 100 },
          },
        },
      },
    },
    async (req) => {
      const next = { ...getSetting<FilterDefaults>(db, 'filters', DEFAULT_FILTERS), ...(req.body as Partial<FilterDefaults>) };
      setSetting(db, 'filters', next);
      return next;
    },
  );

  // ---------- Matching ----------
  app.post(
    '/api/matching/assign',
    {
      schema: {
        body: {
          type: 'object',
          required: ['rawName', 'accountName', 'optyId'],
          properties: { rawName: { type: 'string' }, accountName: { type: 'string' }, optyId: { type: 'string' } },
        },
      },
    },
    async (req, reply) => {
      const { rawName, accountName, optyId } = req.body as { rawName: string; accountName: string; optyId: string };
      if (!assignManually(db, rawName, accountName, optyId)) return reply.code(404).send({ error: 'Opportunity nicht gefunden' });
      return { ok: true };
    },
  );

  // ---------- Import ----------
  const kindOf = (raw: string): ImportKind => {
    if (!IMPORT_KINDS.includes(raw as ImportKind)) throw Object.assign(new Error('Unbekannte Importart'), { statusCode: 404 });
    return raw as ImportKind;
  };

  async function readUpload(req: import('fastify').FastifyRequest): Promise<{ buf: Buffer; filename: string; fields: Record<string, string> }> {
    let buf: Buffer | null = null;
    let filename = '';
    const fields: Record<string, string> = {};
    for await (const part of req.parts()) {
      if (part.type === 'file') {
        buf = await part.toBuffer();
        filename = part.filename;
      } else fields[part.fieldname] = String(part.value);
    }
    if (!buf) throw Object.assign(new Error('Keine Datei hochgeladen'), { statusCode: 400 });
    return { buf, filename, fields };
  }

  const badRequest = (e: unknown) => Object.assign(e instanceof Error ? e : new Error(String(e)), { statusCode: 400 });

  app.get('/api/import/:kind/template', async (req, reply) => {
    const kind = kindOf((req.params as { kind: string }).kind);
    const buf = await buildTemplate(kind);
    reply
      .header('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .header('content-disposition', `attachment; filename="vorlage-${kind}.xlsx"`);
    return buf;
  });

  app.post('/api/import/:kind/preview', async (req) => {
    const kind = kindOf((req.params as { kind: string }).kind);
    const { buf } = await readUpload(req);
    try {
      return await preview(db, kind, buf);
    } catch (e) {
      throw badRequest(e);
    }
  });

  app.post('/api/import/:kind', async (req) => {
    const kind = kindOf((req.params as { kind: string }).kind);
    const { buf, filename, fields } = await readUpload(req);
    let mapping: Mapping;
    try {
      mapping = JSON.parse(fields.mapping ?? '{}') as Mapping;
    } catch {
      throw badRequest(new Error('Zuordnung ist kein gültiges JSON'));
    }
    try {
      return await runImport(db, kind, buf, filename, mapping);
    } catch (e) {
      throw badRequest(e);
    }
  });

  app.get('/api/imports', async () =>
    db.prepare('SELECT id, kind, filename, imported_at AS importedAt, rows_ok AS rowsOk, rows_error AS rowsError FROM imports ORDER BY id DESC LIMIT 50').all(),
  );

  // ---------- Demo ----------
  app.get('/api/demo', async () => ({ empty: isEmpty(db) }));
  app.post('/api/demo', async (_req, reply) => {
    if (!isEmpty(db)) return reply.code(409).send({ error: 'Es sind bereits Daten vorhanden' });
    await loadDemo(db, today());
    return { ok: true };
  });

  // ---------- Oberfläche ----------
  if (cfg.webDist && existsSync(cfg.webDist)) {
    await app.register(fastifyStatic, { root: cfg.webDist, wildcard: false });
    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api/')) return reply.sendFile('index.html');
      return reply.code(404).send({ error: 'Nicht gefunden' });
    });
  }

  return app;
}
