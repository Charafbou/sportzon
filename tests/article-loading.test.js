import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const appSource = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
const appBundleSource = readFileSync(new URL('../js/app-bundle.js', import.meta.url), 'utf8');
const categoriesConfigSource = readFileSync(new URL('../js/categories-config.js', import.meta.url), 'utf8');
const indexSource = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const newsSource = readFileSync(new URL('../news.html', import.meta.url), 'utf8');
const adminSource = readFileSync(new URL('../admin.html', import.meta.url), 'utf8');
const adminScriptSource = adminSource
  .split('<script src="./js/categories-config.js"></script>')[1]
  .split('</script>')[0]
  .replace(/^\s*<script>/, '');
const publishedSportsData = JSON.parse(readFileSync(new URL('../data/sportsData.json', import.meta.url), 'utf8'));
const protectedDataHashes = {
  '../data/sportsData.json': 'aaef97dce7c842ef8ad13182835e7c454554d8e42dbdb84ec65b6731d48cb938',
  '../data/matchesData.json': '987f856963d2cdb0fa0dea68a8db373059a19ec2c35b2d0e21f2c4996b53cf67',
  '../data/mercato.json': 'f19e0f93f0d3f90bd90b688846628941ed92710c2ed6f06d757920dbff5f8787'
};

function createNode() {
  const classStates = {};
  const attributes = {};
  return {
    style: {},
    innerHTML: '',
    value: '',
    hidden: false,
    classList: {
      toggle(name, force) { classStates[name] = force; },
      add(name) { classStates[name] = true; },
      remove(name) { classStates[name] = false; },
      states: classStates
    },
    querySelectorAll() { return []; },
    addEventListener() {},
    setAttribute(name, value) { attributes[name] = value; },
    attributes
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
    videos: createNode(),
    tickerMatchesSection: createNode(),
    matchScheduleWidget: createNode(),
    standingsWidget: createNode(),
    categoryFilterSelect: createNode(),
    leagueNavContainer: createNode(),
    quickCategories: Object.assign(createNode(), { querySelector() { return null; } }),
    otherSportsNav: createNode(),
    tournamentNav: createNode()
  };
  const documentEvents = {};
  const errors = [];
  const requests = [];
  const window = {
    addEventListener() {},
    scrollTo() {},
    open() {}
  };
  runInNewContext(categoriesConfigSource, { window });
  const button = dataset => {
    const node = createNode();
    node.dataset = dataset;
    node.handlers = {};
    node.addEventListener = (type, handler) => { node.handlers[type] = handler; };
    return node;
  };
  const categories = window.SZ_CATEGORIES;
  const leagueButtons = [button({ league: 'all' }), ...categories.competitions.map(item => button({ league: item.id }))];
  const quickCategoryButtons = [button({ filterLeague: 'all' }), ...categories.competitions.map(item => button({ filterLeague: item.id }))];
  const tournamentButtons = [button({ tournament: 'all' }), ...categories.competitions.map(item => button({ tournament: item.id }))];
  const sportButtons = categories.otherSports.map(item => button({ otherSport: item.id }));
  const sectionLinks = categories.primarySections.map(item => button({ primarySection: item.id }));
  const document = {
    body: { dataset: { page } },
    readyState: 'loading',
    getElementById(id) { return nodes[id] || null; },
    querySelector(selector) { return selector === '.sz-league-nav' ? nodes.leagueNavContainer : null; },
    querySelectorAll(selector) {
      return {
        '#leagueNavContainer .league-tab-btn': leagueButtons,
        '#quickCategories [data-filter-league]': quickCategoryButtons,
        '#tournamentNav [data-tournament]': tournamentButtons,
        '#otherSportsNav [data-other-sport]': sportButtons,
        '.sz-primary-nav [data-primary-section]': sectionLinks
      }[selector] || [];
    },
    addEventListener(type, handler) { documentEvents[type] = handler; }
  };
  nodes.tournamentNav.querySelectorAll = selector => selector === '[data-tournament]' ? tournamentButtons : [];
  nodes.otherSportsNav.querySelectorAll = selector => selector === '[data-other-sport]' ? sportButtons : [];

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

  return { nodes, errors, requests, window, controls: { leagueButtons, quickCategoryButtons, tournamentButtons, sectionLinks } };
}

