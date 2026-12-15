export type RegStatus = 'registered' | 'reserved' | 'confirmed' | 'waitlist' | 'expired' | 'cancelled';
export type PriceCategory = 'regular' | 'reduced';
export type MailKind = 'registered' | 'open' | 'reserved' | 'confirmed' | 'waitlist' | 'expired' | 'reminder';
export interface MailTemplate { subject: string; body: string }

export type QuestionType = 'text' | 'bool' | 'choice';
export interface CustomQuestion {
  id: string;
  label: string;
  type: QuestionType;
  options?: string[];
  required?: boolean;
}
export interface FormConfig {
  fixed: { cooking: boolean; children: boolean; reduced: boolean; notes: boolean };
  custom: CustomQuestion[];
}

export interface EditionCore {
  slug: string;
  title: string;
  starts_on: string;
  ends_on: string;
  location: string;
  address: string;
  capacity: number;
  price_regular: number;
  price_reduced: number | null;
  reduced_label: string;
  returning_deadline: string | null;
  cancel_fee_after: string | null;
  bank_recipient: string;
  bank_iban: string;
  payment_reference_pattern: string;
  form_config: FormConfig;
  mail_templates: Partial<Record<MailKind, MailTemplate>> | null;
}

export interface RegCore {
  id: string;
  status: RegStatus;
  is_orga: boolean;
  is_returning: boolean;
  registered_at: string;
}

export const STATUS_LABEL: Record<RegStatus, string> = {
  registered: 'Vorangemeldet',
  reserved: 'Platz reserviert',
  confirmed: 'Du bist dabei',
  waitlist: 'Warteliste',
  expired: 'Platz verfallen',
  cancelled: 'Abgesagt',
};

export const STATUS_ADMIN: Record<RegStatus, string> = {
  registered: 'Vorangemeldet',
  reserved: 'Reserviert',
  confirmed: 'Dabei',
  waitlist: 'Warteliste',
  expired: 'Verfallen',
  cancelled: 'Abgesagt',
};
