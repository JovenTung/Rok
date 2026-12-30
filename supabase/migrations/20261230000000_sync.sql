-- Rok: online copy of days, workouts, exercises and plates.
-- Every row belongs to one signed-in user, and only that user can reach it.

create table public.days (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  date       date        not null,
  gym        text        check (length(gym) <= 64),          -- a SessionType id, or null
  boulder    boolean     not null default false,
  source     text        not null default 'manual' check (source in ('manual', 'strong')),
  updated_at timestamptz not null,                           -- when the phone made the change
  synced_at  timestamptz not null default now(),             -- set by the server, used as the pull cursor
  primary key (user_id, date)
);

create table public.workouts (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  date       date        not null,
  items      jsonb       not null default '[]' check (jsonb_typeof(items) = 'array' and length(items::text) <= 100000),
  updated_at timestamptz not null,
  synced_at  timestamptz not null default now(),
  primary key (user_id, date)
);

create table public.exercises (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id         text        not null check (length(id) <= 64),
  data       jsonb       not null check (jsonb_typeof(data) = 'object' and length(data::text) <= 4000),
  deleted    boolean     not null default false,             -- kept as a marker so other devices remove it too
  updated_at timestamptz not null,
  synced_at  timestamptz not null default now(),
  primary key (user_id, id)
);

create table public.plates (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade primary key,
  types      jsonb       not null check (jsonb_typeof(types) = 'array' and length(types::text) <= 20000),
  updated_at timestamptz not null,
  synced_at  timestamptz not null default now()
);

create index days_pull      on public.days      (user_id, synced_at);
create index workouts_pull  on public.workouts  (user_id, synced_at);
create index exercises_pull on public.exercises (user_id, synced_at);

-- An older change never replaces a newer one, whichever order they arrive in.
-- A phone with a fast clock can't write into the future.
create function public.sync_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := least(new.updated_at, now());
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    return null;
  end if;
  new.synced_at := clock_timestamp();
  return new;
end $$;

create trigger sync_guard before insert or update on public.days      for each row execute function public.sync_guard();
create trigger sync_guard before insert or update on public.workouts  for each row execute function public.sync_guard();
create trigger sync_guard before insert or update on public.exercises for each row execute function public.sync_guard();
create trigger sync_guard before insert or update on public.plates    for each row execute function public.sync_guard();

-- Row level security decides which rows a user can reach.
alter table public.days      enable row level security;
alter table public.workouts  enable row level security;
alter table public.exercises enable row level security;
alter table public.plates    enable row level security;

create policy "own rows" on public.days      for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own rows" on public.workouts  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own rows" on public.exercises for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own rows" on public.plates    for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Grants decide who can reach the tables at all. Supabase no longer adds these for new tables.
revoke all on public.days, public.workouts, public.exercises, public.plates from anon, authenticated;
grant select, insert, update, delete on public.days, public.workouts, public.exercises, public.plates to authenticated;
