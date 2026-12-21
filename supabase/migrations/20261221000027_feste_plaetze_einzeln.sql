-- Einzelne Accounts mit festem Platz, unabhängig vom Link. Nur per SQL gepflegt, über die App nicht lesbar.
create table public.held_profiles (
  profile_id uuid primary key references public.profiles(id) on delete cascade
);
alter table public.held_profiles enable row level security;
revoke all on public.held_profiles from public, anon, authenticated;
grant all on public.held_profiles to service_role;

create or replace function public.held_seats(p_edition uuid) returns int
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.registrations r left join public.invites i on i.id = r.invite_id
          where r.edition_id = p_edition and r.status in ('registered', 'waitlist')
            and (i.kind in ('orga', 'returning')
                 or (i.id is not null and exists (select 1 from public.held_profiles h where h.profile_id = r.profile_id)))
         )::int
       + (select coalesce(sum(greatest(i.max_uses - i.use_count, 0)), 0) from public.invites i
          where i.edition_id = p_edition and not i.disabled and i.kind in ('orga', 'returning') and i.max_uses is not null)::int
$$;
revoke all on function public.held_seats(uuid) from public, anon, authenticated;
grant execute on function public.held_seats(uuid) to service_role;

create or replace function public.has_held_seat(p_reg uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.registrations r join public.invites i on i.id = r.invite_id
                 where r.id = p_reg
                   and (i.kind in ('orga', 'returning')
                        or exists (select 1 from public.held_profiles h where h.profile_id = r.profile_id)))
$$;

-- Für die Einladungsseite: Plätze, die weder vergeben noch freigehalten sind (nur Admins)
create function public.unpromised_seats() returns int
language plpgsql stable security definer set search_path = '' as $$
declare
  ed public.editions;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select * into ed from public.editions where is_active;
  if not found then return 0; end if;
  return greatest(0, ed.capacity - public.held_seats(ed.id)
    - (select count(*) from public.registrations where edition_id = ed.id and status in ('reserved', 'confirmed'))::int);
end $$;
revoke all on function public.unpromised_seats() from public, anon;
grant execute on function public.unpromised_seats() to authenticated;
