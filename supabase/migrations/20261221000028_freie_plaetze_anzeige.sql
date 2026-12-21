-- Die Anzeige der freien Plätze zählt nur, was über Links freigehalten ist (nicht held_profiles).
create or replace function public.unpromised_seats() returns int
language plpgsql stable security definer set search_path = '' as $$
declare
  ed public.editions;
  link_held int;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select * into ed from public.editions where is_active;
  if not found then return 0; end if;
  select (select count(*) from public.registrations r join public.invites i on i.id = r.invite_id
          where r.edition_id = ed.id and r.status in ('registered', 'waitlist') and i.kind in ('orga', 'returning'))
       + (select coalesce(sum(greatest(i.max_uses - i.use_count, 0)), 0) from public.invites i
          where i.edition_id = ed.id and not i.disabled and i.kind in ('orga', 'returning') and i.max_uses is not null)
    into link_held;
  return greatest(0, ed.capacity - link_held
    - (select count(*) from public.registrations where edition_id = ed.id and status in ('reserved', 'confirmed'))::int);
end $$;
