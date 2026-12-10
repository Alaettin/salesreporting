const eur = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });

export const money = (n: number | null | undefined) => (n === null || n === undefined ? '–' : `${eur.format(n)} €`);
export const kEur = (n: number) => `${eur.format(Math.round(n / 1000))} T€`;
export const pct = (n: number | null | undefined, digits = 0) =>
  n === null || n === undefined ? '–' : `${n.toLocaleString('de-DE', { maximumFractionDigits: digits })} %`;

export function date(iso: string | null | undefined): string {
  if (!iso) return '–';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}.${m}.${y}`;
}

export function dateTime(iso: string): string {
  const t = new Date(iso);
  return t.toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
}
