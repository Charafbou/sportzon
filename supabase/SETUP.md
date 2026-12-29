# Supabase setup and live RLS checks

These are preparation instructions only. The SQL migrations and live tests have
not been run against the project. Apply them only after reviewing the live schema
and explicitly approving the database changes.

## What the migrations enforce

- `articles` and `breaking_news` have RLS enabled. The migrations remove every
  existing policy on each table (including policies with unknown/legacy names)
  before creating the intended policy set.
- The `anon` role can select published articles and active breaking-news rows
  only. A second, restrictive SELECT policy prevents another permissive policy
  from widening those reads.
- `anon` receives no INSERT, UPDATE, or DELETE table grants. Restrictive
  write policies also deny those operations.
- `authenticated` receives the table write grants needed by the app, but RLS
  permits writes only when `sportzon_private.is_admin()` returns true.
- Admin authorization uses the active user ID in
  `sportzon_private.admin_allowlist`, not an `app_metadata` claim. Removing or
  deactivating that row blocks database access immediately, including requests
  carrying an older JWT. The RLS helper also requires the Auth user's email to
  be confirmed. The browser still uses `app_metadata.role=admin` to show the
  dashboard; that claim is a UI gate, not the database authority.
- `breaking_news` has no foreign key or policy relationship to `articles` and
  does not use `isBreaking`.
- Neither migration deletes article, ticker, or localStorage data. The
  `breaking_news` rollback revokes API access but preserves the table and rows.

## Supabase Dashboard preparation

1. Use a staging Supabase project first. Back up the database and review the
   current `public.articles` columns, types, keys, grants, RLS state, and
   policies. Also check whether `public.breaking_news` already exists and inspect
   its columns, constraints, grants, RLS state, and policies. The migrations
   deliberately stop if key types do not match or unsafe legacy rows prevent
   required constraints; do not delete rows to make them pass.
2. In **Project Settings → API** (the exact labels can differ by Dashboard
   version), enable the Data API because the site calls the REST API. Expose
   `public` only if the existing project needs REST access to these tables.
   Do **not** add `sportzon_private` to exposed schemas. Do not enable broader
   schemas or change API exposure merely to clear an error.
3. In **Authentication → Providers**, enable Email/password sign-in for the
   administrator. If the site does not support public accounts, disable new
   sign-ups and anonymous sign-ins. Create the intended administrator in the
   Auth Users dashboard and require a verified email; use MFA for the account
   where available.
4. Set `app_metadata.role` to `admin` only through a trusted server-side Auth
   Admin operation or another trusted administrative channel. Supabase's
   `auth.admin.updateUserById` is server-only. Never put a service-role/secret
   key in browser code, a public environment variable, a committed `.env` file,
   or the site's static assets. Do not let the user set their own `app_metadata`
   or use `user_metadata` as an authorization source.
5. After reviewing and approving the SQL, apply
   `articles-security.sql` first, then `breaking-news-security.sql`, in the
   Supabase SQL Editor. Both are transactional. Check the completion result and
   inspect the resulting policies and grants before proceeding.
6. Add the administrator's Auth user UUID to the private allowlist using a
   trusted SQL Editor session. Replace the placeholder with the UUID from the
   Auth Users page:

   ```sql
   insert into sportzon_private.admin_allowlist (user_id, is_active)
   values ('<AUTH_USER_UUID>', true)
   on conflict (user_id) do update set is_active = true;
   ```

7. Sign out and sign in again after the trusted metadata update so the browser
   receives the updated UI claim. Confirm the dashboard rejects ordinary users.
   The database allowlist remains authoritative if an older token still exists.
8. To revoke an administrator immediately at the database layer, deactivate or
   remove that Auth UUID from `sportzon_private.admin_allowlist` using a trusted
   SQL Editor session. Also remove `app_metadata.role` and revoke the user's
   sessions through the trusted Auth Admin channel so the dashboard UI catches
   up. Do not rely on waiting for a JWT to expire as the only revocation step.
9. Run the live checks below against staging. Only after they pass should you
   decide whether to apply the same reviewed changes to production.

## Read-only preflight query

