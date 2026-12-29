import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../js/article-store.js', import.meta.url), 'utf8');
const articlesSql = readFileSync(new URL('../supabase/articles-security.sql', import.meta.url), 'utf8');
const breakingNewsSql = readFileSync(new URL('../supabase/breaking-news-security.sql', import.meta.url), 'utf8');

function createStore(fetch) {
  const window = {
    SZ_SUPABASE: {
      url: 'https://project.example.test',
      publishableKey: 'sb_publishable_test'
    }
  };
  runInNewContext(source, { window, fetch, URLSearchParams, Date, Promise });
  return window.SZArticleStore;
}

function response(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() { return payload; }
  };
}

test('public article reads request only published rows with the publishable key', async () => {
  const calls = [];
  const store = createStore(async (url, options) => {
    calls.push({ url: new URL(url), options });
    return response([{ id: 'legacy-id', title: 'Published', published: true }]);
  });

  const rows = await store.listPublished();

  assert.equal(rows[0].id, 'legacy-id');
  assert.equal(calls[0].url.pathname, '/rest/v1/articles');
  assert.equal(calls[0].url.searchParams.get('published'), 'eq.true');
  assert.equal(calls[0].options.headers.apikey, 'sb_publishable_test');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer sb_publishable_test');
});

test('article save upserts by stable id and confirms the database representation', async () => {
  const calls = [];
  const store = createStore(async (url, options) => {
    calls.push({ url: new URL(url), options });
    return response([{ id: 'stable-id', title: 'Saved', published: false }]);
  });

  const saved = await store.save({ id: 'stable-id', title: 'Saved', published: false }, 'admin-jwt');

  assert.equal(saved.id, 'stable-id');
  assert.equal(calls[0].url.pathname, '/rest/v1/articles');
  assert.equal(calls[0].url.searchParams.get('on_conflict'), 'id');
  assert.equal(calls[0].options.method, 'POST');
  assert.match(calls[0].options.headers.Prefer, /resolution=merge-duplicates/);
  assert.equal(calls[0].options.headers.Authorization, 'Bearer admin-jwt');
});

test('article writes map UI aliases to physical columns and keep sparse updates sparse', async () => {
  const calls = [];
  const store = createStore(async (url, options) => {
    calls.push({ url: new URL(url), options });
    return response([{ id: 'stable-id', title: 'Mapped', image: 'https://example.test/a.jpg', league: 'PL', sport: null }]);
  });

  await store.save({
    id: 'stable-id',
    title: 'Mapped',
    categorySlug: 'PL',
    imageUrl: 'https://example.test/a.jpg',
    img: 'ignored-alias',
    sport: null
  }, 'admin-jwt');
  await store.update('stable-id', { title: 'Renamed', sport: null }, 'admin-jwt');

  const insertBody = JSON.parse(calls[0].options.body);
  assert.deepEqual(insertBody, {
    id: 'stable-id',
    title: 'Mapped',
    image: 'https://example.test/a.jpg',
    sport: null,
    league: 'PL'
  });
  assert.equal('categorySlug' in insertBody, false);
  assert.equal('imageUrl' in insertBody, false);
  assert.equal('img' in insertBody, false);
  assert.deepEqual(JSON.parse(calls[1].options.body), { title: 'Renamed', sport: null });
});

test('REST 401 and 404 responses carry clear actionable errors', async () => {
  const unauthorized = createStore(async () => response({
    code: 'PGRST301',
    message: 'Invalid JWT'
  }, 401));
  const missingTable = createStore(async () => response({
    code: 'PGRST205',
    message: 'Could not find the table in the schema cache'
  }, 404));

  await assert.rejects(unauthorized.listAdmin('expired-jwt'), error =>
    error.status === 401 &&
    /جلسة الدخول/.test(error.message) &&
    error.code === 'PGRST301'
  );
  await assert.rejects(missingTable.listBreakingActive(), error =>
    error.status === 404 &&
    /الجدول أو العمود/.test(error.message) &&
    error.code === 'PGRST205'
  );
});

