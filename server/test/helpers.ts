import ExcelJS from 'exceljs';
import { openDb } from '../src/db/db.ts';
import { buildApp } from '../src/app.ts';

export const TODAY = '2026-08-08';

export async function xlsx(sheets: Record<string, unknown[][]>): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  for (const [name, rows] of Object.entries(sheets)) {
    const ws = wb.addWorksheet(name);
    for (const r of rows) ws.addRow(r);
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function testApp() {
  const db = openDb(':memory:');
  const app = await buildApp({ db, adminUser: 'admin', adminPassword: 'password', today: () => TODAY });
  return { db, app };
}

export async function login(app: Awaited<ReturnType<typeof testApp>>['app']): Promise<string> {
  const res = await app.inject({ method: 'POST', url: '/api/login', payload: { username: 'admin', password: 'password' } });
  if (res.statusCode !== 200) throw new Error(`Login ${res.statusCode}`);
  const c = res.cookies.find((x) => x.name === 'sr_session')!;
  return `sr_session=${c.value}`;
}

/** Multipart-Body ohne Zusatzpaket. */
export function multipart(file: Buffer, filename: string, fields: Record<string, string> = {}) {
  const boundary = '----sr' + Math.random().toString(16).slice(2);
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields)) {
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  }
  parts.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet\r\n\r\n`,
    ),
    file,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  );
  return { payload: Buffer.concat(parts), headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}