Run this only when you choose to inspect Supabase. It reads schema metadata and
does not modify data:

```sql
select table_schema, table_name, column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public'
  and table_name in ('articles', 'breaking_news')
order by table_name, ordinal_position;

select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_catalog.pg_policies
where schemaname = 'public'
  and tablename in ('articles', 'breaking_news')
order by tablename, policyname;
```

The existing `articles.id` must be `text`; `articles.published` must be
`boolean`; `breaking_news.id` must be `uuid`; `breaking_news.text` must be
`text`; and `breaking_news.is_active` must be `boolean`. Existing article IDs
must be non-null and unique. Existing breaking-news rows must have non-null IDs
and nonblank text, and normalized ticker texts must not collide. The migrations
raise an error rather than deleting or silently rewriting incompatible data.

## Opt-in live REST/Auth tests

`tests/supabase-live.test.js` is skipped by default and makes no network calls
unless `SZ_RUN_SUPABASE_LIVE_TESTS=1`. It uses only a publishable/legacy anon
key, one active Admin login, and a separate ordinary-user login. Never supply a
service-role or secret key. Keep credentials in the local shell environment,
not in the repository or chat.

Use an isolated staging project with no real content if possible. The test
creates unique temporary article and ticker rows, checks anonymous and ordinary
user reads/writes, exercises Admin create/update/delete, tests published/active
visibility, and removes only its unique fixture IDs/texts in a `finally` block.
It refuses to reuse an existing fixture ID or ticker text.

PowerShell example:

```powershell
$env:SUPABASE_URL = 'https://YOUR_PROJECT.supabase.co'
$env:SUPABASE_PUBLISHABLE_KEY = 'YOUR_PUBLISHABLE_KEY'
$env:SUPABASE_ADMIN_EMAIL = 'admin@example.test'
$env:SUPABASE_ADMIN_PASSWORD = 'LOCAL_TEST_ADMIN_PASSWORD'
$env:SUPABASE_USER_EMAIL = 'reader@example.test'
$env:SUPABASE_USER_PASSWORD = 'LOCAL_TEST_USER_PASSWORD'
$env:SZ_RUN_SUPABASE_LIVE_TESTS = '1'
node --test tests/supabase-live.test.js
```

For the stale-JWT revocation check, first use a dedicated temporary Admin user:
save its access token locally before revoking its allowlist row, revoke its
`app_metadata.role` through the trusted Auth Admin channel, and deactivate its
allowlist row. Keep a separate active Admin account in the test variables for
fixture setup and cleanup, then set the old token locally:

```powershell
$env:SUPABASE_REVOKED_ADMIN_ACCESS_TOKEN = 'OLD_TEST_USER_ACCESS_TOKEN'
node --test tests/supabase-live.test.js
```

The stale token must not update either temporary fixture. Do not paste access
tokens into Git, issue comments, or chat. Clear the shell variable after the
test. The test never changes the Admin allowlist or Auth metadata itself.

## Remaining risks and references

- These files cannot verify the project's current schema, policies, grants,
  exposed schemas, Auth configuration, or Admin-user identity. That requires
  the read-only preflight and review in the Dashboard.
- The `sportzon_private` schema is intentionally not exposed through PostgREST.
  The RLS helper is a `SECURITY DEFINER` function with an empty `search_path`,
  fixed object names, and a boolean-only result. Keep its grants limited to the
  API roles needed for policy evaluation; do not expose the schema or add
  arbitrary definer functions there.
- Database administrators and `service_role` can bypass RLS by design. Protect
  those credentials and never use them in the client.
- The unique normalized-text index can fail if legacy breaking-news rows
  normalize to the same text. Inspect and resolve that data conflict manually;
  the migration does not choose which row to remove.
- Auth changes may leave an old dashboard visible until the user signs out or
  refreshes, but the live allowlist check blocks its database operations
  immediately.

References:

- [Supabase Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Supabase API security](https://supabase.com/docs/guides/api/securing-your-api)
- [Auth Admin `updateUserById`](https://supabase.com/docs/reference/javascript/auth-admin-updateuserbyid)