test('ticker reads are filtered to active independent rows and writes use only breaking_news', async () => {
  const calls = [];
  const store = createStore(async (url, options) => {
    calls.push({ url: new URL(url), options });
    if (options.method === 'GET') return response([{ id: 'ticker-id', text: 'Independent', is_active: true }]);
    return response([{ id: 'ticker-id', text: 'Independent', is_active: true }]);
  });

  const activeItems = await store.listBreakingActive();
  await store.addBreakingText('Independent', 'admin-jwt');

  assert.equal(activeItems[0].text, 'Independent');
  assert.equal(calls[0].url.pathname, '/rest/v1/breaking_news');
  assert.equal(calls[0].url.searchParams.get('is_active'), 'eq.true');
  assert.equal(calls[0].url.searchParams.has('article_id'), false);
  assert.equal(calls[1].url.pathname, '/rest/v1/breaking_news');
  assert.equal(calls[1].options.method, 'POST');
  assert.deepEqual(JSON.parse(calls[1].options.body), { text: 'Independent', is_active: true });
  assert.equal(calls[1].options.headers.Authorization, 'Bearer admin-jwt');
});

test('breaking-news create, update, and delete use their independent table', async () => {
  const calls = [];
  const replies = [
    [{ id: 'ticker-id', text: 'New ticker', is_active: true }],
    [{ id: 'ticker-id', text: 'Edited ticker', is_active: false }],
    [{ id: 'ticker-id', text: 'Edited ticker', is_active: false }]
  ];
  const store = createStore(async (url, options) => {
    calls.push({ url: new URL(url), options });
    return response(replies.shift());
  });

  await store.addBreakingText('New ticker', 'admin-jwt');
  await store.updateBreaking('ticker-id', { text: 'Edited ticker', is_active: false }, 'admin-jwt');
  await store.removeBreaking('ticker-id', 'admin-jwt');

  assert.deepEqual(calls.map(call => call.url.pathname), [
    '/rest/v1/breaking_news',
    '/rest/v1/breaking_news',
    '/rest/v1/breaking_news'
  ]);
  assert.deepEqual(calls.map(call => call.options.method), ['POST', 'PATCH', 'DELETE']);
});

test('breaking-news database failures reject instead of returning success-shaped values', async () => {
  const store = createStore(async () => response({
    code: 'PGRST205',
    message: 'Table missing'
  }, 404));

  await assert.rejects(store.addBreakingText('Cannot save', 'admin-jwt'), error =>
    error.status === 404 && /لم يجد Supabase/.test(error.message)
  );
});

test('SQL migrations use the revocable private Admin allowlist and restrict writes', () => {
  for (const [tableSql, tableName] of [
    [articlesSql, 'articles'],
    [breakingNewsSql, 'breaking_news']
  ]) {
    assert.match(tableSql, new RegExp(`create table if not exists public\\.${tableName}`));
    assert.match(tableSql, /enable row level security/i);
    assert.match(tableSql, /revoke all privileges on table public\./i);
    assert.match(tableSql, /grant insert, update, delete on table public\.[a-z_]+ to authenticated/i);
    assert.match(tableSql, /sportzon_private\.is_admin\(\)/i);
    assert.match(tableSql, /as restrictive for (?:insert|update|delete)/i);
    assert.match(tableSql, /deny anonymous .* (?:inserts|updates|deletes)/i);
    assert.match(tableSql, /from pg_catalog\.pg_policies/i);
    assert.doesNotMatch(tableSql, /grant insert, update, delete on table public\.[a-z_]+ to anon/i);
    assert.doesNotMatch(tableSql, /auth\.jwt\(\) -> 'app_metadata'/i);
  }

  assert.match(articlesSql, /create schema if not exists sportzon_private/i);
  assert.match(articlesSql, /create or replace function sportzon_private\.is_admin\(\)[\s\S]*?security definer[\s\S]*?set search_path = ''/i);
  assert.match(articlesSql, /admin_allowlist[\s\S]*?where admin\.user_id = \(select auth\.uid\(\)\)[\s\S]*?admin\.is_active is true[\s\S]*?auth_user\.email_confirmed_at is not null/i);
  assert.match(articlesSql, /safe rollback:[\s\S]*?pg_catalog\.pg_policies/i);
  assert.match(breakingNewsSql, /safe rollback:[\s\S]*?pg_catalog\.pg_policies/i);
  assert.match(articlesSql, /using \(published is true\)/);
  assert.match(articlesSql, /add column if not exists sport text/i);
  assert.match(articlesSql, /add column if not exists league text/i);
  assert.doesNotMatch(articlesSql, /categorySlug|imageUrl|\bimg\b/);
  assert.match(breakingNewsSql, /using \(is_active is true\)/);
  assert.doesNotMatch(breakingNewsSql, /article_id|references public\.articles/i);
});
