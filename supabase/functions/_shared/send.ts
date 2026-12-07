import nodemailer from 'npm:nodemailer@6';
import { service } from './clients.ts';

const user = Deno.env.get('SMTP_USER');
const pass = Deno.env.get('SMTP_PASS');
// Port 587 ist in Supabase Edge Functions gesperrt → 465 mit TLS.
const transport = user && pass
  ? nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass } })
  : null;

export type SendResult = 'sent' | 'failed' | 'skipped';

export async function sendAndLog(o: {
  editionId: string; kind: string; toProfileId: string; to: string; subject: string; text: string;
}): Promise<SendResult> {
  let result: SendResult = 'sent';
  let error: string | null = null;
  if (o.to.toLowerCase().endsWith('@example.com')) {
    result = 'skipped';
    error = 'Testadresse, nicht verschickt';
  } else if (!transport) {
    result = 'failed';
    error = 'SMTP nicht eingerichtet';
  } else {
    try {
      await transport.sendMail({ from: `"Lomitz-Orga" <${user}>`, to: o.to, subject: o.subject, text: o.text });
    } catch (e) {
      result = 'failed';
      error = String((e as Error)?.message ?? e).slice(0, 500);
    }
  }
  await service.from('mail_log').insert({
    edition_id: o.editionId, kind: o.kind, to_profile_id: o.toProfileId, subject: o.subject, error,
  });
  return result;
}
