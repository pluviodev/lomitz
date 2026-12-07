-- Anmeldung in EINER Transaktion: Link sperren, prüfen, Anmeldung anlegen, Zähler hoch.
-- Zeilensperre (for update) verhindert, dass ein knapper Link doppelt vergeben wird.
create function public.register_participant(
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

  insert into public.registrations (edition_id, profile_id, invite_id, is_returning, price_category, amount, answers)
  values (ed_id, p_profile, inv.id, inv.kind = 'returning', p_price_category, p_amount, coalesce(p_answers, '{}'::jsonb))
  returning id into reg_id;

  update public.invites set use_count = use_count + 1 where id = inv.id;
  return jsonb_build_object('registration_id', reg_id, 'edition_id', ed_id);
end $$;

revoke all on function public.register_participant(text, uuid, jsonb, text, numeric) from public, anon, authenticated;
grant execute on function public.register_participant(text, uuid, jsonb, text, numeric) to service_role;
