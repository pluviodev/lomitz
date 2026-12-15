import type { EditionCore, MailKind, MailTemplate } from './types.ts';
import { formatDateRange } from './dates.ts';
import { formatEuro, paymentReference } from './money.ts';
import { renderTemplate } from './template.ts';

const GRUSS = '\n\nBis bald!\nDie Lomitz-Orga';

export const DEFAULT_MAILS: Record<MailKind, MailTemplate> = {
  registered: {
    subject: 'Anmeldung eingegangen – {titel}',
    body:
      'Moin {name},\n\ndanke für deine Vorab-Anmeldung zu {titel} ({zeitraum}) – damit wissen wir schon mal, mit wie vielen wir rechnen können.\n\n' +
      'Verbindlich anmelden kannst du dich im Portal: {freischaltung}. Dann gilt: Wer zuerst kommt, bekommt einen Platz.\n\n' +
      'Hier kommst du in dein Lomitz-Portal (der Link gilt eine Stunde, danach auf der Seite einfach einen neuen anfordern):\n' +
      '{login_link}' + GRUSS,
  },
  open: {
    subject: 'Jetzt verbindlich anmelden – {titel}',
    body:
      'Moin {name},\n\nab sofort kannst du dich verbindlich für {titel} ({zeitraum}) anmelden.\n' +
      'Wer zuerst kommt, bekommt einen Platz – also schnell ins Portal und auf „Ich bin wirklich dabei“ tippen:\n' +
      '{portal_link}' + GRUSS,
  },
  reserved: {
    subject: 'Dein Platz ist reserviert – {titel}',
    body:
      'Moin {name},\n\nfür dich ist ein Platz bei {titel} ({zeitraum}) reserviert!\n\n' +
      'Bitte trag bis {frist} im Portal deine Eckdaten ein: An- und Abreise, deine Dienste und mindestens ein Spiel, ' +
      'das du mitbringst. Sonst verfällt der Platz und geht an die nächste Person auf der Warteliste.\n\n' +
      '{portal_link}' + GRUSS,
  },
  confirmed: {
    subject: 'Du bist dabei – {titel}',
    body:
      'Moin {name},\n\ndu bist dabei bei {titel} ({zeitraum})!\n\n' +
      'Bitte überweise {betrag} an:\n{empfaenger}\nIBAN: {iban}\nVerwendungszweck: {verwendungszweck}\n\n' +
      'Alles Weitere findest du im Portal: {portal_link}' + GRUSS,
  },
  waitlist: {
    subject: 'Warteliste – {titel}',
    body:
      'Moin {name},\n\nfür {titel} ({zeitraum}) sind gerade alle Plätze vergeben – du stehst auf der Warteliste.\n' +
      'Sobald ein Platz frei wird, rückst du nach und bekommst eine Mail.\n\n' +
      'Portal: {portal_link}' + GRUSS,
  },
  expired: {
    subject: 'Dein reservierter Platz ist verfallen – {titel}',
    body:
      'Moin {name},\n\nleider sind deine Eckdaten für {titel} nicht rechtzeitig eingegangen – der reservierte Platz ' +
      'ist deshalb an die nächste Person auf der Warteliste gegangen.\n' +
      'Wenn du trotzdem noch mitkommen möchtest, melde dich bitte bei der Orga.' + GRUSS,
  },
  reminder: {
    subject: 'Bald geht’s los – {titel}',
    body:
      'Moin {name},\n\nbald ist es so weit: {titel} ({zeitraum}) in {ort}.\n\n' +
      'Ablaufplan, Infos zur Anreise und alle Spiele findest du im Portal: {portal_link}\n' +
      'Pack deine Spiele ein!' + GRUSS,
  },
};

type MailEdition = Pick<EditionCore, 'title' | 'location' | 'address' | 'starts_on' | 'ends_on' | 'bank_recipient' | 'bank_iban' | 'payment_reference_pattern' | 'price_regular'>;

export function mailVars(
  e: MailEdition,
  o: { name: string; amount?: number; loginLink?: string; portalLink: string; deadline?: string; opening?: string },
): Record<string, string> {
  return {
    name: o.name,
    titel: e.title,
    ort: [e.location, e.address].filter(Boolean).join(', '),
    zeitraum: formatDateRange(e.starts_on, e.ends_on),
    betrag: formatEuro(o.amount ?? Number(e.price_regular)),
    empfaenger: e.bank_recipient,
    iban: e.bank_iban,
    verwendungszweck: paymentReference(e.payment_reference_pattern, o.name, e),
    login_link: o.loginLink ?? o.portalLink,
    portal_link: o.portalLink,
    frist: o.deadline ?? '',
    freischaltung: o.opening ?? 'den Termin gibt die Orga noch bekannt',
  };
}

export function buildMail(
  kind: MailKind, custom: EditionCore['mail_templates'], vars: Record<string, string>,
): { subject: string; text: string } {
  const t = custom?.[kind] ?? DEFAULT_MAILS[kind];
  return { subject: renderTemplate(t.subject, vars), text: renderTemplate(t.body, vars) };
}

export interface MailLogRow { to_profile_id: string | null; kind: string; error: string | null; sent_at: string }

const STATUS_MAILS = ['registered', 'open', 'reserved', 'confirmed', 'waitlist', 'expired'];

/** Letzte Status-Mail der Person, falls sie wirklich nicht rausging (Testadressen zählen nicht). */
export function lastMailProblem(logs: MailLogRow[], profileId: string): MailLogRow | null {
  const last = logs
    .filter((l) => l.to_profile_id === profileId && STATUS_MAILS.includes(l.kind))
    .sort((a, b) => b.sent_at.localeCompare(a.sent_at))[0];
  return last?.error && !last.error.startsWith('Testadresse') ? last : null;
}
