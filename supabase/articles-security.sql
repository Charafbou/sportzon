-- Review before running in the Supabase SQL Editor.
-- Preserves article rows and does not change Supabase project/API settings.
-- The database allowlist, not a possibly stale JWT role claim, authorizes Admin writes.
-- Keep sportzon_private out of the Data API's exposed schemas.

begin;

create schema if not exists sportzon_private;
revoke all on schema sportzon_private from public, anon, authenticated;
grant usage on schema sportzon_private to anon, authenticated;

create table if not exists sportzon_private.admin_allowlist (
  user_id uuid primary key references auth.users(id) on delete cascade,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table sportzon_private.admin_allowlist enable row level security;
revoke all privileges on table sportzon_private.admin_allowlist
  from public, anon, authenticated;

create or replace function sportzon_private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from sportzon_private.admin_allowlist as admin
    where admin.user_id = (select auth.uid())
      and admin.is_active is true
      and exists (
        select 1
        from auth.users as auth_user
        where auth_user.id = admin.user_id
          and auth_user.email_confirmed_at is not null
      )
  );
$$;

revoke all on function sportzon_private.is_admin() from public, anon, authenticated;
grant execute on function sportzon_private.is_admin() to anon, authenticated;

create table if not exists public.articles (
  id text primary key,
  title text not null,
  content text not null default '',
  category text not null default '',
  author text,
  date text,
  image text,
  "isBreaking" boolean not null default false,
  "isHero" boolean not null default false,
  "isManual" boolean not null default true,
  published boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.articles
  add column if not exists title text,
  add column if not exists content text,
  add column if not exists category text,
  add column if not exists author text,
  add column if not exists date text,
  add column if not exists image text,
  add column if not exists "isBreaking" boolean not null default false,
  add column if not exists "isHero" boolean not null default false,
  add column if not exists "isManual" boolean not null default true,
  add column if not exists published boolean not null default false,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists summary text,
  add column if not exists keywords text,
  add column if not exists "sourceUrl" text,
  add column if not exists sport text,
  add column if not exists league text;

do $$
declare
  id_type text;
  published_type text;
  id_attribute smallint;
begin
  select pg_catalog.format_type(attribute.atttypid, attribute.atttypmod),
         attribute.attnum
    into id_type, id_attribute
    from pg_catalog.pg_attribute as attribute
   where attribute.attrelid = 'public.articles'::regclass
     and attribute.attname = 'id'
     and not attribute.attisdropped;

  select pg_catalog.format_type(attribute.atttypid, attribute.atttypmod)
    into published_type
    from pg_catalog.pg_attribute as attribute
   where attribute.attrelid = 'public.articles'::regclass
     and attribute.attname = 'published'
     and not attribute.attisdropped;

  if id_type is distinct from 'text' then
    raise exception 'public.articles.id must be text; found %. Inspect the live schema before applying this migration.', id_type;
  end if;
  if published_type is distinct from 'boolean' then
    raise exception 'public.articles.published must be boolean; found %. Inspect the live schema before applying this migration.', published_type;
  end if;

  if exists (select 1 from public.articles where id is null) then
    raise exception 'public.articles contains NULL ids. Resolve them without deleting article data before applying this migration.';
  end if;
  if not exists (
    select 1
      from pg_catalog.pg_constraint
     where conrelid = 'public.articles'::regclass
       and contype in ('p', 'u')
       and conkey = array[id_attribute]::smallint[]
  ) then
    execute 'create unique index if not exists articles_id_unique_idx on public.articles (id)';
  end if;
end;
$$;

alter table public.articles alter column id set not null;
alter table public.articles enable row level security;

-- Remove every pre-existing policy, including legacy policies with unknown names.
do $$
declare
  existing_policy record;
begin
  for existing_policy in
    select policyname
      from pg_catalog.pg_policies
     where schemaname = 'public'
       and tablename = 'articles'
  loop
    execute pg_catalog.format(
      'drop policy %I on public.articles',
      existing_policy.policyname
    );
  end loop;
end;
$$;

revoke all privileges on table public.articles from public, anon, authenticated;
grant select on table public.articles to anon, authenticated;
grant insert, update, delete on table public.articles to authenticated;

create policy "Public read published articles"
  on public.articles for select to anon, authenticated
  using (published is true);
create policy "Admin read all articles"
  on public.articles for select to authenticated
  using (sportzon_private.is_admin());
create policy "Restrict article reads to published or admin"
  on public.articles as restrictive for select to anon, authenticated
  using (published is true or sportzon_private.is_admin());

create policy "Admin insert articles"
  on public.articles for insert to authenticated
  with check (sportzon_private.is_admin());
create policy "Admin update articles"
  on public.articles for update to authenticated
  using (sportzon_private.is_admin())
  with check (sportzon_private.is_admin());
create policy "Admin delete articles"
  on public.articles for delete to authenticated
  using (sportzon_private.is_admin());

-- Restrictive policies remain a guard if a later migration adds a permissive policy.
create policy "Restrict article inserts to admin"
  on public.articles as restrictive for insert to authenticated
  with check (sportzon_private.is_admin());
create policy "Restrict article updates to admin"
  on public.articles as restrictive for update to authenticated
  using (sportzon_private.is_admin())
  with check (sportzon_private.is_admin());
create policy "Restrict article deletes to admin"
  on public.articles as restrictive for delete to authenticated
  using (sportzon_private.is_admin());

create policy "Deny anonymous article inserts"
  on public.articles as restrictive for insert to anon
  with check (false);
create policy "Deny anonymous article updates"
  on public.articles as restrictive for update to anon
  using (false)
  with check (false);
create policy "Deny anonymous article deletes"
  on public.articles as restrictive for delete to anon
  using (false);

commit;

-- Safe rollback: keep all article rows and columns; remove all policies so no
-- legacy permissive read policy can expose drafts. Public can read published rows only.
-- begin;
-- do $$
-- declare existing_policy record;
-- begin
--   for existing_policy in
--     select policyname from pg_catalog.pg_policies
--      where schemaname = 'public' and tablename = 'articles'
--   loop
--     execute pg_catalog.format('drop policy %I on public.articles', existing_policy.policyname);
--   end loop;
-- end;
-- $$;
-- revoke all privileges on table public.articles from public, anon, authenticated;
-- grant select on table public.articles to anon, authenticated;
-- create policy "Public read published articles"
--   on public.articles for select to anon, authenticated using (published is true);
-- create policy "Restrict article reads to published"
--   on public.articles as restrictive for select to anon, authenticated
--   using (published is true);
-- commit;
--
-- The private Admin allowlist/function are intentionally retained. They contain
-- no article content, are not exposed through the Data API, and are shared with
-- breaking-news RLS.
