export interface EditionForm {
  title: string; starts_on: string; ends_on: string; location: string; address: string;
  capacity: number; price_regular: number; price_reduced: number | null; reduced_label: string;
  returning_deadline: string | null; cancel_fee_after: string | null;
  bank_recipient: string; bank_iban: string; payment_reference_pattern: string;
  reminder_days_before: number; info_md: string; faq_md: string;
}

const isDate = (s: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
const nonNegInt = (n: number) => Number.isInteger(n) && n >= 0;
const nonNeg = (n: number) => Number.isFinite(n) && n >= 0;

export function normalizeIban(s: string): string {
  return s.replace(/\s+/g, '').toUpperCase().replace(/(.{4})(?=.)/g, '$1 ');
}

export function validateEdition(f: EditionForm): Record<string, string> {
  const e: Record<string, string> = {};
  if (!f.title.trim()) e.title = 'Bitte einen Titel eintragen';
  if (!isDate(f.starts_on)) e.starts_on = 'Bitte Startdatum wählen';
  if (!isDate(f.ends_on)) e.ends_on = 'Bitte Enddatum wählen';
  else if (isDate(f.starts_on) && f.ends_on < f.starts_on) e.ends_on = 'Ende liegt vor dem Start';
  if (!nonNegInt(f.capacity)) e.capacity = 'Ganze Zahl ab 0';
  if (!nonNeg(f.price_regular)) e.price_regular = 'Betrag ab 0';
  if (f.price_reduced !== null) {
    if (!nonNeg(f.price_reduced)) e.price_reduced = 'Betrag ab 0';
    if (!f.reduced_label.trim()) e.reduced_label = 'Für wen gilt die Ermäßigung?';
  }
  if (!nonNegInt(f.reminder_days_before)) e.reminder_days_before = 'Ganze Zahl ab 0';
  const iban = f.bank_iban.replace(/\s+/g, '').toUpperCase();
  if (iban && !/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) e.bank_iban = 'Das sieht nicht nach einer IBAN aus';
  return e;
}
