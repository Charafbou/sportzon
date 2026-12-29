import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';

const enabled = process.env.SZ_RUN_SUPABASE_LIVE_TESTS === '1';

test('live Supabase article and breaking-news RLS integration', { skip: !enabled }, async () => {
  const required = [
    'SUPABASE_URL',
    'SUPABASE_PUBLISHABLE_KEY',
    'SUPABASE_ADMIN_EMAIL',
    'SUPABASE_ADMIN_PASSWORD',
    'SUPABASE_USER_EMAIL',
    'SUPABASE_USER_PASSWORD'
  ];
  const missing = required.filter(name => !process.env[name]);
  assert.deepEqual(missing, [], `Missing local environment variables: ${missing.join(', ')}`);

  const baseUrl = process.env.SUPABASE_URL.replace(/\/+$/, '');
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  assert.match(baseUrl, /^https:\/\//, 'SUPABASE_URL must use HTTPS');
  assert.doesNotMatch(publishableKey, /service_role|sb_secret/i, 'Use only a publishable/anon key');

  async function decode(response) {
    const text = await response.text();
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }

  async function signIn(email, password) {
    const response = await fetch(`${baseUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        apikey: publishableKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ email, password })
    });
    const payload = await decode(response);
    assert.equal(response.status, 200, `Supabase sign-in failed (HTTP ${response.status})`);
    assert.ok(payload && payload.access_token, 'Sign-in did not return an access token');
    return payload;
  }

  async function rest(table, filters, options = {}) {
    const url = new URL(`${baseUrl}/rest/v1/${table}`);
    Object.entries(filters || {}).forEach(([key, value]) => url.searchParams.set(key, value));
    const headers = {
      apikey: publishableKey,
      Authorization: `Bearer ${options.token || publishableKey}`
    };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (options.write) headers.Prefer = 'return=representation';
    const response = await fetch(url, {
      method: options.method || 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: 'no-store'
    });
    return { status: response.status, ok: response.ok, data: await decode(response) };
  }

  function rows(result, description) {
    assert.equal(result.ok, true, `${description} failed (HTTP ${result.status})`);
    assert.ok(Array.isArray(result.data), `${description} did not return a row array`);
    return result.data;
  }

  function deniedOrNoRows(result, description) {
    const explicitlyDenied = result.status === 401 || result.status === 403;
    const filteredByRls = result.ok && Array.isArray(result.data) && result.data.length === 0;
    assert.ok(explicitlyDenied || filteredByRls,
      `${description} unexpectedly affected or returned rows (HTTP ${result.status})`);
  }

  const adminSession = await signIn(
    process.env.SUPABASE_ADMIN_EMAIL,
    process.env.SUPABASE_ADMIN_PASSWORD
  );
  const userSession = await signIn(
    process.env.SUPABASE_USER_EMAIL,
    process.env.SUPABASE_USER_PASSWORD
  );
  assert.notEqual(adminSession.user?.id, userSession.user?.id,
    'Use separate Admin and ordinary-user accounts');
  assert.equal(adminSession.user?.app_metadata?.role, 'admin',
    'Admin UI account must have trusted app_metadata.role=admin');
  assert.ok(adminSession.user?.email_confirmed_at,
    'Admin account must have a verified email');
  assert.notEqual(userSession.user?.app_metadata?.role, 'admin',
    'The ordinary-user account must not have app_metadata.role=admin');

  const adminToken = adminSession.access_token;
  const userToken = userSession.access_token;
  const articleId = `sz-rls-test-${randomUUID()}`;
  const deniedArticleId = `sz-rls-denied-${randomUUID()}`;
  const deniedUserArticleId = `sz-rls-user-denied-${randomUUID()}`;
  const tickerText = `SZ RLS TEST ${randomUUID()}`;
  const deniedTickerText = `SZ RLS DENIED ${randomUUID()}`;
  const deniedUserTickerText = `SZ RLS USER DENIED ${randomUUID()}`;
  let tickerId = null;

  async function assertUnusedArticleId(id) {
    assert.equal(rows(await rest('articles', {
      select: 'id',
      id: `eq.${id}`
    }, { token: adminToken }), `preflight article id ${id}`).length, 0,
    'Refusing to use an existing article id');
  }

  async function assertUnusedTickerText(text) {
    assert.equal(rows(await rest('breaking_news', {
      select: 'id',
      text: `eq.${text}`
    }, { token: adminToken }), 'preflight ticker text').length, 0,
    'Refusing to use existing breaking-news text');
  }

  async function cleanup() {
    const articleIds = [articleId, deniedArticleId, deniedUserArticleId];
    for (const id of articleIds) {
      const current = rows(await rest('articles', {
        select: 'id',
        id: `eq.${id}`
      }, { token: adminToken }), 'cleanup article lookup');
      if (current.length) {
        const deleted = await rest('articles', { id: `eq.${id}` }, {
          token: adminToken,
          method: 'DELETE',
          write: true
        });
        assert.ok(deleted.ok, `Could not clean up temporary article (HTTP ${deleted.status})`);
      }
    }

    if (tickerId) {
      const deleted = await rest('breaking_news', { id: `eq.${tickerId}` }, {
        token: adminToken,
        method: 'DELETE',
        write: true
      });
      assert.ok(deleted.ok, `Could not clean up temporary ticker by id (HTTP ${deleted.status})`);
    }

    for (const text of [tickerText, deniedTickerText, deniedUserTickerText]) {
      const current = rows(await rest('breaking_news', {
        select: 'id',
        text: `eq.${text}`
      }, { token: adminToken }), 'cleanup ticker lookup');
      for (const item of current) {
        const deleted = await rest('breaking_news', { id: `eq.${item.id}` }, {
          token: adminToken,
          method: 'DELETE',
          write: true
        });
        assert.ok(deleted.ok, `Could not clean up temporary ticker (HTTP ${deleted.status})`);
      }
    }
  }

  try {
    for (const id of [articleId, deniedArticleId, deniedUserArticleId]) {
      await assertUnusedArticleId(id);
    }
    for (const text of [tickerText, deniedTickerText, deniedUserTickerText]) {
      await assertUnusedTickerText(text);
    }

    const publicArticles = rows(await rest('articles', {
      select: 'id,published',
      limit: '1000'
    }), 'anonymous published-article read');
    assert.ok(publicArticles.every(article => article.published === true),
      'Anonymous read returned an unpublished article');

    const publicTickers = rows(await rest('breaking_news', {
      select: 'id,is_active',
      limit: '1000'
    }), 'anonymous active-ticker read');
    assert.ok(publicTickers.every(item => item.is_active === true),
      'Anonymous read returned an inactive breaking-news row');

    const createdArticle = rows(await rest('articles', {}, {
      token: adminToken,
      method: 'POST',
      write: true,
      body: {
        id: articleId,
        title: tickerText,
        content: 'Temporary Supabase RLS integration fixture',
        category: 'test',
        author: 'RLS test',
        date: new Date().toISOString(),
        image: null,
        isBreaking: false,
        isHero: false,
        isManual: true,
        published: false,
        summary: 'Temporary test row',
        keywords: 'rls-test',
        sourceUrl: null,
        sport: null,
        league: null
      }
    }), 'Admin create unpublished article');
    assert.equal(createdArticle.length, 1);

    const createdTicker = rows(await rest('breaking_news', {}, {
      token: adminToken,
      method: 'POST',
      write: true,
      body: { text: tickerText, is_active: false }
    }), 'Admin create inactive breaking-news row');
    assert.equal(createdTicker.length, 1);
    tickerId = createdTicker[0].id;

    assert.equal(rows(await rest('articles', {
      select: 'id',
      id: `eq.${articleId}`
    }), 'anonymous read of unpublished fixture').length, 0);
    assert.equal(rows(await rest('breaking_news', {
      select: 'id',
      id: `eq.${tickerId}`
    }), 'anonymous read of inactive fixture').length, 0);

    const ordinaryArticles = rows(await rest('articles', {
      select: 'id,published',
      limit: '1000'
    }, { token: userToken }), 'ordinary-user published-article read');
    assert.ok(ordinaryArticles.every(article => article.published === true),
      'Ordinary authenticated user read an unpublished article');
    const ordinaryTickers = rows(await rest('breaking_news', {
      select: 'id,is_active',
      limit: '1000'
    }, { token: userToken }), 'ordinary-user active-ticker read');
    assert.ok(ordinaryTickers.every(item => item.is_active === true),
      'Ordinary authenticated user read an inactive breaking-news row');

    for (const [token, label, articleCandidate, tickerCandidate] of [
      [publishableKey, 'anonymous', deniedArticleId, deniedTickerText],
      [userToken, 'ordinary user', deniedUserArticleId, deniedUserTickerText]
    ]) {
      deniedOrNoRows(await rest('articles', {}, {
        token,
        method: 'POST',
        write: true,
        body: {
          id: articleCandidate,
          title: `${label} denied`,
          content: 'Must not be inserted',
          category: 'test',
          published: false
        }
      }), `${label} article INSERT`);
      deniedOrNoRows(await rest('breaking_news', {}, {
        token,
        method: 'POST',
        write: true,
        body: { text: tickerCandidate, is_active: false }
      }), `${label} breaking-news INSERT`);
      deniedOrNoRows(await rest('articles', { id: `eq.${articleId}` }, {
        token,
        method: 'PATCH',
        write: true,
        body: { title: `${label} must not edit` }
      }), `${label} article UPDATE`);
      deniedOrNoRows(await rest('articles', { id: `eq.${articleId}` }, {
        token,
        method: 'DELETE',
        write: true
      }), `${label} article DELETE`);
      deniedOrNoRows(await rest('breaking_news', { id: `eq.${tickerId}` }, {
        token,
        method: 'PATCH',
        write: true,
        body: { text: `${label} must not edit`, is_active: true }
      }), `${label} breaking-news UPDATE`);
      deniedOrNoRows(await rest('breaking_news', { id: `eq.${tickerId}` }, {
        token,
        method: 'DELETE',
        write: true
      }), `${label} breaking-news DELETE`);
    }

    const editedArticle = rows(await rest('articles', { id: `eq.${articleId}` }, {
      token: adminToken,
      method: 'PATCH',
      write: true,
      body: { title: `${tickerText} edited`, published: true }
    }), 'Admin update article');
    assert.equal(editedArticle.length, 1);
    assert.equal(editedArticle[0].published, true);
    assert.equal(rows(await rest('articles', {
      select: 'id,published',
      id: `eq.${articleId}`
    }), 'anonymous read of published fixture').length, 1);

    const editedTicker = rows(await rest('breaking_news', { id: `eq.${tickerId}` }, {
      token: adminToken,
      method: 'PATCH',
      write: true,
      body: { text: `${tickerText} edited`, is_active: true }
    }), 'Admin update breaking-news row');
    assert.equal(editedTicker.length, 1);
    assert.equal(rows(await rest('breaking_news', {
      select: 'id,is_active',
      id: `eq.${tickerId}`
    }), 'anonymous read of active fixture').length, 1);

    const revokedAdminToken = process.env.SUPABASE_REVOKED_ADMIN_ACCESS_TOKEN;
    if (revokedAdminToken) {
      deniedOrNoRows(await rest('articles', { id: `eq.${articleId}` }, {
        token: revokedAdminToken,
        method: 'PATCH',
        write: true,
        body: { title: 'stale-admin-token-must-not-edit' }
      }), 'revoked Admin JWT article UPDATE');
      deniedOrNoRows(await rest('breaking_news', { id: `eq.${tickerId}` }, {
        token: revokedAdminToken,
        method: 'PATCH',
        write: true,
        body: { text: 'stale-admin-token-must-not-edit', is_active: false }
      }), 'revoked Admin JWT breaking-news UPDATE');
    }

    const deletedArticle = await rest('articles', { id: `eq.${articleId}` }, {
      token: adminToken,
      method: 'DELETE',
      write: true
    });
    assert.equal(rows(deletedArticle, 'Admin delete article').length, 1);
    const deletedTicker = await rest('breaking_news', { id: `eq.${tickerId}` }, {
      token: adminToken,
      method: 'DELETE',
      write: true
    });
    assert.equal(rows(deletedTicker, 'Admin delete breaking-news row').length, 1);
    tickerId = null;
  } finally {
    await cleanup();
  }
});
