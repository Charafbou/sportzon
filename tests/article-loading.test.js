import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const appSource = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
const appBundleSource = readFileSync(new URL('../js/app-bundle.js', import.meta.url), 'utf8');
const publishedSportsData = JSON.parse(readFileSync(new URL('../data/sportsData.json', import.meta.url), 'utf8'));

function createNode() {
  return {
    style: {},
    innerHTML: '',
    value: '',
    hidden: false,
    classList: { toggle() {} },
    querySelectorAll() { return []; },
    setAttribute() {}
  };
}

function createPage({ page = '', articleId = '', payload, storage = {} }) {
  const nodes = {
    mainHomeView: createNode(),
    singleArticleView: createNode(),
    heroArticleContainer: createNode(),
    newsGridContainer: createNode(),
    otherSportsNav: createNode(),
    primarySectionHeading: createNode(),
    primarySectionHeadingTitle: createNode(),
    primarySectionHeadingDescription: createNode(),
    homeNewsLayout: createNode(),
    videos: createNode()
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
    querySelector() { return null; },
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

test('the other-sports hub shows only explicitly tagged sub-sport articles', async () => {
  const app = createPage({
    payload: {
      news: [
        { id: 'football', title: 'Football article', category: 'الدوري الإنجليزي', league: 'PL' },
        { id: 'volleyball', title: 'Volleyball article', sport: 'كرة الطائرة' },
        { id: 'handball', title: 'Handball article', tags: ['handball'] },
        { id: 'general', title: 'General sports article', category: 'أخبار رياضية' },
        { id: 'market', title: 'Mercato article', category: 'volleyball', type: 'mercato' },
        { id: 'legacy', title: 'Legacy football analysis', sport: 'volleyball', sourceUrl: './articles/tactics-modern-football.html' },
        { id: 'conflict', title: 'Conflicting football classification', sport: 'volleyball', category: 'football' },
        { id: 'champions', title: 'Champions League analysis', sport: 'volleyball', sourceUrl: './articles/champions-league-analysis.html' },
        { id: 'market-page', title: 'Mercato economics', sport: 'volleyball', sourceUrl: './articles/mercato-economics.html' }
      ]
    }
  });

  await settle();
  app.window.szAppController.switchPrimarySection('otherSports');
  let rendered = app.nodes.heroArticleContainer.innerHTML + app.nodes.newsGridContainer.innerHTML;
  assert.ok(rendered.includes('Volleyball article'));
  assert.ok(!rendered.includes('Football article'));
  assert.ok(!rendered.includes('General sports article'));
  assert.ok(!rendered.includes('Mercato article'));
  assert.ok(!rendered.includes('Legacy football analysis'));
  assert.ok(!rendered.includes('Conflicting football classification'));
  assert.ok(!rendered.includes('Champions League analysis'));
  assert.ok(!rendered.includes('Mercato economics'));

  app.window.szAppController.switchOtherSport('handball');
  rendered = app.nodes.heroArticleContainer.innerHTML + app.nodes.newsGridContainer.innerHTML;
  assert.ok(rendered.includes('Handball article'));
  assert.ok(!rendered.includes('Volleyball article'));
});

test('the Morocco section includes the published Moroccan-player manual article', async () => {
  const target = publishedSportsData.news.find(article => article.id === 'manual-1798046457803');
  assert.ok(target, 'the canonical payload retains the requested manual article');
  const app = createPage({
    payload: { news: [...publishedSportsData.news, { id: 'generic', title: 'Generic international report' }] }
  });

  await settle();
  app.window.szAppController.switchPrimarySection('morocco');

  const rendered = app.nodes.heroArticleContainer.innerHTML + app.nodes.newsGridContainer.innerHTML;
  assert.ok(rendered.includes(target.title));
  assert.ok(!rendered.includes('Generic international report'));
});

test('each non-football sub-sport has an honest empty state when unpublished', async () => {
  const app = createPage({ payload: { news: [] } });
  await settle();
  const controller = app.window.szAppController;

  for (const sport of ['volleyball', 'handball', 'basketball', 'futsal', 'boxing', 'athletics']) {
    controller.switchOtherSport(sport);
    assert.ok(app.nodes.heroArticleContainer.innerHTML.includes('لا توجد مقالات منشورة في هذا الفرع حالياً'));
  }
});

test('Arabic and English metadata aliases select each of the six hub filters', async () => {
  const articles = [
    { id: 'volleyball-alias', title: 'Volleyball alias', sport: 'volleyball' },
    { id: 'handball-alias', title: 'Handball alias', type: 'كرة اليد' },
    { id: 'basketball-alias', title: 'Basketball alias', category: 'كرة السلة' },
    { id: 'futsal-alias', title: 'Futsal alias', categorySlug: 'futsal' },
    { id: 'boxing-alias', title: 'Boxing alias', tag: 'الملاكمة' },
    { id: 'athletics-alias', title: 'Athletics alias', tags: ['ألعاب القوى'] }
  ];
  const app = createPage({ payload: { news: articles } });
  await settle();

  for (const [sport, article] of [
    ['volleyball', articles[0]],
    ['handball', articles[1]],
    ['basketball', articles[2]],
    ['futsal', articles[3]],
    ['boxing', articles[4]],
    ['athletics', articles[5]]
  ]) {
    app.window.szAppController.switchOtherSport(sport);
    const rendered = app.nodes.heroArticleContainer.innerHTML + app.nodes.newsGridContainer.innerHTML;
    assert.ok(rendered.includes(article.title), `${sport} alias should be recognized`);
    for (const other of articles.filter(item => item !== article)) assert.ok(!rendered.includes(other.title));
  }
});

test('football league filters and direct article routes remain available', async () => {
  const app = createPage({
    page: 'news',
    payload: {
      news: [
        { id: 'premier', title: 'Premier League story', league: 'PL', categorySlug: 'PL' },
        { id: 'spanish', title: 'Spanish league story', league: 'PD', categorySlug: 'PD' },
        { id: 'volleyball', title: 'Volleyball story', sport: 'volleyball' }
      ]
    }
  });
  await settle();
  app.window.szAppController.switchLeague('PL');

  const rendered = app.nodes.heroArticleContainer.innerHTML + app.nodes.newsGridContainer.innerHTML;
  assert.equal(app.window.szAppController.state.primarySection, 'football');
  assert.ok(rendered.includes('Premier League story'));
  assert.ok(!rendered.includes('Spanish league story'));
  assert.ok(!rendered.includes('Volleyball story'));

  const directArticle = createPage({
    page: 'news',
    articleId: 'manual-1798046457803',
    payload: { news: [publishedSportsData.news.find(article => article.id === 'manual-1798046457803')] }
  });
  await settle();
  assert.ok(directArticle.nodes.singleArticleView.innerHTML.includes('المقال غير موجود') === false);
  assert.ok(directArticle.nodes.singleArticleView.innerHTML.includes('برشلونة ينسحب من صفقة إلياس الحيداوي'));
});
