-- jh 15.12.: Orga-Link läuft genau wie die anderen (Vorab → Freischaltung → verbindlich → Eckdaten),
-- markiert die Leute nur als Orga (is_orga). Vorher waren sie sofort „dabei“.

create or replace function public.register_participant(
  p_code text, p_profile uuid, p_answers jsonb, p_price_category text, p_amount numeric
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  inv public.invites;
  ed_id uuid;
  reg_id uuid;
begin
  select * into inv from public.invites where code = p_code for update;
  if not found or inv.disabled or (inv.max_uses is not null and inv.use_count >= inv.max_uses) then
    raise exception 'invite_invalid';
  end if;
  select id into ed_id from public.editions where id = inv.edition_id and is_active;
  if ed_id is null then
    raise exception 'invite_invalid';
  end if;
  if exists (select 1 from public.registrations where edition_id = ed_id and profile_id = p_profile) then
    raise exception 'already_registered';
  end if;

  insert into public.registrations (edition_id, profile_id, invite_id, is_orga, is_returning, status, price_category, amount, answers)
  values (ed_id, p_profile, inv.id, inv.kind = 'orga', inv.kind = 'returning',
          'registered',
          p_price_category, p_amount, coalesce(p_answers, '{}'::jsonb))
  returning id into reg_id;

  update public.invites set use_count = use_count + 1 where id = inv.id;
  return jsonb_build_object('registration_id', reg_id, 'edition_id', ed_id);
end $$;

create or replace function public.admission_tick() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  ed public.editions;
  mails jsonb := '[]'::jsonb;
  x record;
  free int;
begin
  select * into ed from public.editions where is_active for update;
  if not found then return mails; end if;

  for x in update public.registrations set status = 'expired', reserved_until = null
           where edition_id = ed.id and status = 'reserved' and reserved_until < now() returning id loop
    mails := mails || jsonb_build_object('kind', 'expired', 'registration_id', x.id);
  end loop;

  select ed.capacity - count(*) into free from public.registrations where edition_id = ed.id and status in ('reserved', 'confirmed');
  -- Nachrücken: wer die Eckdaten schon hat, ist sofort dabei, sonst 48 h reserviert
  for x in select r.id, (r.details_done_at is not null and exists (select 1 from public.brought_games b where b.registration_id = r.id)) as complete
           from public.registrations r where r.edition_id = ed.id and r.status = 'waitlist'
           order by r.committed_at nulls last, r.registered_at limit greatest(free, 0) loop
    if x.complete then
      update public.registrations set status = 'confirmed', committed_at = coalesce(committed_at, now()) where id = x.id;
      mails := mails || jsonb_build_object('kind', 'confirmed', 'registration_id', x.id);
    else
      update public.registrations set status = 'reserved', reserved_until = now() + interval '48 hours',
        committed_at = coalesce(committed_at, now()) where id = x.id;
      mails := mails || jsonb_build_object('kind', 'reserved', 'registration_id', x.id);
    end if;
  end loop;

  for x in update public.invites set open_mail_sent_at = now()
           where edition_id = ed.id and not disabled and opens_at <= now() and open_mail_sent_at is null
           returning id loop
    mails := mails || coalesce((select jsonb_agg(jsonb_build_object('kind', 'open', 'registration_id', r.id))
      from public.registrations r where r.invite_id = x.id and r.status = 'registered'), '[]'::jsonb);
  end loop;
  return mails;
end $$;
