import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const appSource = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
const appBundleSource = readFileSync(new URL('../js/app-bundle.js', import.meta.url), 'utf8');

function createPage({ page = '', articleId = '', payload, storage = {} }) {
  const nodes = {
    mainHomeView: { style: {} },
    singleArticleView: { style: {}, innerHTML: '' },
    heroArticleContainer: { innerHTML: '' },
    newsGridContainer: { innerHTML: '' }
  };
  const documentEvents = {};
  const errors = [];
  const requests = [];
  const window = {
    addEventListener() {},
    scrollTo() {},
    open() {}
  };
  const document = {
    body: { dataset: { page } },
    readyState: 'loading',
    getElementById(id) { return nodes[id] || null; },
    querySelectorAll() { return []; },
    addEventListener(type, handler) { documentEvents[type] = handler; }
  };

  runInNewContext(appSource, {
    document,
    window,
    location: {
      hostname: 'localhost',
      search: articleId ? `?article=${encodeURIComponent(articleId)}` : '',
      hash: '',
      pathname: page === 'news' ? '/news.html' : '/index.html'
    },
    history: { pushState() {} },
    URLSearchParams,
    localStorage: {
      getItem(key) {
        return Object.prototype.hasOwnProperty.call(storage, key) ? JSON.stringify(storage[key]) : null;
      },
      setItem() {}
    },
    fetch(url, options) {
      requests.push({ url, options });
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve(payload)
      });
    },
    console: {
      error(...args) { errors.push(args); },
      warn() {},
      log() {}
    },
    Intl,
    Date,
    Promise,
    Map,
    Set
  });
  documentEvents.DOMContentLoaded();

  return { nodes, errors, requests, window };
}

function settle() {
  return new Promise(resolve => setImmediate(resolve));
}

test('non-admin article loaders use the canonical sports data path', () => {
  const legacyFilename = ['sports', 'data.json'].join('-');
  assert.ok(appSource.includes("fetchArticleSource('/data/sportsData.json')"));
  assert.ok(appBundleSource.includes("fetch('/data/sportsData.json'"));
  assert.ok(!appSource.includes(legacyFilename));
  assert.ok(!appBundleSource.includes(legacyFilename));
});

const manualArticles = [
  {
    id: 'manual-1798046457803',
    isManual: true,
    title: 'Manual article one',
    summary: 'A published manual article.',
    content: 'First paragraph\\n\\nSecond paragraph',
    league: 'international',
    categorySlug: 'international'
  },
  { id: 'manual-test-2', isManual: true, title: 'Manual article two' },
  { id: 'manual-test-3', isManual: true, title: 'Manual article three' },
  { id: 'manual-test-4', isManual: true, title: 'Manual article four' }
];

test('renders all canonical manual news on home and archive without stale demo overlays', async () => {
  for (const page of ['', 'news']) {
    const app = createPage({
      page,
      payload: { news: manualArticles },
      storage: {
        sz_sports_data_v5: { news: [{ id: 'old-demo', title: 'Old demo article' }] }
      }
    });

    await settle();

    const hero = app.nodes.heroArticleContainer.innerHTML;
    const grid = app.nodes.newsGridContainer.innerHTML;
    const rendered = hero + grid;
    for (const article of manualArticles) assert.ok(rendered.includes(article.title));
    assert.ok(hero.includes(manualArticles[0].title), 'the first article should be the fallback hero when none isHero');
    assert.ok(!rendered.includes('Old demo article'));
    assert.equal(app.window.szAppController.state.activeLeague, 'all');
    assert.deepEqual(app.requests.map(request => request.url), ['/data/sportsData.json']);
    assert.equal(app.errors.length, 0);
  }
});

test('normalizes supported payload shapes and renders optional-field-light articles', async () => {
  const cases = [
    [manualArticles, 'manual-1798046457803', 'Manual article one'],
    [{ articles: [manualArticles[1]] }, manualArticles[1].id, manualArticles[1].title],
    [{ posts: [manualArticles[2]] }, manualArticles[2].id, manualArticles[2].title],
    [{ news: [manualArticles[3]] }, manualArticles[3].id, manualArticles[3].title],
    [{ 'keyed-manual': { title: 'Keyed manual article' } }, 'keyed-manual', 'Keyed manual article']
  ];

  for (const [payload, articleId, title] of cases) {
    const app = createPage({ page: 'news', articleId, payload });
    await settle();
    assert.ok(app.nodes.singleArticleView.innerHTML.includes(title));
    assert.ok(!app.nodes.singleArticleView.innerHTML.includes('المقال غير موجود'));
    assert.equal(app.errors.length, 0);
  }
});

test('renders escaped newline content in a direct article reader', async () => {
  const app = createPage({
    page: 'news',
    articleId: manualArticles[0].id,
    payload: { news: [manualArticles[0]] }
  });

  await settle();

  assert.ok(app.nodes.singleArticleView.innerHTML.includes('First paragraph\n\nSecond paragraph'));
});