function createAdminPage() {
  const nodes = new Map();
  const makeNode = () => {
    const node = createNode();
    node.appendChild = () => {};
    node.remove = () => {};
    node.reset = () => {};
    return node;
  };
  const document = {
    getElementById(id) {
      if (!nodes.has(id)) nodes.set(id, makeNode());
      return nodes.get(id);
    },
    createElement() { return makeNode(); },
    addEventListener() {}
  };
  const values = new Map();
  const localStorage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); }
  };
  const window = { dispatchEvent() {} };
  runInNewContext(categoriesConfigSource, { window });
  const context = {
    document,
    window,
    localStorage,
    console: { error() {} },
    setTimeout() {}
  };
  runInNewContext(adminScriptSource, context);
  return { context, nodes, values, window };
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

test('shared category config owns competition, section, sport, and page filter options', () => {
  const window = {};
  runInNewContext(categoriesConfigSource, { window });
  const categories = window.SZ_CATEGORIES;
  const requiredCompetitions = ['world-cup', 'afcon', 'asian-cup', 'euro', 'copa-america', 'europa-league', 'conference-league'];
  const expectedCompetitionLabels = [
    'البطولة برو', 'الدوري الإسباني', 'الدوري الإنجليزي', 'الدوري الإيطالي', 'الدوري الألماني', 'الدوري الفرنسي',
    'دوري أبطال أوروبا', 'الدوري الأوروبي', 'دوري المؤتمر الأوروبي', 'كأس العالم', 'كأس إفريقيا', 'كأس آسيا',
    'كأس أوروبا', 'كوبا أمريكا', 'الكرة العربية', 'دولي'
  ];
  const expectedSports = [
    ['volleyball', 'كرة الطائرة'],
    ['handball', 'كرة اليد'],
    ['basketball', 'السلة'],
    ['futsal', 'داخل القاعة'],
    ['boxing', 'الملاكمة'],
    ['athletics', 'ألعاب القوى']
  ];

  assert.ok(categories, 'the browser config exposes window.SZ_CATEGORIES');
  assert.deepEqual(JSON.parse(JSON.stringify(categories.competitions.filter(item => requiredCompetitions.includes(item.id)).map(item => item.id).sort())), requiredCompetitions.sort());
  assert.deepEqual(JSON.parse(JSON.stringify(categories.competitions.map(item => item.label))), expectedCompetitionLabels);
  assert.deepEqual(JSON.parse(JSON.stringify(categories.primarySections.map(item => item.label))), ['كرة القدم', 'البطولات', 'المنتخب المغربي', 'رياضات أخرى']);
  assert.deepEqual(JSON.parse(JSON.stringify(categories.otherSports.map(({ id, label }) => [id, label]))), expectedSports);
  assert.deepEqual(
    [...new Set(categories.competitions.map(item => item.apiCode).filter(Boolean))].sort(),
    ['BL1', 'CL', 'ECL', 'EL', 'FL1', 'PD', 'PL', 'SA']
  );
  for (const item of categories.articleCategories) {
    assert.deepEqual(
      JSON.parse(JSON.stringify(categories.articleCategoryFor(item.id))),
      JSON.parse(JSON.stringify(item)),
      `${item.id} has a canonical admin mapping`
    );
    assert.equal(item.category, item.label);
    assert.equal(item.categorySlug, item.id);
    assert.equal(item.league, item.id);
  }
  assert.ok(categories.articleCategories.some(item => item.id === 'morocco'), 'Morocco is publishable');
  assert.deepEqual(
    JSON.parse(JSON.stringify(categories.articleCategories.filter(item => categories.otherSportFor(item.id)).map(item => item.id))),
    expectedSports.map(([id]) => id)
  );

  const select = { innerHTML: '' };
  const navigation = { innerHTML: '' };
  const tiles = { innerHTML: '', querySelector: () => ({ outerHTML: '<h3>Sections</h3>' }) };
  categories.renderCompetitionControls({
    getElementById(id) {
      return { categoryFilterSelect: select, leagueNavContainer: navigation, quickCategories: tiles }[id] || null;
    }
  });
  for (const id of requiredCompetitions) {
    assert.ok(select.innerHTML.includes(`value="${id}"`), `${id} appears in the shared dropdown`);
    assert.ok(navigation.innerHTML.includes(`data-league="${id}"`), `${id} appears in navigation`);
    assert.ok(tiles.innerHTML.includes(`data-filter-league="${id}"`), `${id} appears in the section tiles`);
  }

  const sportsNavigation = { innerHTML: '' };
  const tournamentNavigation = { innerHTML: '' };
  const sectionLinks = categories.primarySections.map(item => ({ dataset: { primarySection: item.id }, textContent: '' }));
  categories.renderSectionControls({
    querySelector(selector) {
      return {
        '#otherSportsNav .sz-other-sports-nav-inner': sportsNavigation,
        '#tournamentNav .sz-other-sports-nav-inner': tournamentNavigation
      }[selector] || null;
    },
    querySelectorAll() { return sectionLinks; }
  });
  const sportIds = [...sportsNavigation.innerHTML.matchAll(/data-other-sport="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(sportIds, expectedSports.map(([id]) => id));
  const tournamentIds = [...tournamentNavigation.innerHTML.matchAll(/data-tournament="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(tournamentIds, ['all', ...categories.competitions.map(item => item.id)]);
  assert.deepEqual(JSON.parse(JSON.stringify(sectionLinks.map(link => link.textContent))), ['كرة القدم', 'البطولات', 'المنتخب المغربي', 'رياضات أخرى']);

  const indexConfig = indexSource.indexOf('js/categories-config.js');
  const indexApp = indexSource.indexOf('js/app.js');
  const newsConfig = newsSource.indexOf('js/categories-config.js');
  const newsApp = newsSource.indexOf('js/app.js');
  assert.ok(indexConfig >= 0 && indexConfig < indexApp, 'index loads the shared config before app.js');
  assert.ok(newsConfig >= 0 && newsConfig < newsApp, 'news loads the shared config before app.js');
  assert.ok(indexSource.includes('data-primary-section="competitions"'), 'the tournament tab is a primary section');
  assert.ok(indexSource.includes('id="tournamentNav"'), 'the tournament section has its own sub-filter bar');
  assert.ok(indexSource.includes('id="quickCategories"'), 'quick category filters use the shared quickCategories target');
  assert.ok(appBundleSource.includes('window.SZ_CATEGORIES'), 'app-bundle.js consumes the shared config');
  assert.ok(appBundleSource.includes('SZ_CATEGORIES.matchesCompetition'), 'app-bundle.js uses shared competition matching');
  assert.ok(appBundleSource.includes('item.apiCode === apiLeague'), 'app-bundle.js recognizes every configured standings competition');
  assert.match(appBundleSource, /\bEL:\s*\{/);
  assert.match(appBundleSource, /\bECL:\s*\{/);
});

test('tournament sub-filter and quick categories stay synchronized while filtering canonical articles', async () => {
  const app = createPage({
    payload: {
      news: [
        { id: 'spanish', title: 'Spanish tournament story', league: 'PD', categorySlug: 'PD' },
        { id: 'english', title: 'English tournament story', league: 'PL', categorySlug: 'PL' },
        { id: 'volleyball', title: 'Volleyball story', sport: 'volleyball' }
      ]
    }
  });
  await settle();

  app.controls.sectionLinks.find(link => link.dataset.primarySection === 'competitions').handlers.click({ preventDefault() {} });
  assert.equal(app.window.szAppController.state.primarySection, 'competitions');
  assert.equal(app.nodes.tournamentNav.hidden, false);
  app.controls.tournamentButtons.find(button => button.dataset.tournament === 'PD').handlers.click();

  let rendered = app.nodes.heroArticleContainer.innerHTML + app.nodes.newsGridContainer.innerHTML;
  assert.equal(app.window.szAppController.state.activeLeague, 'PD');
  assert.ok(rendered.includes('Spanish tournament story'));
  assert.ok(!rendered.includes('English tournament story'));
  assert.ok(!rendered.includes('Volleyball story'));
  assert.equal(app.nodes.categoryFilterSelect.value, 'PD');
  assert.equal(app.controls.tournamentButtons.find(button => button.dataset.tournament === 'PD').attributes['aria-pressed'], 'true');
  assert.equal(app.controls.quickCategoryButtons.find(button => button.dataset.filterLeague === 'PD').classList.states['is-active'], true);

  app.controls.quickCategoryButtons.find(button => button.dataset.filterLeague === 'PL').handlers.click();
  rendered = app.nodes.heroArticleContainer.innerHTML + app.nodes.newsGridContainer.innerHTML;
  assert.equal(app.window.szAppController.state.primarySection, 'competitions');
  assert.equal(app.window.szAppController.state.activeLeague, 'PL');
  assert.ok(rendered.includes('English tournament story'));
  assert.ok(!rendered.includes('Spanish tournament story'));
  assert.equal(app.nodes.categoryFilterSelect.value, 'PL');
  assert.equal(app.controls.tournamentButtons.find(button => button.dataset.tournament === 'PL').attributes['aria-pressed'], 'true');
  assert.equal(app.controls.quickCategoryButtons.find(button => button.dataset.filterLeague === 'PL').classList.states['is-active'], true);
});

test('admin category controls publish, filter, and edit canonical competition and section metadata', () => {
  const { context, nodes, values, window } = createAdminPage();
  const categories = window.SZ_CATEGORIES;
  context.populateAdminCategoryControls();
  [
    'news-input-title', 'news-input-image', 'news-input-author', 'news-input-source',
    'news-input-keywords', 'news-input-summary', 'news-input-content', 'news-input-is-hero',
    'form-publish-news', 'admin-news-list', 'news-count-badge', 'admin-ticker-list',
    'admin-matches-list', 'toast-container'
  ].forEach(id => context.document.getElementById(id));

  const publishOptions = nodes.get('news-input-category').innerHTML;
  const filterOptions = nodes.get('news-filter-category').innerHTML;
  for (const category of categories.articleCategories) {
    assert.ok(publishOptions.includes(`value="${category.id}"`), `${category.id} is available for publishing`);
    assert.ok(filterOptions.includes(`value="${category.id}"`), `${category.id} is available for filtering`);
  }
  assert.ok(adminSource.indexOf('js/categories-config.js') < adminSource.indexOf('const SZ_CATEGORIES = window.SZ_CATEGORIES'));
  assert.match(adminSource, /fetch\('\/data\/sportsData\.json'\)/);

  nodes.get('news-input-category').value = 'conference-league';
  nodes.get('news-input-title').value = 'Conference League report';
  nodes.get('news-input-image').value = 'https://example.test/report.jpg';
  nodes.get('news-input-author').value = 'Editor';
  nodes.get('news-input-source').value = 'https://example.test/source';
  nodes.get('news-input-keywords').value = 'final, football';
  nodes.get('news-input-summary').value = 'A concise summary';
  nodes.get('news-input-content').value = 'The full story';
  nodes.get('news-input-is-hero').checked = false;
  context.handlePublishNews({ preventDefault() {} });

  const published = JSON.parse(values.get('sz_manual_posts'))[0];
  assert.equal(published.category, 'دوري المؤتمر الأوروبي');
  assert.equal(published.categorySlug, 'conference-league');
  assert.equal(published.league, 'conference-league');
  assert.equal(published.title, 'Conference League report');
  assert.equal(published.sourceUrl, 'https://example.test/source');
  assert.equal(published.content, 'The full story');
  assert.match(nodes.get('admin-news-list').innerHTML, /data-edit-article-category=/);

  nodes.get('news-filter-category').value = 'conference-league';
  context.renderAdminDashboard();
  assert.match(nodes.get('admin-news-list').innerHTML, /Conference League report/);
  nodes.get('news-filter-category').value = 'CL';
  context.renderAdminDashboard();
  assert.doesNotMatch(nodes.get('admin-news-list').innerHTML, /Conference League report/);

  context.handleEditNewsCategory(published.id, 'volleyball');
  const edited = JSON.parse(values.get('sz_manual_posts'))[0];
  assert.equal(edited.category, 'كرة الطائرة');
  assert.equal(edited.categorySlug, 'volleyball');
  assert.equal(edited.league, 'volleyball');
  assert.equal(edited.sport, 'volleyball');
  assert.equal(edited.title, published.title);
  assert.equal(edited.content, published.content);
  assert.equal(categories.matchesArticleCategory(edited, 'volleyball'), true);
  context.handleEditNewsCategory(published.id, 'morocco');
  const moroccoEdited = JSON.parse(values.get('sz_manual_posts'))[0];
  assert.equal(moroccoEdited.category, 'المنتخب المغربي');
  assert.equal(moroccoEdited.categorySlug, 'morocco');
  assert.equal(moroccoEdited.league, 'morocco');
  assert.equal(moroccoEdited.sport, undefined);
  assert.equal(moroccoEdited.sourceUrl, published.sourceUrl);
  assert.equal(categories.matchesArticleCategory(moroccoEdited, 'morocco'), true);
});

test('canonical sports data contains only the retained manual articles, with no demo news', () => {
  assert.ok(publishedSportsData.news.length > 0);
  assert.ok(publishedSportsData.news.every(article => article.isManual === true));
  assert.ok(publishedSportsData.news.every(article => !/demo|sample|placeholder/i.test(article.title || '')));
});

test('canonical and protected data files retain their exact existing content', () => {
  for (const [path, expectedHash] of Object.entries(protectedDataHashes)) {
    const content = readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    assert.equal(createHash('sha256').update(content).digest('hex'), expectedHash, `${path} remains unchanged`);
  }
});

test('new competition slugs normalize and isolate their news filters', async () => {
  const newCompetitions = [
    ['world-cup', 'FIFA World Cup'],
    ['afcon', 'كأس الأمم الإفريقية'],
    ['asian-cup', 'AFC Asian Cup'],
    ['euro', 'UEFA Euro'],
    ['copa-america', 'Copa América'],
    ['europa-league', 'EL'],
    ['conference-league', 'ECL']
  ];
  const articles = newCompetitions.map(([id], index) => ({
    id: `competition-${index}`,
    title: `Competition article ${id}END`,
    league: id,
    categorySlug: id
  }));

  for (const [index, [id, alias]] of newCompetitions.entries()) {
    const window = {};
    runInNewContext(categoriesConfigSource, { window });
    assert.equal(window.SZ_CATEGORIES.normalizeCompetition(alias), id);
    const app = createPage({ payload: { news: articles } });
    await settle();
    app.window.szAppController.switchLeague(id);
    const rendered = app.nodes.heroArticleContainer.innerHTML + app.nodes.newsGridContainer.innerHTML;
    assert.ok(rendered.includes(`Competition article ${id}END`), `${id} renders its matching article`);
    for (const [otherIndex, [otherId]] of newCompetitions.entries()) {
      if (otherIndex !== index) assert.ok(!rendered.includes(`Competition article ${otherId}END`), `${id} excludes ${otherId}`);
    }
  }
});

test('botola remains news-only and GMT/timezone plus eight standings leagues remain configured', async () => {
  const app = createPage({
    payload: { news: [{ id: 'botola-news', title: 'Botola story', league: 'البطولة برو' }] }
  });
  await settle();
  app.window.szAppController.switchLeague('botola');

  assert.equal(app.window.szAppController.state.activeLeague, 'botola');
  assert.equal(app.nodes.tickerMatchesSection.classList.states.hidden, true);
  assert.equal(app.nodes.matchScheduleWidget.classList.states.hidden, true);
  assert.equal(app.nodes.standingsWidget.classList.states.hidden, true);
  assert.equal(app.requests.length, 1, 'only the canonical article source is requested for news-only Botola');
  assert.match(indexSource, /توقيت GMT/);
  assert.match(newsSource, /توقيت المغرب GMT/);
  assert.match(appSource, /timeZone: 'UTC'/);
  assert.match(appSource, / GMT/);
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
