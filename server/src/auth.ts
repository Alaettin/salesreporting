import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { DB } from './db/db.ts';

export const COOKIE = 'sr_session';
const TTL_MS = 12 * 60 * 60 * 1000;

const digest = (s: string) => createHash('sha256').update(s, 'utf8').digest();
const same = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

export interface AuthConfig {
  adminUser: string;
  adminPassword: string;
}

function currentSession(db: DB, req: FastifyRequest): string | null {
  const id = req.cookies[COOKIE];
  if (!id) return null;
  const row = db.prepare('SELECT expires_at FROM sessions WHERE id = ?').get(id) as { expires_at: number } | undefined;
  if (!row || row.expires_at < Date.now()) return null;
  return id;
}

export function registerAuth(app: FastifyInstance, db: DB, cfg: AuthConfig): void {
  // Alles unter /api außer dem Login verlangt eine gültige Sitzung.
  app.addHook('onRequest', async (req: FastifyRequest, reply: FastifyReply) => {
    const path = req.url.split('?')[0];
    if (!path.startsWith('/api/') || path === '/api/login') return;
    if (!currentSession(db, req)) return reply.code(401).send({ error: 'Nicht angemeldet' });
  });

  app.post(
    '/api/login',
    {
      config: { rateLimit: { max: 10, timeWindow: '15 minutes', hook: 'preHandler' } },
      schema: {
        body: {
          type: 'object',
          required: ['username', 'password'],
          properties: { username: { type: 'string', maxLength: 200 }, password: { type: 'string', maxLength: 200 } },
        },
      },
    },
    async (req, reply) => {
      const { username, password } = req.body as { username: string; password: string };
      // Beide Vergleiche laufen immer, damit die Antwortzeit nichts über den Benutzernamen verrät.
      const okUser = same(username, cfg.adminUser);
      const okPass = same(password, cfg.adminPassword);
      if (!(okUser && okPass)) return reply.code(401).send({ error: 'Benutzername oder Passwort falsch' });

      db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
      const id = randomBytes(32).toString('hex');
      db.prepare('INSERT INTO sessions (id, expires_at) VALUES (?, ?)').run(id, Date.now() + TTL_MS);
      reply.setCookie(COOKIE, id, {
        path: '/',
        httpOnly: true,
        sameSite: 'lax',
        secure: req.protocol === 'https',
        maxAge: TTL_MS / 1000,
      });
      return { user: cfg.adminUser };
    },
  );

  app.post('/api/logout', async (req, reply) => {
    const id = req.cookies[COOKIE];
    if (id) db.prepare('DELETE FROM sessions WHERE id = ?').run(id);
    reply.clearCookie(COOKIE, { path: '/' });
    return { ok: true };
  });

  app.get('/api/me', async () => ({ user: cfg.adminUser }));
}
