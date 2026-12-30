import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const categoriesSource = readFileSync(new URL('../js/categories-config.js', import.meta.url), 'utf8');
const hubSource = readFileSync(new URL('../js/competitions.js', import.meta.url), 'utf8');

async function loadHub(search, { fail = [], articles = [], matches = [], standings = [] } = {}) {
  const ids = ['hub-title', 'hub-intro', 'competition-list', 'competition-content', 'hub-standings', 'hub-results', 'hub-live-section', 'hub-live', 'hub-fixtures', 'hub-articles'];
  const nodes = Object.fromEntries(ids.map(id => [id, { innerHTML: '', textContent: '', hidden: true }]));
  const requests = [];
  const window = { SZArticleStore: { listPublished: async () => articles } };
  runInNewContext(categoriesSource, { window });
  const fetch = async url => {
    requests.push(url);
    if (fail.some(part => url.includes(part))) return { ok: false, status: 403 };
    const data = url.includes('type=standings') ? { standings } : url.includes('type=matches') ? { matches } : { news: [] };
    return { ok: true, json: async () => data };
  };
  const document = { getElementById: id => nodes[id], title: '' };
  runInNewContext(hubSource, { window, document, location: { search }, URLSearchParams, fetch, Intl, Date, Promise, Set });
  for (let i = 0; i < 6; i++) await new Promise(resolve => setImmediate(resolve));
  return { nodes, requests };
}

test('hub offers only supported competitions and rejects unknown URLs', async () => {
  const list = await loadHub('');
  assert.match(list.nodes['competition-list'].innerHTML, /league=PL/);
  assert.doesNotMatch(list.nodes['competition-list'].innerHTML, /league=europa-league|league=conference-league|league=botola/);
  const unknown = await loadHub('?league=EL');
  assert.match(unknown.nodes['hub-intro'].textContent, /غير متاحة/);
  assert.equal(unknown.requests.length, 0);
});

test('competition shows its provider data and only related articles', async () => {
  const page = await loadHub('?league=PL', {
    standings: [{ type: 'TOTAL', table: [{ position: 1, team: { name: 'First', crest: 'https://example.test/crest.svg' }, goalsFor: 9, goalsAgainst: 4, points: 12 }] }],
    matches: [
      { status: 'FINISHED', utcDate: '2020-01-01T10:00:00Z', homeTeam: { name: 'Home', crest: 'https://example.test/home.svg' }, awayTeam: { name: 'Away', crest: 'https://cdn-icons-png.flaticon.com/512/53/53283.png' }, score: { fullTime: { home: 2, away: 1 } } },
      { status: 'IN_PLAY', utcDate: '2020-01-02T10:00:00Z', homeTeam: { name: 'Live' }, score: { fullTime: { home: 1, away: 0 } } },
      { status: 'TIMED', utcDate: '2099-01-01T10:00:00Z', homeTeam: { name: 'Next' }, awayTeam: { name: 'Other' } },
      { status: 'POSTPONED', utcDate: '2099-01-02T10:00:00Z', homeTeam: { name: 'Postponed' } }
    ],
    articles: [
      { id: 'one', title: 'Related', league: 'PL' },
      { id: 'two', title: 'Unrelated', league: 'PD' },
      { id: 'three', title: 'Substring', category: 'Premier League commentary' },
      { id: 'four', title: 'Conflict', league: 'PD', category: 'Premier League' }
    ]
  });
  assert.ok(page.requests.some(url => url.includes('league=PL&type=standings')));
  assert.ok(page.requests.some(url => url.includes('league=PL&type=matches')));
  assert.match(page.nodes['hub-standings'].innerHTML, /First/);
  assert.match(page.nodes['hub-results'].innerHTML, /Home.*2 - 1.*Away/s);
  assert.match(page.nodes['hub-results'].innerHTML, /home\.svg/);
  assert.doesNotMatch(page.nodes['hub-results'].innerHTML, /flaticon/);
  assert.match(page.nodes['hub-standings'].innerHTML, /crest\.svg/);
  assert.match(page.nodes['hub-standings'].innerHTML, /data-label="له" aria-label="له 9">9<\/td>/);
  assert.match(page.nodes['hub-standings'].innerHTML, /data-label="عليه" aria-label="عليه 4">4<\/td>/);
  assert.match(page.nodes['hub-standings'].innerHTML, /aria-label="لعب —">—<\/td>/);
  assert.match(page.nodes['hub-results'].innerHTML, /الشعار غير متاح/);
  assert.match(page.nodes['hub-fixtures'].innerHTML, /Next/);
  assert.match(page.nodes['hub-fixtures'].innerHTML, /Postponed/);
  assert.match(page.nodes['hub-fixtures'].innerHTML, /مؤجلة/);
  assert.match(page.nodes['hub-fixtures'].innerHTML, /الموعد السابق/);
  assert.match(page.nodes['hub-fixtures'].innerHTML, /10:00/);
  assert.match(page.nodes['hub-live'].innerHTML, /Live.*1 - 0/s);
  assert.doesNotMatch(page.nodes['hub-fixtures'].innerHTML, /Live/);
  assert.equal(page.nodes['hub-live-section'].hidden, false);
  assert.match(page.nodes['hub-articles'].innerHTML, /Related/);
  assert.doesNotMatch(page.nodes['hub-articles'].innerHTML, /Unrelated/);
  assert.doesNotMatch(page.nodes['hub-articles'].innerHTML, /Substring|Conflict/);
});

test('provider failures are visible and do not invent results', async () => {
  const page = await loadHub('?league=PL', { fail: ['type=matches', 'type=standings'] });
  assert.match(page.nodes['hub-standings'].innerHTML, /تعذر تحميل الترتيب/);
  assert.match(page.nodes['hub-results'].textContent, /تعذر تحميل النتائج/);
  assert.match(page.nodes['hub-fixtures'].textContent, /تعذر تحميل المواعيد/);
});
