import type { EditionCore, PriceCategory } from './types.ts';
import { renderTemplate } from './template.ts';

export function amountFor(cat: PriceCategory, e: Pick<EditionCore, 'price_regular' | 'price_reduced'>): number {
  return cat === 'reduced' && e.price_reduced !== null ? Number(e.price_reduced) : Number(e.price_regular);
}

export function formatEuro(n: number): string {
  const whole = Number.isInteger(n);
  return new Intl.NumberFormat('de-DE', {
    style: 'currency', currency: 'EUR',
    minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2,
  }).format(n);
}

export function paymentReference(pattern: string, name: string, e: Pick<EditionCore, 'starts_on' | 'title'>): string {
  return renderTemplate(pattern, { jahr: e.starts_on.slice(0, 4), name, titel: e.title });
}
