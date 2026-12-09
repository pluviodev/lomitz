import type { CustomQuestion, EditionCore, FormConfig, PriceCategory, QuestionType } from './types.ts';

export interface Question extends CustomQuestion { key: string }
export type Answers = Record<string, string | boolean>;

export function buildQuestions(cfg: FormConfig, e: Pick<EditionCore, 'price_reduced' | 'reduced_label'>): Question[] {
  const qs: Question[] = [];
  const f = cfg.fixed;
  if (f.cooking) qs.push({ key: 'cooking', id: 'cooking', label: 'Ich helfe beim Kochen mit', type: 'bool' });
  if (f.children) qs.push({
    key: 'children', id: 'children', label: 'Kinder, die mitkommen', type: 'choice',
    options: ['keins', '1', '2', '3', 'Sonstiges'], required: true,
  });
  if (f.reduced && e.price_reduced !== null) qs.push({
    key: 'reduced', id: 'reduced', label: `Ermäßigter Beitrag (${e.reduced_label || 'ermäßigt'})`, type: 'bool',
  });
  if (f.notes) qs.push({ key: 'notes', id: 'notes', label: 'Anmerkungen (z. B. Unverträglichkeiten)', type: 'text' });
  for (const c of cfg.custom) qs.push({ ...c, key: `custom_${c.id}` });
  return qs;
}

export function validateAnswers(qs: Question[], raw: Record<string, unknown>): { answers: Answers; errors: Record<string, string> } {
  const answers: Answers = {};
  const errors: Record<string, string> = {};
  for (const q of qs) {
    const v = raw[q.key];
    if (q.type === 'bool') {
      answers[q.key] = v === true || v === 'true' || v === 'ja';
    } else if (q.type === 'choice') {
      if (typeof v === 'string' && (q.options ?? []).includes(v)) answers[q.key] = v;
      else if (q.required) errors[q.key] = 'Bitte auswählen';
    } else {
      const s = typeof v === 'string' ? v.trim().slice(0, 1000) : '';
      if (s) answers[q.key] = s;
      else if (q.required) errors[q.key] = 'Bitte ausfüllen';
    }
  }
  return { answers, errors };
}

export function priceCategoryFrom(a: Answers): PriceCategory {
  return a.reduced === true ? 'reduced' : 'regular';
}

export function parseOptions(text: string): string[] {
  return [...new Set(text.split(/[,\n]/).map((s) => s.trim()).filter(Boolean))];
}

export function makeQuestion(
  id: string, label: string, type: QuestionType, optionsText: string, required: boolean,
): { question?: CustomQuestion; error?: string } {
  const l = label.trim();
  if (!l) return { error: 'Bitte eine Frage eintragen' };
  if (type !== 'choice') return { question: { id, label: l, type, required } };
  const options = parseOptions(optionsText);
  if (options.length < 2) return { error: 'Mindestens zwei Optionen angeben' };
  return { question: { id, label: l, type, options, required } };
}
