import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const categoriesSource = readFileSync(new URL('../js/categories-config.js', import.meta.url), 'utf8');
const categoriesWindow = {};
runInNewContext(categoriesSource, { window: categoriesWindow });
const categories = categoriesWindow.SZ_CATEGORIES;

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

test('every API-backed competition uses the provider code in both sports pages', () => {
  const apiCodes = categories.competitions
    .filter(competition => competition.apiCode)
    .map(competition => competition.apiCode);

  assert.deepEqual([...apiCodes], ['PD', 'PL', 'SA', 'BL1', 'FL1', 'CL', 'EL', 'ECL']);

  for (const page of ['matches.html', 'standings.html']) {
    const html = readFileSync(new URL(`../${page}`, import.meta.url), 'utf8');
    for (const code of apiCodes) {
      assert.match(html, new RegExp(`data-league="${code}"`), `${page} must offer ${code}`);
    }
  }

  assert.equal(categories.apiLeagueForFilter('seriea'), 'SA');
  assert.equal(categories.apiLeagueForFilter('bundesliga'), 'BL1');
  assert.equal(categories.apiLeagueForFilter('ligue1'), 'FL1');
  assert.equal(categories.apiLeagueForFilter('botola'), null);
});

test('standalone pages do not relabel unsupported leagues as live match or standings feeds', () => {
  const matches = readFileSync(new URL('../matches.html', import.meta.url), 'utf8');
  const standings = readFileSync(new URL('../standings.html', import.meta.url), 'utf8');

  for (const code of ['world-cup', 'afcon', 'asian-cup', 'euro', 'copa-america', 'arab', 'international']) {
    assert.doesNotMatch(matches, new RegExp(`data-league="${code}"`));
    assert.doesNotMatch(standings, new RegExp(`data-league="${code}"`));
  }
});
