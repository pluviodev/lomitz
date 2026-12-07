-- Lomitz-Portal: Grundschema (Spec §5)

create table public.editions (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  starts_on date not null,
  ends_on date not null,
  location text not null default '',
  address text not null default '',
  capacity int not null default 35 check (capacity >= 0),
  price_regular numeric(8,2) not null default 80 check (price_regular >= 0),
  price_reduced numeric(8,2) check (price_reduced >= 0),
  reduced_label text not null default '',
  returning_deadline date,
  cancel_fee_after date,
  bank_recipient text not null default '',
  bank_iban text not null default '',
  payment_reference_pattern text not null default 'Lomitz {jahr} {name}',
  info_md text not null default '',
  faq_md text not null default '',
  reminder_days_before int not null default 7 check (reminder_days_before >= 0),
  form_config jsonb not null default
    '{"fixed":{"cooking":true,"children":true,"reduced":true,"notes":true},"custom":[]}'::jsonb,
  mail_templates jsonb not null default '{}'::jsonb,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);
-- genau eine aktive Ausgabe
create unique index editions_one_active on public.editions (is_active) where is_active;

create table public.schedule_items (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  day date not null,
  time text not null default '',
  title text not null,
  description text not null default '',
  sort int not null default 0
);
create index on public.schedule_items (edition_id, day, sort);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '',
  email text not null,
  role text not null default 'participant' check (role in ('participant','helper','admin')),
  created_at timestamptz not null default now()
);

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  code text not null unique check (length(code) >= 10),
  label text not null default '',
  kind text not null default 'normal' check (kind in ('returning','normal')),
  max_uses int check (max_uses > 0),
  use_count int not null default 0 check (use_count >= 0),
  disabled boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.registrations (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  invite_id uuid references public.invites(id) on delete set null,
  is_returning boolean not null default false,
  registered_at timestamptz not null default now(),
  status text not null default 'registered'
    check (status in ('registered','confirmed','waitlist','cancelled')),
  price_category text not null default 'regular' check (price_category in ('regular','reduced')),
  amount numeric(8,2),
  paid boolean not null default false,
  paid_at timestamptz,
  answers jsonb not null default '{}'::jsonb,
  cancelled_at timestamptz,
  leftover_choice text check (leftover_choice in ('refund','donate')),
  unique (edition_id, profile_id)
);
create index on public.registrations (profile_id);

create table public.games (
  bgg_id int primary key,
  name text not null,
  year int,
  image_url text,
  thumb_url text,
  min_players int,
  max_players int,
  playing_time int,
  weight numeric(4,2),
  fetched_at timestamptz not null default now()
);

create table public.brought_games (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null references public.registrations(id) on delete cascade,
  bgg_id int references public.games(bgg_id),
  free_name text,
  note text not null default '',
  created_at timestamptz not null default now(),
  check (bgg_id is not null or nullif(trim(free_name), '') is not null)
);
create index on public.brought_games (registration_id);

create table public.game_interest (
  brought_game_id uuid not null references public.brought_games(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('play','teach')),
  primary key (brought_game_id, profile_id, kind)
);

create table public.news (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.editions(id) on delete cascade,
  title text not null,
  body_md text not null default '',
  author_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.mail_log (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid references public.editions(id) on delete cascade,
  kind text not null,
  to_profile_id uuid references public.profiles(id) on delete set null,
  subject text not null default '',
  sent_at timestamptz not null default now(),
  error text
);

-- Profil automatisch zu jedem Auth-User
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, name)
  values (new.id, new.email,
          coalesce(nullif(trim(new.raw_user_meta_data->>'name'), ''), split_part(new.email, '@', 1)));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
