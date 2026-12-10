// Rundgang durch die laufende App mit leerer Datenbank.
// Aufruf: node e2e/rundgang.mjs [BASIS-URL] [SCREENSHOT-ORDNER]
// Optional CHROMIUM_PATH, falls die zu Playwright passende Chromium-Version fehlt.
import { chromium } from 'playwright';
import ExcelJS from 'exceljs';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.argv[2] ?? 'http://127.0.0.1:3210';
const SHOTS = process.argv[3] ?? 'test-results';
mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && !m.text().includes('401') && errors.push(m.text()));
const shot = (name) => page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true });
const step = (t) => console.log(`• ${t}`);
// Navigation wechselt per Router-Transition; das Radio springt erst danach um, deshalb klicken und warten statt check().
const nav = async (label) => {
  const radio = page.getByRole('radiogroup', { name: 'Navigation' }).getByRole('radio', { name: label, exact: true });
  await radio.click();
  await page.waitForFunction((el) => el.checked, await radio.elementHandle());
};
const funnelSum = () => page.evaluate(() => { const el = [...document.querySelectorAll('.js-plotly-plot')].find((e) => e._fullData?.[0]?.type === 'funnel'); return el ? el._fullData[0].x.reduce((a, b) => a + b, 0) : null; });

try {
  step('Login: falsches Passwort');
  await page.goto(BASE);
  await page.getByLabel('Benutzername').fill('admin');
  await page.getByLabel('Passwort').fill('falsch');
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await page.getByRole('alert').filter({ hasText: 'falsch' }).waitFor();
  await shot('01-login-fehler');

  step('Login: richtig');
  await page.getByLabel('Passwort').fill('password');
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await page.getByText('Noch keine Daten').waitFor();

  step('Demo-Daten laden');
  await nav('Import');
  await page.getByRole('button', { name: 'Demo-Daten laden' }).click();
  await page.getByRole('button', { name: 'Demo-Daten laden' }).waitFor({ state: 'detached' });
  await page.getByRole('cell', { name: 'demo-scorecards.xlsx' }).waitFor();

  step('Überblick');
  await nav('Überblick');
  await page.getByRole('heading', { name: 'Management Dashboard' }).waitFor();
  await page.locator('.st-metric-value').first().waitFor();
  assert.equal(await page.locator('.st-metric-value').first().textContent(), '20');
  const focusHeading = await page.getByRole('heading', { name: /Focus Opportunities/ }).textContent();
  assert.match(focusHeading, /\(\d+\)/);
  await page.locator('.js-plotly-plot').nth(2).waitFor();
  await shot('02-ueberblick');

  step('Multiselect filtert und lässt sich leeren');
  await page.getByRole('combobox', { name: 'Responsible' }).click();
  await page.getByRole('listbox').getByRole('option').first().click();
  await page.keyboard.press('Escape');
  const filtered = Number(await page.locator('.st-metric-value').first().textContent());
  assert.ok(filtered < 20, `gefiltert ${filtered} < 20`);
  await page.getByRole('button', { name: 'Alle entfernen' }).click();
  await page.locator('.st-metric-value').first().filter({ hasText: /^20$/ }).waitFor();

  step('Tabellenzeile öffnet Detail');
  const row = page.locator('tr.clickable').first();
  const account = (await row.locator('td').first().textContent()).trim();
  await row.click();
  await page.waitForURL(/\/opportunity\//);
  await page.getByRole('heading', { name: 'Opportunity Detail' }).waitFor();
  assert.equal((await page.locator('.st-metric-value').first().textContent()).trim(), account);

  step('Stern setzen bleibt nach Neuladen');
  const star = page.getByRole('button', { name: /strategisch wichtig/ });
  const before = await star.textContent();
  await star.click();
  await page.waitForFunction((b) => !document.body.innerText.includes(b), before);
  await page.reload();
  await page.getByRole('heading', { name: 'Opportunity Detail' }).waitFor();
  const after = await page.getByRole('button', { name: /strategisch wichtig/ }).textContent();
  assert.notEqual(after, before);

  step('Detail mit Verlauf');
  const sel = page.getByLabel('Opportunity auswählen');
  const options = await sel.locator('option').allTextContents();
  // Demo-Opportunity 8 (Index 7) hat vier Stände und Kriterien
  const withHistory = options.find((t) => t.includes('-1-8_'));
  await sel.selectOption({ label: withHistory });
  await page.getByText('Veränderung gegenüber der Vorversion').waitFor();
  await page.getByRole('cell', { name: 'Champion vorhanden?' }).waitFor();
  await page.waitForTimeout(500);
  await shot('03-detail');

  step('Schwellenwert als Standard speichern');
  await page.getByLabel(/Ab wieviel %/).fill('60');
  await page.getByRole('button', { name: 'Als Default speichern' }).nth(1).click();
  await page.getByText('Als Default gespeichert.').waitFor();
  await page.reload();
  await page.locator('.st-slider-value').filter({ hasText: /^60$/ }).waitFor();

  step('Management-Überblick');
  await nav('Management-Überblick');
  await page.getByRole('heading', { name: 'Pipeline nach Sales Stage' }).waitFor();
  const merged = await page.locator('h5').count();
  await page.getByText('Alle 6 Sales Stages einzeln').click();
  const full = await page.locator('h5').count();
  assert.ok(full > merged, `einzeln ${full} > zusammengefasst ${merged}`);
  await page.locator('.js-plotly-plot').first().waitFor();
  const crm = await funnelSum();
  await page.getByRole('radio', { name: /MEDDPICC-gefiltert/ }).click();
  await page.waitForFunction((c) => { const el = [...document.querySelectorAll('.js-plotly-plot')].find((e) => e._fullData?.[0]?.type === 'funnel'); return el && el._fullData[0].x.reduce((a, b) => a + b, 0) !== c; }, crm);
  assert.notEqual(await funnelSum(), crm);
  await shot('04-management');

  step('Matching: Zuordnung bestätigen');
  await nav('Scorecards & Matching');
  await page.getByRole('heading', { name: 'Matching-Probleme' }).waitFor();
  const cases = page.locator('[data-testid="match-case"]');
  assert.equal(await cases.count(), 2);
  const card = cases.filter({ hasText: 'Tellner Antrieb Retrofit 2026' });
  await card.getByText('Manuell zuordnen').click();
  await shot('05-scorecards');
  await card.getByRole('button', { name: 'Zuordnung bestätigen' }).click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="match-case"]').length === 1);

  step('Import einer unbekannten Scorecard');
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Bewertungen');
  ws.addRow(['Name', 'Kunde', 'Bewertet am', 'Metrics', 'Economic Buyer', 'Decision Criteria', 'Decision Process', 'Paperwork', 'Implicate the Pain', 'Champion', 'Competition']);
  ws.addRow(['Völlig neues Vorhaben', 'Unbekannt GmbH', '01.12.2026', 1, 1, 1, 1, 1, 1, 1, 1]);
  ws.addRow(['Kaputte Zeile', 'Unbekannt GmbH', 'gestern', 9, 1, 1, 1, 1, 1, 1, 1]);
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  await nav('Import');
  await page.locator('#file-scorecards').setInputFiles({ name: 'bewertungen.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: buf });
  await page.getByText('Spaltenzuordnung').waitFor();
  assert.equal(await page.getByLabel('Spalte für Opportunity').inputValue(), 'Name');
  assert.equal(await page.getByLabel('Spalte für Datum').inputValue(), 'Bewertet am');
  await shot('06-import-zuordnung');
  await page.getByRole('button', { name: /Zeilen importieren/ }).click();
  await page.getByText('1 Zeilen importiert, 1 mit Fehlern übersprungen').waitFor();
  await page.getByRole('cell', { name: /kein Datum/ }).waitFor();
  await shot('07-import-ergebnis');
  await nav('Scorecards & Matching');
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="match-case"]').length === 2);
  await page.getByText('Völlig neues Vorhaben').waitFor();

  step('Abmelden');
  await page.getByRole('button', { name: 'Abmelden' }).click();
  await page.getByRole('button', { name: 'Anmelden' }).waitFor();
  await page.goto(`${BASE}/management`);
  await page.getByRole('button', { name: 'Anmelden' }).waitFor();

  assert.deepEqual(errors, [], 'Fehler in der Browser-Konsole');
  console.log('Rundgang grün.');
} catch (e) {
  await shot('fehler').catch(() => {});
  console.error('Rundgang rot:', e.message);
  if (errors.length) console.error('Konsole:', errors);
  process.exitCode = 1;
} finally {
  await browser.close();
}
