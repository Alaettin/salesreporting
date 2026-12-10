// Datumslogik aus filters.py. Datumswerte sind ISO-Strings "YYYY-MM-DD" ohne Zeitzone.

export type Direction = 'letzte' | 'diese' | 'nächste';
export type Unit = 'Woche' | 'Monat' | 'Quartal' | 'Jahr';
export const DIRECTIONS: Direction[] = ['letzte', 'diese', 'nächste'];
export const UNITS: Unit[] = ['Woche', 'Monat', 'Quartal', 'Jahr'];

type D = { y: number; m: number; d: number }; // m: 1..12

export function parseIso(s: string): D {
  const [y, m, d] = s.split('-').map(Number);
  return { y, m, d };
}
export function toIso({ y, m, d }: D): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
function addDays(x: D, n: number): D {
  const t = new Date(Date.UTC(x.y, x.m - 1, x.d + n));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}
function addMonths(x: D, months: number): D {
  const idx = x.m - 1 + months;
  const y = x.y + Math.floor(idx / 12);
  const m = (((idx % 12) + 12) % 12) + 1;
  return { y, m, d: Math.min(x.d, daysInMonth(y, m)) };
}
function weekday(x: D): number {
  // Montag = 0 wie Python date.weekday()
  return (new Date(Date.UTC(x.y, x.m - 1, x.d)).getUTCDay() + 6) % 7;
}

export function todayIso(now = new Date()): string {
  return toIso({ y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() });
}

export function quarterBounds(iso: string): [string, string] {
  const t = parseIso(iso);
  const start = { y: t.y, m: Math.floor((t.m - 1) / 3) * 3 + 1, d: 1 };
  return [toIso(start), toIso(addDays(addMonths(start, 3), -1))];
}

export function resolveDateRange(direction: Direction, unit: Unit, count: number, today: string): [string, string] {
  count = Math.max(1, Math.floor(count));
  const sign = direction === 'letzte' ? -1 : direction === 'diese' ? 0 : 1;
  const t = parseIso(today);
  let start: D;
  let end: D;

  if (unit === 'Woche') {
    const s0 = addDays(t, -weekday(t));
    if (sign === 0) [start, end] = [s0, addDays(s0, 6)];
    else if (sign > 0) {
      start = addDays(s0, 7);
      end = addDays(start, 7 * count - 1);
    } else [start, end] = [addDays(s0, -7 * count), addDays(s0, -1)];
  } else if (unit === 'Monat' || unit === 'Quartal') {
    const step = unit === 'Monat' ? 1 : 3;
    const s0 = { y: t.y, m: unit === 'Monat' ? t.m : Math.floor((t.m - 1) / 3) * 3 + 1, d: 1 };
    if (sign === 0) [start, end] = [s0, addDays(addMonths(s0, step), -1)];
    else if (sign > 0) {
      start = addMonths(s0, step);
      end = addDays(addMonths(start, step * count), -1);
    } else [start, end] = [addMonths(s0, -step * count), addDays(s0, -1)];
  } else {
    if (sign === 0) [start, end] = [{ y: t.y, m: 1, d: 1 }, { y: t.y, m: 12, d: 31 }];
    else if (sign > 0) [start, end] = [{ y: t.y + 1, m: 1, d: 1 }, { y: t.y + count, m: 12, d: 31 }];
    else [start, end] = [{ y: t.y - count, m: 1, d: 1 }, { y: t.y - 1, m: 12, d: 31 }];
  }
  return [toIso(start), toIso(end)];
}
