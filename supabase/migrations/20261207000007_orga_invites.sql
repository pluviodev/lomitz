-- Dritte Link-Kategorie „Orga-Team“ (jh 07.12.): Orga steht in der Zusagen-Reihenfolge ganz oben.
alter table public.invites drop constraint invites_kind_check;
alter table public.invites add constraint invites_kind_check check (kind in ('orga', 'returning', 'normal'));

alter table public.registrations add column is_orga boolean not null default false;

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

  insert into public.registrations (edition_id, profile_id, invite_id, is_orga, is_returning, price_category, amount, answers)
  values (ed_id, p_profile, inv.id, inv.kind = 'orga', inv.kind = 'returning', p_price_category, p_amount, coalesce(p_answers, '{}'::jsonb))
  returning id into reg_id;

  update public.invites set use_count = use_count + 1 where id = inv.id;
  return jsonb_build_object('registration_id', reg_id, 'edition_id', ed_id);
end $$;

create or replace function public.registrations_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;

  if new.edition_id <> old.edition_id or new.profile_id <> old.profile_id
     or new.invite_id is distinct from old.invite_id or new.is_returning <> old.is_returning or new.is_orga <> old.is_orga
     or new.registered_at <> old.registered_at or new.price_category <> old.price_category
     or new.amount is distinct from old.amount then
    if not public.is_admin() then raise exception 'Nur Admin darf das ändern' using errcode = '42501'; end if;
  end if;

  if new.paid <> old.paid or new.paid_at is distinct from old.paid_at then
    if not public.is_orga() then raise exception 'Nur Orga darf Bezahlt setzen' using errcode = '42501'; end if;
  end if;

  if new.status <> old.status then
    if new.status = 'cancelled' and old.profile_id = auth.uid() then
      new.cancelled_at := now();
    elsif not public.is_admin() then
      raise exception 'Nur Admin darf den Status setzen' using errcode = '42501';
    end if;
  elsif new.cancelled_at is distinct from old.cancelled_at and not public.is_admin() then
    raise exception 'Nur Admin darf das ändern' using errcode = '42501';
  end if;

  return new;
end $$;
