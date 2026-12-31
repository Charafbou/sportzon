import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import sportsHandler from '../api/sports.js';

const categoriesSource = readFileSync(new URL('../js/categories-config.js', import.meta.url), 'utf8');
const appSource = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
const stylesSource = readFileSync(new URL('../css/style.css', import.meta.url), 'utf8');
const matchesPageSource = readFileSync(new URL('../matches.html', import.meta.url), 'utf8');
const newsPageSource = readFileSync(new URL('../news.html', import.meta.url), 'utf8');
const standingsPageSource = readFileSync(new URL('../standings.html', import.meta.url), 'utf8');
const categoriesWindow = {};
runInNewContext(categoriesSource, { window: categoriesWindow });
const categories = categoriesWindow.SZ_CATEGORIES;

function createNode() {
  return {
    dataset: {},
    style: {},
    attributes: {},
    innerHTML: '',
    textContent: '',
    hidden: false,
    value: '',
    classList: { toggle() {}, add() {}, remove() {} },
    addEventListener() {},
    setAttribute(name, value) { this.attributes[name] = value; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    getBoundingClientRect() { return { top: 0 }; }
  };
}

function createSportsPage(page, { failureStatuses = {}, emptyStandingsLeagues = [], matchStatus = 'FINISHED', initialCache = [], standingsRows } = {}) {
  const nodes = Object.fromEntries([
    'categoryFilterSelect', 'leagueNavContainer', 'quickCategories', 'otherSportsNav', 'tournamentNav',
    'mainHomeView', 'singleArticleView', 'primarySectionHeading', 'primarySectionHeadingTitle',
    'primarySectionHeadingDescription', 'homeNewsLayout', 'videos', 'tickerMatchesSection',
    'matchScheduleWidget', 'standingsWidget', 'breakingNewsStrip', 'breakingNewsHeadline',
    'article-data-status', 'standingsTableBody', 'currentLeagueStandingsTitle', 'tickerMatchesContainer',
    'todayMatchesWidget', 'heroArticleContainer', 'newsGridContainer', 'trendingNewsWidget',
    'liveMatchCount', 'liveMatchCountText'
  ].map(id => [id, createNode()]));
  nodes.quickCategories.querySelector = () => null;

  const competitionButtons = categories.competitions.map(competition => {
    const button = createNode();
    button.dataset.league = competition.id;
    return button;
  });
  const primaryNavigation = createNode();
  const sectionHeading = createNode();
  const otherSportsNavigation = createNode();
  const tournamentNavigation = createNode();
  const dateButtons = [];
  const documentEvents = {};
  const requests = [];
  const cache = new Map(initialCache);
  const emptyStandings = new Set(emptyStandingsLeagues);
  const today = new Date().toISOString().slice(0, 10);

  const document = {
    body: { dataset: { page }, hidden: false },
    readyState: 'loading',
    head: { appendChild() {} },
    getElementById(id) { return nodes[id] || null; },
    querySelector(selector) {
      return {
        '.sz-league-nav': nodes.leagueNavContainer,
        '#otherSportsNav .sz-other-sports-nav-inner': otherSportsNavigation,
        '#tournamentNav .sz-other-sports-nav-inner': tournamentNavigation
      }[selector] || null;
    },
    querySelectorAll(selector) {
      return {
        '#leagueNavContainer .league-tab-btn': competitionButtons,
        '#quickCategories [data-filter-league]': [],
        '#tournamentNav [data-tournament]': [],
        '#otherSportsNav [data-other-sport]': [],
        '.sz-primary-nav [data-primary-section]': [],
        '#dateTabsContainer .date-tab-btn': dateButtons,
        '.mini-leagues [data-league]': []
      }[selector] || [];
    },
    addEventListener(type, callback) { documentEvents[type] = callback; }
  };

  async function fetch(url, options) {
    const parsedUrl = new URL(url, 'https://sportzon.test');
    requests.push({ url: parsedUrl, options });
    if (parsedUrl.pathname === '/api/sports') {
      const type = parsedUrl.searchParams.get('type');
      const league = parsedUrl.searchParams.get('league');
      if (failureStatuses[league]) {
        return { ok: false, status: failureStatuses[league], json: async () => ({}) };
      }
      const payload = type === 'standings'
        ? {
            standings: [{
              type: 'TOTAL',
              table: emptyStandings.has(league) ? [] : standingsRows || [
                { position: 2, team: { name: `runner-up-${league}-team`, crest: `https://example.test/${league}-2.svg` }, playedGames: 8, won: 7, draw: 0, lost: 1, points: 30, goalsFor: 20, goalsAgainst: 2, goalDifference: 18 },
                { position: 1, team: { name: `leader-${league}-team`, crest: `https://example.test/${league}-1.svg` }, playedGames: 8, won: 1, draw: 0, lost: 7, points: 3, goalsFor: 2, goalsAgainst: 20, goalDifference: -18 }
              ]
            }]
          }
        : {
            matches: [{
              id: league,
              status: matchStatus,
              utcDate: `${today}T12:00:00Z`,
              competition: { name: league, emblem: `https://example.test/${league}.svg` },
              homeTeam: { name: `home-${league}-team`, crest: `https://example.test/${league}-home.svg` },
              awayTeam: { name: `away-${league}-team`, crest: `https://example.test/${league}-away.svg` },
              score: { fullTime: { home: 1, away: 0 } }
            }]
          };
      return { ok: true, status: 200, json: async () => payload };
    }
    return { ok: true, status: 200, json: async () => ({ news: [] }) };
  }

  const window = {
    innerHeight: 800,
    SZArticleStore: { listPublished: async () => [], listBreakingActive: async () => [] },
    addEventListener() {},
    scrollTo() {},
    open() {},
    matchMedia() { return { matches: false }; }
  };
  runInNewContext(categoriesSource, { window });
  runInNewContext(appSource, {
    document,
    window,
    location: { hostname: 'preview.sportzon.test', pathname: `/${page}.html`, search: '', hash: '' },
    history: { pushState() {} },
    URLSearchParams,
    localStorage: {
      getItem(key) { return cache.get(key) || null; },
      setItem(key, value) { cache.set(key, value); }
    },
    fetch,
    console: { error() {}, warn() {}, log() {} },
    Intl,
    Date,
    Promise,
    Map,
    Set,
    setInterval() { return 1; },
    clearInterval() {}
  });
  documentEvents.DOMContentLoaded();

  return { window, nodes, requests };
}

async function settleSportsPage() {
  for (let index = 0; index < 5; index++) {
    await new Promise(resolve => setImmediate(resolve));
  }
}

test('matches and standings pages load category mappings before the app controller', () => {
  for (const page of ['matches.html', 'standings.html']) {
    const html = readFileSync(new URL(`../${page}`, import.meta.url), 'utf8');
    const categoriesScript = html.indexOf('js/categories-config.js');
    const appScript = html.indexOf('js/app.js');

    assert.ok(categoriesScript >= 0, `${page} must load category mappings`);
    assert.ok(appScript > categoriesScript, `${page} must load category mappings before app.js`);
    assert.match(html, /<html lang="ar" dir="rtl"/);
  }
});

test('sports pages offer only competitions currently available from the provider', () => {
  const apiCodes = categories.competitions
    .filter(competition => competition.apiCode)
    .map(competition => competition.apiCode);

  assert.deepEqual([...apiCodes], ['PD', 'PL', 'SA', 'BL1', 'FL1', 'CL', 'EL', 'ECL']);

  for (const page of ['matches.html', 'standings.html']) {
    const html = readFileSync(new URL(`../${page}`, import.meta.url), 'utf8');
    for (const code of apiCodes.filter(code => !['EL', 'ECL'].includes(code))) {
      assert.match(html, new RegExp(`data-league="${code}"`), `${page} must offer ${code}`);
    }
    for (const code of ['EL', 'ECL', 'botola']) {
      assert.doesNotMatch(html, new RegExp(`data-league="${code}"`));
    }
  }

  assert.equal(categories.apiLeagueForFilter('seriea'), 'SA');
  assert.equal(categories.apiLeagueForFilter('bundesliga'), 'BL1');
  assert.equal(categories.apiLeagueForFilter('ligue1'), 'FL1');
  assert.equal(categories.apiLeagueForFilter('botola'), null);
});

test('each provider league ID requests and renders only its own matches and standings', async () => {
  const apiCompetitions = categories.competitions.filter(competition => competition.apiCode && !['EL', 'ECL'].includes(competition.apiCode));
  const page = createSportsPage('matches');
  const standingsPage = createSportsPage('standings');
  await settleSportsPage();

  for (const competition of apiCompetitions) {
    page.window.szAppController.switchLeague(competition.id);
    standingsPage.window.szAppController.switchLeague(competition.id);
    await settleSportsPage();

    const matchesRequest = page.requests.find(request =>
      request.url.pathname === '/api/sports' &&
      request.url.searchParams.get('type') === 'matches' &&
      request.url.searchParams.get('league') === competition.apiCode
    );
    const standingsRequest = standingsPage.requests.find(request =>
      request.url.pathname === '/api/sports' &&
      request.url.searchParams.get('type') === 'standings' &&
      request.url.searchParams.get('league') === competition.apiCode
    );

    assert.ok(matchesRequest, `${competition.id} should request matches for ${competition.apiCode}`);
    assert.ok(standingsRequest, `${competition.id} should request standings for ${competition.apiCode}`);
    assert.match(page.nodes.todayMatchesWidget.innerHTML, new RegExp(`home-${competition.apiCode}-team`));
    assert.match(standingsPage.nodes.standingsTableBody.innerHTML, new RegExp(`leader-${competition.apiCode}-team`));
    for (const otherCompetition of apiCompetitions.filter(item => item.apiCode !== competition.apiCode)) {
      assert.ok(
        !page.nodes.todayMatchesWidget.innerHTML.includes(`home-${otherCompetition.apiCode}-team`),
        `${competition.apiCode} matches included ${otherCompetition.apiCode}: ${page.nodes.todayMatchesWidget.innerHTML}`
      );
      assert.ok(
        !standingsPage.nodes.standingsTableBody.innerHTML.includes(`leader-${otherCompetition.apiCode}-team`),
        `${competition.apiCode} standings included ${otherCompetition.apiCode}: ${standingsPage.nodes.standingsTableBody.innerHTML}`
      );
    }
  }
});

test('all matches include supported competitions and disclose partial failures', async () => {
  const page = createSportsPage('matches', { failureStatuses: { PD: 403 } });
  await settleSportsPage();
  for (const code of ['PL', 'SA', 'BL1', 'FL1', 'CL']) {
    assert.match(page.nodes.todayMatchesWidget.innerHTML, new RegExp(`home-${code}-team`));
  }
  assert.match(page.nodes.todayMatchesWidget.innerHTML, /النتائج المعروضة غير مكتملة/);
  assert.match(page.nodes.tickerMatchesContainer.innerHTML, /<b dir="ltr"/);
  assert.ok(!page.requests.some(request => ['EL', 'ECL'].includes(request.url.searchParams.get('league'))));
});

test('news filters never request match or standings data', async () => {
  const page = createSportsPage('news');
  await settleSportsPage();
  page.window.szAppController.switchLeague('PL');
  await settleSportsPage();
  assert.ok(!page.requests.some(request => request.url.pathname === '/api/sports'));
});

test('postponed fixtures are labelled rather than shown as scheduled', async () => {
  const page = createSportsPage('matches', { matchStatus: 'POSTPONED' });
  await settleSportsPage();
  assert.match(page.nodes.todayMatchesWidget.innerHTML, /مؤجلة/);
  assert.match(page.nodes.todayMatchesWidget.innerHTML, /الموعد السابق/);
  assert.match(page.nodes.todayMatchesWidget.innerHTML, /GMT/);
  assert.doesNotMatch(page.nodes.todayMatchesWidget.innerHTML, /انتهت/);
});

test('live match count is derived from loaded matches', async () => {
  const page = createSportsPage('matches', { matchStatus: 'IN_PLAY' });
  await settleSportsPage();
  assert.equal(page.nodes.liveMatchCountText.textContent, 'LIVE (6)');
  assert.equal(page.nodes.liveMatchCount.hidden, false);
  page.window.szAppController.switchDateTab('tomorrow');
  assert.equal(page.nodes.liveMatchCountText.textContent, 'LIVE (6)');
  assert.equal(page.nodes.liveMatchCount.hidden, false);
});

test('expired match cache is not displayed after a provider failure', async () => {
  const from = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const to = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const key = `sz_api_matches_PL_${from}_${to}`;
  const stale = JSON.stringify({ timestamp: Date.now() - 3600000, data: { matches: [{
    id: 'stale', utcDate: `${new Date().toISOString().slice(0, 10)}T12:00:00Z`, status: 'FINISHED',
    homeTeam: { name: 'Stale Home' }, awayTeam: { name: 'Stale Away' }
  }] } });
  const page = createSportsPage('matches', { failureStatuses: { PL: 503 }, initialCache: [[key, stale]] });
  await settleSportsPage();
  assert.doesNotMatch(page.nodes.todayMatchesWidget.innerHTML, /Stale Home/);
  assert.match(page.nodes.todayMatchesWidget.innerHTML, /النتائج المعروضة غير مكتملة/);
});

test('empty, failed and unavailable sports responses never invent results', async () => {
  const page = createSportsPage('standings', {
    failureStatuses: { PD: 403 },
    emptyStandingsLeagues: ['CL']
  });
  await settleSportsPage();

  page.window.szAppController.switchLeague('CL');
  await settleSportsPage();
  assert.match(page.nodes.standingsTableBody.innerHTML, /لا تتوفر بيانات ترتيب لهذا الدوري أو الموسم/);

  page.window.szAppController.switchLeague('PD');
  await settleSportsPage();
  assert.match(page.nodes.standingsTableBody.innerHTML, /تعذر تحميل جدول الترتيب من مصدر البيانات/);
  page.window.szAppController.switchLeague('ECL');
  await settleSportsPage();
  assert.match(page.nodes.standingsTableBody.innerHTML, /غير متاحة من المصدر الحالي/);
  assert.ok(!page.requests.some(request => request.url.searchParams.get('league') === 'ECL'));
});

test('standings UI preserves provider order and retains all column values', async () => {
  const page = createSportsPage('standings');
  await settleSportsPage();
  const rowMarkup = page.nodes.standingsTableBody.innerHTML;

  assert.ok(rowMarkup.indexOf('runner-up-PL-team') < rowMarkup.indexOf('leader-PL-team'));
  for (const value of ['PL-1.svg', 'PL-2.svg', '>8</span>', '>1</span>', '>0</span>', '>7</span>', '>2</span>', '>20</span>', '>-18</span>', '>3</span>']) {
    assert.ok(rowMarkup.includes(value), `rendered standings should include ${value}`);
  }
  assert.ok(page.nodes.standingsTableBody.innerHTML.includes('leader-PL-team'));
});

test('standings display missing statistics as unavailable, not fabricated zeros', async () => {
  const page = createSportsPage('standings', { standingsRows: [
    { team: { name: 'Unknown' }, playedGames: 0, won: null, points: 0 }
  ] });
  await settleSportsPage();
  const cells = [...page.nodes.standingsTableBody.innerHTML.matchAll(/role="cell"[^>]*>([\s\S]*?)<\/span>/g)].map(match => match[1].trim());
  assert.equal(cells[0], '—');
  assert.deepEqual(cells.slice(3), ['0', '—', '—', '—', '—', '—', '—', '0']);
});

test('standings do not display generic fallback icons as club crests', async () => {
  const page = createSportsPage('standings', { standingsRows: [
    { position: 1, team: { name: 'Unknown', crest: 'https://cdn-icons-png.flaticon.com/512/53/53283.png' } }
  ] });
  await settleSportsPage();
  assert.doesNotMatch(page.nodes.standingsTableBody.innerHTML, /flaticon/);
  assert.match(page.nodes.standingsTableBody.innerHTML, /الشعار غير متاح/);
});

test('standings mobile cards retain accessible labeled statistics', () => {
  assert.match(standingsPageSource, /role="table"[^>]*aria-label="جدول ترتيب الدوري"/);
  assert.match(stylesSource, /@media \(max-width: 1100px\)[\s\S]*?#standingsTableContainer \{ overflow: visible/);
  assert.doesNotMatch(stylesSource, /body\[data-page="standings"\] \.standings-extra\s*\{[^}]*display:\s*none/s);
  assert.match(stylesSource, /body\[data-page="standings"\] \.standings-head,[\s\S]*?min-width:\s*45rem/);
  for (const heading of ['الشعار', 'الفريق', 'لعب (P)', 'فاز', 'تعادل', 'خسر', 'له', 'عليه', 'فارق الأهداف', 'النقاط (PTS)']) {
    assert.ok(standingsPageSource.includes(heading), `standings should retain ${heading}`);
  }
});

test('sports proxy preserves the provider standings positions and table order', async () => {
  const payload = {
    standings: [{
      type: 'TOTAL',
      table: [
        { position: 2, points: 30, goalsFor: 20, goalsAgainst: 2, team: { name: 'Second' } },
        { position: 1, points: 3, goalsFor: 2, goalsAgainst: 20, team: { name: 'First' } }
      ]
    }],
    table: []
  };
  const originalFetch = globalThis.fetch;
  let upstreamRequest;
  globalThis.fetch = async (url, options) => {
    upstreamRequest = { url: new URL(url), options };
    return { ok: true, status: 200, text: async () => JSON.stringify(payload) };
  };

  try {
    let responseBody;
    let responseStatus;
    const response = {
      setHeader() {},
      status(status) { responseStatus = status; return this; },
      json(body) { responseBody = body; return this; }
    };
    await sportsHandler({ method: 'GET', query: { type: 'standings', league: 'PL' } }, response);

    assert.equal(responseStatus, 200);
    assert.equal(upstreamRequest.url.pathname, '/v4/competitions/PL/standings');
    assert.equal(upstreamRequest.options.method, 'GET');
    assert.ok(upstreamRequest.options.headers['X-Auth-Token']);
    assert.equal(upstreamRequest.options.headers.Accept, 'application/json');
    assert.deepEqual(responseBody.standings[0].table.map(row => row.position), [2, 1]);
    assert.deepEqual(responseBody.table.map(row => row.position), [2, 1]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('articles interface keeps matches and standings links in the sports pages only', () => {
  assert.doesNotMatch(newsPageSource, /href=["']\.\/(?:matches|standings)\.html["']/);
  assert.match(matchesPageSource, /href=["']\.\/standings\.html["']/);
  assert.match(standingsPageSource, /href=["']\.\/matches\.html["']/);
});

test('standalone pages do not relabel unsupported leagues as live match or standings feeds', () => {
  const matches = readFileSync(new URL('../matches.html', import.meta.url), 'utf8');
  const standings = readFileSync(new URL('../standings.html', import.meta.url), 'utf8');

  for (const code of ['world-cup', 'afcon', 'asian-cup', 'euro', 'copa-america', 'arab', 'international']) {
    assert.doesNotMatch(matches, new RegExp(`data-league="${code}"`));
    assert.doesNotMatch(standings, new RegExp(`data-league="${code}"`));
  }
});
