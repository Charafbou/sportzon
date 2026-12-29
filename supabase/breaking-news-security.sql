-- Review before running in the Supabase SQL Editor.
-- Requires supabase/articles-security.sql for the private Admin allowlist/function.
-- Preserves ticker rows and does not change Supabase project/API settings.
-- Keep sportzon_private out of the Data API's exposed schemas.

begin;

do $$
begin
  if pg_catalog.to_regprocedure('sportzon_private.is_admin()') is null then
    raise exception 'Apply and review supabase/articles-security.sql first; the trusted Admin check is missing.';
  end if;
end;
$$;

create table if not exists public.breaking_news (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  text text not null check (length(btrim(text)) > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.breaking_news
  add column if not exists text text,
  add column if not exists is_active boolean not null default true,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

do $$
declare
  id_type text;
  text_type text;
  active_type text;
  id_attribute smallint;
begin
  select pg_catalog.format_type(attribute.atttypid, attribute.atttypmod),
         attribute.attnum
    into id_type, id_attribute
    from pg_catalog.pg_attribute as attribute
   where attribute.attrelid = 'public.breaking_news'::regclass
     and attribute.attname = 'id'
     and not attribute.attisdropped;

  select pg_catalog.format_type(attribute.atttypid, attribute.atttypmod)
    into text_type
    from pg_catalog.pg_attribute as attribute
   where attribute.attrelid = 'public.breaking_news'::regclass
     and attribute.attname = 'text'
     and not attribute.attisdropped;

  select pg_catalog.format_type(attribute.atttypid, attribute.atttypmod)
    into active_type
    from pg_catalog.pg_attribute as attribute
   where attribute.attrelid = 'public.breaking_news'::regclass
     and attribute.attname = 'is_active'
     and not attribute.attisdropped;

  if id_type is distinct from 'uuid' then
    raise exception 'public.breaking_news.id must be uuid; found %. Inspect the live schema before applying this migration.', id_type;
  end if;
  if text_type is distinct from 'text' then
    raise exception 'public.breaking_news.text must be text; found %. Inspect the live schema before applying this migration.', text_type;
  end if;
  if active_type is distinct from 'boolean' then
    raise exception 'public.breaking_news.is_active must be boolean; found %. Inspect the live schema before applying this migration.', active_type;
  end if;
  if exists (
    select 1 from public.breaking_news
     where id is null or text is null or length(btrim(text)) = 0
  ) then
    raise exception 'public.breaking_news contains a NULL id or blank text. Resolve rows without deleting ticker data before applying this migration.';
  end if;
  if not exists (
    select 1
      from pg_catalog.pg_constraint
     where conrelid = 'public.breaking_news'::regclass
       and contype in ('p', 'u')
       and conkey = array[id_attribute]::smallint[]
  ) then
    execute 'create unique index if not exists breaking_news_id_unique_idx on public.breaking_news (id)';
  end if;
  if not exists (
    select 1
      from pg_catalog.pg_attrdef as default_value
      join pg_catalog.pg_attribute as attribute
        on attribute.attrelid = default_value.adrelid
       and attribute.attnum = default_value.adnum
     where default_value.adrelid = 'public.breaking_news'::regclass
       and attribute.attname = 'id'
       and not attribute.attisdropped
  ) then
    execute 'alter table public.breaking_news alter column id set default pg_catalog.gen_random_uuid()';
  end if;
end;
$$;

alter table public.breaking_news
  alter column id set not null,
  alter column text set not null;

alter table public.breaking_news
  drop constraint if exists breaking_news_text_nonblank;
alter table public.breaking_news
  add constraint breaking_news_text_nonblank
  check (length(btrim(text)) > 0);

create unique index if not exists breaking_news_normalized_text_unique
  on public.breaking_news (
    lower(regexp_replace(btrim(text), '[[:space:]]+', ' ', 'g'))
  );

create or replace function sportzon_private.touch_breaking_news_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = pg_catalog.now();
  return new;
end;
$$;

drop trigger if exists breaking_news_updated_at on public.breaking_news;
create trigger breaking_news_updated_at
  before update on public.breaking_news
  for each row execute function sportzon_private.touch_breaking_news_updated_at();

alter table public.breaking_news enable row level security;

-- Remove every pre-existing policy, including legacy policies with unknown names.
do $$
declare
  existing_policy record;
begin
  for existing_policy in
    select policyname
      from pg_catalog.pg_policies
     where schemaname = 'public'
       and tablename = 'breaking_news'
  loop
    execute pg_catalog.format(
      'drop policy %I on public.breaking_news',
      existing_policy.policyname
    );
  end loop;
end;
$$;

revoke all privileges on table public.breaking_news from public, anon, authenticated;
grant select on table public.breaking_news to anon, authenticated;
grant insert, update, delete on table public.breaking_news to authenticated;

create policy "Public read active breaking news"
  on public.breaking_news for select to anon, authenticated
  using (is_active is true);
create policy "Admin read all breaking news"
  on public.breaking_news for select to authenticated
  using (sportzon_private.is_admin());
create policy "Restrict breaking news reads to active or admin"
  on public.breaking_news as restrictive for select to anon, authenticated
  using (is_active is true or sportzon_private.is_admin());

create policy "Admin insert breaking news"
  on public.breaking_news for insert to authenticated
  with check (sportzon_private.is_admin());
create policy "Admin update breaking news"
  on public.breaking_news for update to authenticated
  using (sportzon_private.is_admin())
  with check (sportzon_private.is_admin());
create policy "Admin delete breaking news"
  on public.breaking_news for delete to authenticated
  using (sportzon_private.is_admin());

create policy "Restrict breaking news inserts to admin"
  on public.breaking_news as restrictive for insert to authenticated
  with check (sportzon_private.is_admin());
create policy "Restrict breaking news updates to admin"
  on public.breaking_news as restrictive for update to authenticated
  using (sportzon_private.is_admin())
  with check (sportzon_private.is_admin());
create policy "Restrict breaking news deletes to admin"
  on public.breaking_news as restrictive for delete to authenticated
  using (sportzon_private.is_admin());

create policy "Deny anonymous breaking-news inserts"
  on public.breaking_news as restrictive for insert to anon
  with check (false);
create policy "Deny anonymous breaking-news updates"
  on public.breaking_news as restrictive for update to anon
  using (false)
  with check (false);
create policy "Deny anonymous breaking-news deletes"
  on public.breaking_news as restrictive for delete to anon
  using (false);

commit;

-- Safe rollback: preserve every ticker row but revoke Data API access to this table.
-- RLS remains enabled, no API role retains a table privilege, and no policies remain.
-- begin;
-- do $$
-- declare existing_policy record;
-- begin
--   for existing_policy in
--     select policyname from pg_catalog.pg_policies
--      where schemaname = 'public' and tablename = 'breaking_news'
--   loop
--     execute pg_catalog.format('drop policy %I on public.breaking_news', existing_policy.policyname);
--   end loop;
-- end;
-- $$;
-- revoke all privileges on table public.breaking_news from public, anon, authenticated;
-- commit;
