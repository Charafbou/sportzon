/* SPORT ZONE homepage controller. Uses the same-origin /api/sports proxy. */
(function () {
  'use strict';

  const SZ_CATEGORIES = window.SZ_CATEGORIES;
  if (!SZ_CATEGORIES) throw new Error('js/categories-config.js must load before js/app.js');
  const CACHE_TTL_MS = 10 * 60 * 1000;
  const pendingRequests = new Map();
  const API_LEAGUES = ['PL', 'PD', 'SA', 'BL1', 'FL1', 'CL'];
  const API_LEAGUE_FOR_FILTER = Object.fromEntries(SZ_CATEGORIES.competitions
    .filter(item => item.apiCode && item.apiCode !== item.id)
    .map(item => [item.id, item.apiCode]));
  const ENABLE_LIVE_API = !['localhost', '127.0.0.1'].includes(location.hostname);
  const FALLBACK_IMAGE = './assets/sport-zone-default.svg';
  const FALLBACK_CREST = 'https://cdn-icons-png.flaticon.com/512/53/53283.png';
  const teamCrest = (src, className = '') => {
    const available = src && src !== FALLBACK_CREST;
    return `<span class="team-crest">${available ? `<img src="${escapeHTML(src)}" alt="" ${className ? `class="${className}"` : ''} onerror="this.style.display='none';this.nextElementSibling.hidden=false">` : ''}<span class="team-crest-fallback" aria-label="الشعار غير متاح"${available ? ' hidden' : ''}>—</span></span>`;
  };
  const SPORTS_DATA_STORAGE_KEY = 'sz_sports_data_v5';
  const MANUAL_POSTS_STORAGE_KEY = 'sz_manual_posts';
  const BREAKING_REFRESH_MS = 60 * 1000;
  const LEAGUE_NAMES = {
    all: SZ_CATEGORIES.all.label,
    ...Object.fromEntries(SZ_CATEGORIES.competitions.map(item => [item.id, `${item.label}${item.icon ? ` ${item.icon}` : ''}`]))
  };
  const SPORT_METADATA_FIELDS = ['sport', 'sports', 'sportType', 'sportsType', 'sport_type', 'sportCategory', 'sportName', 'type', 'category', 'categorySlug', 'tag', 'tags'];
  const state = { primarySection: 'football', activeOtherSport: 'volleyball', activeLeague: 'all', selectedDateFilter: 'today', searchQuery: '', activeSingleArticleId: null };
  let matches = [];
  const standings = {};
  const standingsLoading = new Set();
  const standingsErrors = new Map();
  const matchesErrors = new Map();
  const matchesLoading = new Set();
  let sourceNews = [];
  let publishedArticles = [];
  let breakingNewsItems = [];
  let breakingNewsLoaded = false;
  const dataSourceErrors = new Map();
  let newsLoading = true;

  function escapeHTML(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' })[char]);
  }

  function safeReadJSON(raw, fallback) {
    try { return raw ? JSON.parse(raw) : fallback; } catch (_) { return fallback; }
  }

  function readStorage(key, fallback) {
    try { return safeReadJSON(localStorage.getItem(key), fallback); } catch (_) { return fallback; }
  }

  function normalizeArticles(payload) {
    const isRecord = value => value && typeof value === 'object' && !Array.isArray(value);
    let collection = payload;

    if (isRecord(payload)) {
      const wrapped = ['articles', 'posts', 'news']
        .map(key => payload[key])
        .find(value => Array.isArray(value) || isRecord(value));
      if (wrapped !== undefined) collection = wrapped;
      else if (typeof payload.title === 'string') collection = [payload];
    }

    if (Array.isArray(collection)) return collection;
    if (!isRecord(collection)) return null;
    return Object.entries(collection).map(([id, article]) => {
      if (!isRecord(article)) return article;
      const articleId = article.id == null || String(article.id).trim() === '' ? id : article.id;
      return { ...article, id: String(articleId).trim() };
    });
  }

  function validArticles(payload) {
    const articles = normalizeArticles(payload);
    if (!articles) return null;
    return articles
      .filter(article =>
        article && typeof article === 'object' && !Array.isArray(article) &&
        article.id != null && String(article.id).trim() &&
        typeof article.title === 'string' && article.title.trim()
      )
      .map(article => ({
        ...article,
        id: String(article.id).trim(),
        title: article.title.trim(),
        summary: normalizeArticleText(article.summary),
        content: normalizeArticleText(article.content)
      }));
  }

  function normalizeArticleText(value) {
    return typeof value === 'string' ? value.replace(/\\r\\n|\\n|\\r/g, '\n') : value;
  }

  function storedArticles(key) {
    return validArticles(readStorage(key, null)) || [];
  }

  function apiLeagueForFilter(code) {
    return API_LEAGUE_FOR_FILTER[code] || SZ_CATEGORIES.apiLeagueForFilter(code);
  }

  function normalizeLeagueFilter(code) {
    if (code === 'all') return code;
    return SZ_CATEGORIES.normalizeCompetition(code) || code;
  }

  function metadataValues(value) {
    if (Array.isArray(value)) return value.flatMap(metadataValues);
    return typeof value === 'string' ? [value] : [];
  }

  function explicitOtherSport(item) {
    const metadata = SPORT_METADATA_FIELDS.flatMap(field => metadataValues(item[field]));
    const isFutsalLabel = value => SZ_CATEGORIES.otherSportFor(value) === 'futsal';
    if (metadata.some(value => /mercato|ميركاتو/i.test(value)) ||
      metadata.some(value => /football|soccer|كرة القدم/i.test(value) && !isFutsalLabel(value))) return null;
    if (/\/articles\/(?:champions-league-analysis|mercato-economics|tactics-modern-football)\.html(?:[?#]|$)/i.test(item.sourceUrl || '')) return null;
    for (const sport of SZ_CATEGORIES.otherSports) {
      if (metadata.some(value => SZ_CATEGORIES.otherSportFor(value) === sport.id)) return sport.id;
    }
    return null;
  }

  function isMoroccoNews(item) {
    const text = [item.title, item.summary, item.keywords, item.category, item.categorySlug, item.tags, item.content]
      .flatMap(metadataValues)
      .join(' ');
    return /المغرب|مغربي|المغربي|المغربية|مغاربة|morocco|moroccan/i.test(text);
  }

  function cachedFetch(key, url, { allowStale = true } = {}) {
    let cached = null;
    try {
      const saved = safeReadJSON(localStorage.getItem(key), null);
      if (saved && saved.data !== undefined && Number.isFinite(saved.timestamp)) {
        cached = saved;
        if (Date.now() - saved.timestamp < CACHE_TTL_MS) return Promise.resolve(saved.data);
      }
    } catch (_) {}

    if (pendingRequests.has(key)) return pendingRequests.get(key);
    const request = fetch(url).then(response => {
      if (!response.ok) throw new Error(`Sports API returned ${response.status}`);
      return response.json();
    }).then(data => {
      try { localStorage.setItem(key, JSON.stringify({ timestamp: Date.now(), data })); } catch (_) {}
      return data;
    }).catch(error => {
      if (cached && allowStale) return cached.data;
      throw error;
    }).finally(() => {
      pendingRequests.delete(key);
    });
    pendingRequests.set(key, request);
    return request;
  }

  function utcDate(offsetDays) {
    const date = new Date(Date.now() + offsetDays * 86400000);
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
    const part = type => parts.find(item => item.type === type).value;
    return `${part('year')}-${part('month')}-${part('day')}`;
  }

  function normalizeStandings(payload) {
    const table = Array.isArray(payload?.table) ? payload.table : (payload?.standings?.find(item => item.type === 'TOTAL')?.table || payload?.standings?.[0]?.table || []);
    const number = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) ? Number(value) : null;
    return table.map(row => ({
      position: number(row.position),
      team: { name: row.team?.name || 'فريق', crest: row.team?.crest || '' },
      playedGames: number(row.playedGames),
      points: number(row.points),
      won: number(row.won),
      draw: number(row.draw),
      lost: number(row.lost),
      goalsFor: number(row.goalsFor),
      goalsAgainst: number(row.goalsAgainst),
      goalDifference: number(row.goalDifference)
    }));
  }

  function normalizeMatches(payload, league) {
    return (Array.isArray(payload?.matches) ? payload.matches : []).map(match => {
      const kickoff = new Date(match.utcDate || NaN);
      const dateString = Number.isNaN(kickoff.getTime()) ? '' : new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(kickoff);
      const dateCategory = dateString === utcDate(0) ? 'today' : dateString === utcDate(-1) ? 'yesterday' : dateString === utcDate(1) ? 'tomorrow' : '';
      const live = ['IN_PLAY', 'LIVE', 'PAUSED'].includes(match.status);
      const finished = match.status === 'FINISHED';
      const status = {
        PAUSED: 'استراحة', POSTPONED: 'مؤجلة', SUSPENDED: 'موقوفة', CANCELLED: 'ملغاة'
      }[match.status] || (live ? 'مباشر ⚡' : finished ? 'انتهت 🏁' : ['SCHEDULED', 'TIMED'].includes(match.status) ? 'قادمة' : '');
      const homeScore = match.score?.fullTime?.home ?? match.score?.regularTime?.home ?? match.score?.halfTime?.home;
      const awayScore = match.score?.fullTime?.away ?? match.score?.regularTime?.away ?? match.score?.halfTime?.away;
      const time = Number.isNaN(kickoff.getTime()) ? 'موعد غير محدد' : `${new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hour12: false }).format(kickoff)} GMT`;
      return {
        id: `api-${match.id}`, league, leagueName: match.competition?.name || LEAGUE_NAMES[league],
        leagueCrest: match.competition?.emblem || '',
        home: match.homeTeam?.name || 'فريق غير محدد', away: match.awayTeam?.name || 'فريق غير محدد',
        homeCrest: match.homeTeam?.crest || '', awayCrest: match.awayTeam?.crest || '',
        scoreDisplay: (live || finished) ? (homeScore != null && awayScore != null ? `${homeScore} - ${awayScore}` : '—') : ['SCHEDULED', 'TIMED'].includes(match.status) ? time : status || '—',
        statusText: status || (['SCHEDULED', 'TIMED'].includes(match.status) ? time : 'حالة المباراة غير متاحة'),
        date: dateString, kickoffTime: time, statusCode: match.status, venue: match.venue || '',
        kickoff: Number.isNaN(kickoff.getTime()) ? '' : kickoff.toISOString(), dateCategory, isLive: live, isFinished: finished
      };
    }).sort((a, b) => (a.kickoff || '').localeCompare(b.kickoff || ''));
  }

  function fetchLeagueMatches(league) {
    const from = utcDate(-1);
    const to = utcDate(1);
    const url = `/api/sports?type=matches&league=${encodeURIComponent(league)}&dateFrom=${from}&dateTo=${to}`;
    return cachedFetch(`sz_api_matches_${league}_${from}_${to}`, url, { allowStale: false }).then(payload => normalizeMatches(payload, league));
  }

  function fetchLeagueStandings(league) {
    const url = `/api/sports?type=standings&league=${encodeURIComponent(league)}`;
    return cachedFetch(`sz_api_standings_${league}`, url, { allowStale: false }).then(normalizeStandings);
  }

  function isManualPost(post) {
    return !!post && (post.isManual === true || String(post.id).startsWith('manual-'));
  }

  function getNews() {
    const manualPosts = storedArticles(MANUAL_POSTS_STORAGE_KEY);
    const cachedPosts = storedArticles(SPORTS_DATA_STORAGE_KEY).filter(isManualPost);
    const posts = [...publishedArticles, ...manualPosts, ...cachedPosts, ...sourceNews];
    const seen = new Set();
    const combined = posts.filter(post => {
      if (!post || !post.id || seen.has(String(post.id))) return false;
      seen.add(String(post.id));
      return true;
    });
    return combined
      .map((post, index) => ({
        ...post,
        summary: post.summary || post.content || '',
        image: post.image || post.imageUrl || FALLBACK_IMAGE,
        originalIndex: index,
        publishedTimestamp: Date.parse(post.publishedAt || post.createdAt || post.date || '') || null
      }))
      .sort((a, b) => {
        if (a.publishedTimestamp && b.publishedTimestamp) return b.publishedTimestamp - a.publishedTimestamp;
        if (a.publishedTimestamp) return -1;
        if (b.publishedTimestamp) return 1;
        return a.originalIndex - b.originalIndex;
      })
      .map(({ originalIndex, publishedTimestamp, ...post }) => post);
  }

  function renderBreakingHeadline() {
    const strip = document.getElementById('breakingNewsStrip');
    const headline = document.getElementById('breakingNewsHeadline');
    if (!strip || !headline) return;
    const slot = document.getElementById('breakingNewsSlot');
    if (slot && breakingNewsLoaded) slot.classList.remove('sz-breaking-pending');

    const activeItems = breakingNewsItems.filter(item =>
      item && item.is_active === true && typeof item.text === 'string' && item.text.trim()
    );
    const visible = breakingNewsLoaded && activeItems.length > 0;
    strip.hidden = !visible;
    strip.classList.toggle('hidden', !visible);
    if (!visible) {
      headline.innerHTML = '';
      return;
    }

    const itemsMarkup = activeItems
      .map(item => `<span class="sz-breaking-item" role="listitem">${escapeHTML(item.text.trim())}</span>`)
      .join('');
    headline.innerHTML = `
      <div class="sz-breaking-group" role="list" aria-label="الأخبار العاجلة">${itemsMarkup}</div>
      <div class="sz-breaking-group" aria-hidden="true">${itemsMarkup}</div>
    `;
  }

  function renderDataSourceStatus() {
    const status = document.getElementById('article-data-status');
    if (!status) return;
    const messages = [...dataSourceErrors.values()];
    status.textContent = messages.join(' ');
    status.hidden = messages.length === 0;
    status.classList.toggle('hidden', messages.length === 0);
  }

  function setDataSourceError(source, message, error) {
    dataSourceErrors.set(source, message);
    renderDataSourceStatus();
    console.warn(message, error);
  }

  function clearDataSourceError(source) {
    dataSourceErrors.delete(source);
    renderDataSourceStatus();
  }

  async function refreshBreakingNews() {
    try {
      const store = window.SZArticleStore;
      if (!store || typeof store.listBreakingActive !== 'function') {
        throw new Error('إعداد خدمة الشريط العاجل غير متوفر');
      }
      const latest = await store.listBreakingActive();
      if (!Array.isArray(latest)) throw new Error('استجابة الشريط العاجل غير صالحة');
      breakingNewsItems = latest;
      breakingNewsLoaded = true;
      clearDataSourceError('breaking');
      renderBreakingHeadline();
    } catch (error) {
      setDataSourceError('breaking', 'تعذر تحديث الشريط العاجل؛ نحتفظ بآخر محتوى تم تحميله.', error);
      if (!breakingNewsLoaded) {
        breakingNewsLoaded = true;
        breakingNewsItems = [];
        renderBreakingHeadline();
      }
    }
  }

  function startBreakingNewsUpdates() {
    refreshBreakingNews();
    if (typeof setInterval === 'function') {
      setInterval(() => {
        if (!document.hidden) refreshBreakingNews();
      }, BREAKING_REFRESH_MS);
    }
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refreshBreakingNews();
    });
  }

  function filteredNews() {
    let list = getNews();
    if (state.primarySection === 'otherSports') {
      list = list.filter(item => explicitOtherSport(item) === state.activeOtherSport);
    } else if (state.primarySection === 'morocco') {
      list = list.filter(isMoroccoNews);
    } else {
      const featured = item => isManualPost(item) && (item.isHero === true || item.isBreaking === true);
      if (state.activeLeague === 'all') list = list.filter(item => featured(item) || !explicitOtherSport(item));
      else list = list.filter(item => !explicitOtherSport(item) && SZ_CATEGORIES.matchesCompetition(item, state.activeLeague));
    }
    if (state.searchQuery) list = list.filter(item => `${item.title || ''} ${item.summary || ''} ${item.category || ''} ${item.keywords || ''}`.toLowerCase().includes(state.searchQuery));
    return list;
  }

  function filteredMatches() {
    const selectedDate = state.selectedDateFilter === 'yesterday' ? utcDate(-1) : state.selectedDateFilter === 'tomorrow' ? utcDate(1) : utcDate(0);
    const selectedLeague = apiLeagueForFilter(state.activeLeague);
    return matches
      .filter(match => match.league !== 'botola' && match.date === selectedDate && (state.activeLeague === 'all' || match.league === selectedLeague))
      .sort((a, b) => (a.kickoff || '').localeCompare(b.kickoff || ''));
  }

  function renderMatches() {
    const list = filteredMatches();
    const liveCount = matches.filter(match => match.isLive).length;
    const liveIndicator = document.getElementById('liveMatchCount');
    const liveText = document.getElementById('liveMatchCountText');
    if (liveIndicator && liveText) {
      liveIndicator.hidden = liveCount === 0;
      liveIndicator.classList.toggle('hidden', liveCount === 0);
      liveIndicator.style.display = liveCount ? '' : 'none';
      liveText.textContent = `LIVE (${liveCount})`;
    }
    const selectedLeague = apiLeagueForFilter(state.activeLeague);
    const hasError = state.activeLeague === 'all' ? matchesErrors.size > 0 : matchesErrors.has(selectedLeague);
    const loading = state.activeLeague === 'all' ? matchesLoading.size > 0 : matchesLoading.has(selectedLeague);
    const unavailable = state.activeLeague !== 'all' && !API_LEAGUES.includes(selectedLeague);
    const emptyMessage = unavailable
      ? 'بيانات المباريات لهذه المنافسة غير متاحة من المصدر الحالي.'
      : loading
        ? 'جارٍ تحميل المباريات...'
      : hasError
        ? 'تعذر تحميل المباريات من مصدر البيانات؛ يرجى المحاولة لاحقاً.'
        : 'لا توجد مباريات متاحة للفترة المحددة.';
    const empty = `<div class="sz-empty-state">${emptyMessage}</div>`;
    const rows = list.map(match => `
      <button type="button" class="sz-match-row" data-match-id="${escapeHTML(match.id)}" onclick="window.openMatchModal('${escapeHTML(match.id)}')" aria-label="${escapeHTML(match.home)} ضد ${escapeHTML(match.away)}">
        <span class="sz-match-header">
          <span class="sz-match-league">
            ${match.leagueCrest ? `<img src="${escapeHTML(match.leagueCrest)}" alt="" class="sz-match-league-logo" onerror="this.hidden=true">` : ''}
            ${escapeHTML(match.leagueName || LEAGUE_NAMES[match.league] || match.league)}
          </span>
          <span class="sz-match-status">${escapeHTML(match.statusText || 'موعد المباراة')}</span>
        </span>
        <span class="sz-match-teams">
          <span class="sz-match-team">
            ${teamCrest(match.homeCrest)}
            <span>${escapeHTML(match.home)}</span>
          </span>
          <strong class="sz-match-score">${escapeHTML(match.scoreDisplay || 'VS')}</strong>
          <span class="sz-match-team">
            ${teamCrest(match.awayCrest)}
            <span>${escapeHTML(match.away)}</span>
          </span>
        </span>
        <span class="sz-match-footer"><span>${match.statusCode === 'POSTPONED' ? 'الموعد السابق: ' : ''}${escapeHTML(match.date || 'موعد غير محدد')}${match.date ? ` • ${escapeHTML(match.kickoffTime)}` : ''}</span><span>عرض تفاصيل المباراة</span></span>
      </button>
    `).join('');
    const ticker = document.getElementById('tickerMatchesContainer');
    const widget = document.getElementById('todayMatchesWidget');
    if (ticker) ticker.innerHTML = list.length ? list.map(match => `<button type="button" onclick="window.openMatchModal('${escapeHTML(match.id)}')" class="shrink-0 flex items-center gap-2 px-3 py-2 text-xs"><span>${escapeHTML(match.home)}</span><b dir="ltr" class="text-sky-400">${escapeHTML(match.scoreDisplay)}</b><span>${escapeHTML(match.away)}</span></button>`).join('') : empty;
    const partialWarning = list.length && hasError ? '<div class="sz-empty-state" role="status">تعذر تحميل بعض المنافسات؛ النتائج المعروضة غير مكتملة.</div>'
      : list.length && loading ? '<div class="sz-empty-state" role="status">جارٍ تحميل بقية المنافسات...</div>' : '';
    if (widget) widget.innerHTML = list.length ? partialWarning + rows : empty;
  }

  function renderStandings() {
    const container = document.getElementById('standingsTableBody');
    const title = document.getElementById('currentLeagueStandingsTitle');
    if (title) title.textContent = LEAGUE_NAMES[state.activeLeague] || LEAGUE_NAMES.all;
    if (!container) return;
    if (state.activeLeague === 'all') {
      container.innerHTML = '<div class="standings-empty">اختر أحد الدوريات لعرض جدول الترتيب.</div>';
      return;
    }
    const league = apiLeagueForFilter(state.activeLeague);
    if (!API_LEAGUES.includes(league)) {
      container.innerHTML = '<div class="standings-empty">بيانات الترتيب لهذه المنافسة غير متاحة من المصدر الحالي.</div>';
      return;
    }
    if (standingsLoading.has(league)) {
      container.innerHTML = '<div class="standings-empty" role="status">جارٍ تحميل جدول الترتيب...</div>';
      return;
    }
    const rows = standings[league] || [];
    const error = standingsErrors.has(league);
    const detailed = document.body.dataset.page === 'standings';
    const stat = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) ? Number(value) : '—';
    container.innerHTML = rows.length ? rows.map(row => `
      <div class="standings-row" role="row">
        <span class="standings-rank" role="cell">${stat(row.position)}</span>
        ${detailed ? `<span class="standings-crest" role="cell">${teamCrest(row.team?.crest)}</span>
        <span class="standings-team-name" role="cell">${escapeHTML(row.team?.name || 'فريق غير محدد')}</span>` : `<span class="standings-team" role="cell">
          ${teamCrest(row.team?.crest)}
          <span>${escapeHTML(row.team?.name || 'فريق غير محدد')}</span>
        </span>`}
        <span class="standings-played" role="cell" data-label="لعب" aria-label="لعب ${stat(row.playedGames)}">${stat(row.playedGames)}</span>
        ${detailed ? `<span class="standings-extra" role="cell" data-label="فاز" aria-label="فاز ${stat(row.won)}">${stat(row.won)}</span>
        <span class="standings-extra" role="cell" data-label="تعادل" aria-label="تعادل ${stat(row.draw)}">${stat(row.draw)}</span>
        <span class="standings-extra" role="cell" data-label="خسر" aria-label="خسر ${stat(row.lost)}">${stat(row.lost)}</span>
        <span class="standings-extra" role="cell" data-label="له" aria-label="له ${stat(row.goalsFor)}">${stat(row.goalsFor)}</span>
        <span class="standings-extra" role="cell" data-label="عليه" aria-label="عليه ${stat(row.goalsAgainst)}">${stat(row.goalsAgainst)}</span>
        <span class="standings-extra" role="cell" data-label="الفارق" aria-label="فارق الأهداف ${stat(row.goalDifference)}">${stat(row.goalDifference)}</span>` : ''}
        <span class="standings-points" role="cell" data-label="النقاط" aria-label="النقاط ${stat(row.points)}">${stat(row.points)}</span>
      </div>
    `).join('') : `<div class="standings-empty" role="status">${error
      ? 'تعذر تحميل جدول الترتيب من مصدر البيانات؛ لم تُعرض بيانات بديلة.'
      : 'لا تتوفر بيانات ترتيب لهذا الدوري أو الموسم في المصدر الحالي.'}</div>`;
  }

  function articleClick(item) { return `window.handleReadArticle('${escapeHTML(item.id)}', ${item.sourceUrl ? `'${escapeHTML(item.sourceUrl)}'` : 'null'})`; }

  function renderNews() {
    syncArticleFilters();
    const news = filteredNews();
    const hero = news.find(item => item.isHero) || news[0];
    const heroContainer = document.getElementById('heroArticleContainer');
    const grid = document.getElementById('newsGridContainer');
    const trending = document.getElementById('trendingNewsWidget');
    const emptyMessage = newsLoading ? 'جارٍ تحميل الأخبار...' : state.primarySection === 'otherSports'
      ? 'لا توجد مقالات منشورة في هذا الفرع حالياً'
      : 'لا توجد أخبار مطابقة.';
    if (heroContainer) {
      heroContainer.classList.toggle('sz-hero-loading', !hero && newsLoading);
      heroContainer.innerHTML = hero ? `<article class="relative rounded-3xl overflow-hidden border border-gray-700/80 shadow-2xl bg-gray-950 group cursor-pointer" onclick="${articleClick(hero)}"><div class="relative h-80 sm:h-96"><img src="${escapeHTML(hero.image)}" alt="${escapeHTML(hero.title)}" loading="eager" fetchpriority="high" class="w-full h-full object-cover" onerror="this.onerror=null;this.src='${FALLBACK_IMAGE}'"><div class="absolute inset-0 bg-gradient-to-t from-[#0d151f] via-[#0d151f]/60 to-transparent"></div></div><div class="absolute bottom-0 inset-x-0 p-6 sm:p-8 space-y-3"><span class="px-3 py-1 bg-sky-500 text-gray-950 text-xs font-black rounded-xl">${escapeHTML(hero.category || 'أخبار رياضية')}</span><h2 class="text-xl sm:text-3xl font-black text-white">${escapeHTML(hero.title)}</h2><p class="text-sm text-gray-300 line-clamp-2">${escapeHTML(hero.summary)}</p><span class="inline-block px-5 py-2 rounded-xl bg-sky-500 text-gray-950 font-black text-xs">اقرأ الخبر كاملاً ←</span></div></article>` : `<div class="rounded-2xl bg-[#1b2a3a] p-8 text-center text-sm text-gray-300" role="status">${emptyMessage}</div>`;
    }
    if (grid) {
      const imageLoading = grid.getBoundingClientRect().top >= window.innerHeight ? ' loading="lazy"' : '';
      grid.innerHTML = news.filter(item => item !== hero).map(item => `<article onclick="${articleClick(item)}" class="bg-[#1b2a3a] border border-gray-700/60 rounded-2xl overflow-hidden group cursor-pointer"><div class="h-48 overflow-hidden"><img src="${escapeHTML(item.image)}" alt="${escapeHTML(item.title)}"${imageLoading} class="w-full h-full object-cover group-hover:scale-105 transition-transform" onerror="this.onerror=null;this.src='${FALLBACK_IMAGE}'"></div><div class="p-4 space-y-3"><span class="text-[10px] text-sky-400 font-bold">${escapeHTML(item.category || 'أخبار رياضية')}</span><h3 class="text-sm font-bold text-white line-clamp-2">${escapeHTML(item.title)}</h3><p class="text-xs text-gray-300 line-clamp-2">${escapeHTML(item.summary)}</p><span class="text-[10px] text-gray-400">${escapeHTML(item.date || '')}</span></div></article>`).join('');
    }
    if (trending) trending.innerHTML = news.slice(0, 4).map((item, index) => `<button type="button" onclick="${articleClick(item)}" class="w-full text-right flex items-start gap-3"><span class="text-lg font-black text-sky-400">0${index + 1}</span><span class="text-xs font-bold text-gray-200">${escapeHTML(item.title)}</span></button>`).join('') || '<p class="text-xs text-gray-400">لا توجد أخبار حالياً.</p>';
    [heroContainer, grid].filter(Boolean).forEach(container => {
      container.querySelectorAll('article[onclick]').forEach(article => {
        article.tabIndex = 0;
        article.setAttribute('role', 'link');
        article.addEventListener('keydown', event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            article.click();
          }
        });
      });
    });
    const notice = document.getElementById('searchNoticeBar');
    const noticeText = document.getElementById('searchNoticeText');
    if (notice && noticeText) {
      notice.classList.toggle('hidden', !state.searchQuery);
      noticeText.textContent = state.searchQuery ? `نتائج البحث عن: "${state.searchQuery}" (${news.length} نتيجة)` : '';
    }
  }

  function syncArticleFilters() {
    if (['matches', 'standings'].includes(document.body.dataset.page)) return;
    const available = new Set();
    getNews().filter(item => !explicitOtherSport(item)).forEach(item => {
      ['league', 'categorySlug', 'category'].forEach(field => {
        const category = SZ_CATEGORIES.normalizeCompetition(item[field]);
        if (category) available.add(category);
      });
    });
    const hasNews = code => code === 'all' || available.has(normalizeLeagueFilter(code));
    [
      ['#leagueNavContainer .league-tab-btn', 'league'],
      ['#quickCategories [data-filter-league]', 'filterLeague'],
      ['#tournamentNav [data-tournament]', 'tournament'],
      ['.mini-leagues [data-league]', 'league'],
      ['[data-news-league]', 'newsLeague']
    ].forEach(([selector, field]) => {
      document.querySelectorAll(selector).forEach(button => {
        const visible = hasNews(button.dataset[field]);
        button.hidden = !visible;
        button.style.display = visible ? '' : 'none';
      });
    });
    document.querySelectorAll('#categoryFilterSelect option').forEach(option => {
      const visible = hasNews(option.value);
      option.hidden = !visible;
      option.disabled = !visible;
    });
  }

  function renderVideos() {
    const container = document.getElementById('videosContainer');
    if (!container) return;
    container.querySelectorAll('img').forEach(image => {
      image.addEventListener('error', () => { image.src = FALLBACK_IMAGE; }, { once: true });
    });
  }

  function renderArticle() {
    const home = document.getElementById('mainHomeView');
    const articleView = document.getElementById('singleArticleView');
    if (!home || !articleView) return;
    if (!state.activeSingleArticleId) { home.style.display = ''; articleView.style.display = 'none'; return; }
    const article = getNews().find(item => String(item.id) === String(state.activeSingleArticleId));
    home.style.display = 'none'; articleView.style.display = 'block';
    articleView.innerHTML = article
      ? `<article class="max-w-4xl mx-auto space-y-6"><button onclick="window.closeSingleArticleView()" class="rounded-xl bg-sky-500 px-4 py-2 text-xs font-black text-gray-950">← العودة</button><img src="${escapeHTML(article.image)}" alt="" class="w-full max-h-[28rem] rounded-3xl object-cover"><span class="text-sky-400 text-xs font-bold">${escapeHTML(article.category || '')}</span><h1 class="text-3xl font-black">${escapeHTML(article.title)}</h1><p class="text-gray-400 text-xs">${escapeHTML(article.author || '')} • ${escapeHTML(article.date || '')}</p><div class="whitespace-pre-line leading-8 text-gray-200">${escapeHTML(article.content || article.summary)}</div></article>`
      : newsLoading ? '<p class="py-20 text-center" role="status">جارٍ تحميل المقال...</p>' : '<p class="py-20 text-center">المقال غير موجود.</p>';
  }

  function render() {
    renderBreakingHeadline();
    renderArticle();
    if (state.activeSingleArticleId) return;
    const newsOnly = state.primarySection !== 'football' || state.activeLeague !== 'all';
    const leagueNav = document.querySelector('.sz-league-nav');
    const otherSportsNav = document.getElementById('otherSportsNav');
    const tournamentNav = document.getElementById('tournamentNav');
    const sectionHeading = document.getElementById('primarySectionHeading');
    const sectionTitle = document.getElementById('primarySectionHeadingTitle');
    const sectionDescription = document.getElementById('primarySectionHeadingDescription');
    const layout = document.getElementById('homeNewsLayout');
    const sectionCopy = {
      competitions: [SZ_CATEGORIES.primarySections.find(item => item.id === 'competitions').label, 'اختر بطولة لعرض المقالات المنشورة ضمنها.'],
      morocco: [SZ_CATEGORIES.primarySections.find(item => item.id === 'morocco').label, 'أخبار المنتخب الوطني والمحترفين المغاربة من المقالات المنشورة.'],
      otherSports: [SZ_CATEGORIES.primarySections.find(item => item.id === 'otherSports').label, 'اختر فرعاً لعرض المقالات المصنفة صراحةً ضمنه.']
    }[state.primarySection];
    if (leagueNav) leagueNav.classList.toggle('hidden', state.primarySection !== 'football');
    if (otherSportsNav) {
      otherSportsNav.hidden = state.primarySection !== 'otherSports';
      otherSportsNav.classList.toggle('hidden', state.primarySection !== 'otherSports');
      otherSportsNav.querySelectorAll('[data-other-sport]').forEach(button => {
        const active = button.dataset.otherSport === state.activeOtherSport;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', String(active));
      });
    }
    if (tournamentNav) {
      tournamentNav.hidden = state.primarySection !== 'competitions';
      tournamentNav.classList.toggle('hidden', state.primarySection !== 'competitions');
      tournamentNav.querySelectorAll('[data-tournament]').forEach(button => {
        const active = button.dataset.tournament === state.activeLeague;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', String(active));
      });
    }
    if (sectionHeading) {
      sectionHeading.hidden = !sectionCopy;
      sectionHeading.classList.toggle('hidden', !sectionCopy);
    }
    if (sectionTitle) sectionTitle.textContent = sectionCopy ? sectionCopy[0] : '';
    if (sectionDescription) sectionDescription.textContent = sectionCopy ? sectionCopy[1] : '';
    if (layout) layout.classList.toggle('is-primary-section-focused', ['morocco', 'otherSports'].includes(state.primarySection));
    ['tickerMatchesSection', 'matchScheduleWidget'].forEach(id => {
      const element = document.getElementById(id);
      if (element) element.classList.toggle('hidden', newsOnly);
    });
    const standingsWidget = document.getElementById('standingsWidget');
    if (standingsWidget) standingsWidget.classList.toggle('hidden', newsOnly || state.activeLeague === 'all');
    renderMatches();
    renderStandings();
    renderNews();
    renderVideos();
  }

  function loadStandings(league) {
    standingsLoading.add(league);
    delete standings[league];
    standingsErrors.delete(league);
    renderStandings();
    fetchLeagueStandings(league).then(rows => {
      standings[league] = rows;
    }).catch(error => {
      standingsErrors.set(league, error);
      console.warn(`Unable to load ${league} standings from /api/sports`, error);
    }).finally(() => {
      standingsLoading.delete(league);
      renderStandings();
    });
  }

  function loadMatches(league) {
    if (!ENABLE_LIVE_API || matchesLoading.has(league)) return;
    matchesLoading.add(league);
    matchesErrors.delete(league);
    matches = matches.filter(match => match.league !== league);
    renderMatches();
    fetchLeagueMatches(league).then(data => {
      matchesErrors.delete(league);
      matches = matches.filter(match => match.league !== league).concat(data);
    }).catch(error => {
      matchesErrors.set(league, error);
      console.warn(`Unable to load ${league} matches from /api/sports`, error);
    }).finally(() => {
      matchesLoading.delete(league);
      renderMatches();
    });
  }

  function syncLeagueControls(code) {
    document.querySelectorAll('#leagueNavContainer .league-tab-btn').forEach(button => {
      const active = normalizeLeagueFilter(button.dataset.league) === code;
      button.classList.toggle('active', active);
      button.classList.toggle('bg-sky-500', active);
      button.classList.toggle('text-gray-950', active);
      button.classList.toggle('shadow-md', active);
      button.classList.toggle('bg-[#1b2a3a]', !active);
      button.classList.toggle('text-gray-300', !active);
    });
    const categorySelect = document.getElementById('categoryFilterSelect');
    if (categorySelect) categorySelect.value = code;
    document.querySelectorAll('#quickCategories [data-filter-league]').forEach(button => {
      button.classList.toggle('is-active', button.dataset.filterLeague === code);
    });
    document.querySelectorAll('#tournamentNav [data-tournament]').forEach(button => {
      const active = button.dataset.tournament === code;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }

  function syncPrimaryNav(section) {
    document.querySelectorAll('.sz-primary-nav [data-primary-section]').forEach(link => {
      const active = link.dataset.primarySection === section;
      link.setAttribute('aria-current', active ? 'page' : 'false');
    });
  }

  function switchLeague(code, section = 'football') {
    code = normalizeLeagueFilter(code);
    if (!code || !Object.prototype.hasOwnProperty.call(LEAGUE_NAMES, code)) return;
    state.primarySection = section === 'competitions' ? 'competitions' : 'football';
    state.activeLeague = code;
    state.activeSingleArticleId = null;
    syncLeagueControls(code);
    syncPrimaryNav(state.primarySection);
    render();
    const apiLeague = apiLeagueForFilter(code);
    if (state.primarySection === 'football' && ENABLE_LIVE_API && API_LEAGUES.includes(apiLeague)) {
      if (document.body.dataset.page === 'standings') loadStandings(apiLeague);
      if (document.body.dataset.page === 'matches') loadMatches(apiLeague);
    }
  }

  function switchPrimarySection(section) {
    if (!SZ_CATEGORIES.primarySections.some(item => item.id === section)) return;
    state.primarySection = section;
    state.activeLeague = 'all';
    state.searchQuery = '';
    state.activeSingleArticleId = null;
    const search = document.getElementById('searchInput');
    if (search) search.value = '';
    syncLeagueControls('all');
    syncPrimaryNav(section);
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function switchOtherSport(sport) {
    if (!SZ_CATEGORIES.otherSports.some(item => item.id === sport)) return;
    state.primarySection = 'otherSports';
    state.activeOtherSport = sport;
    state.activeLeague = 'all';
    state.activeSingleArticleId = null;
    syncPrimaryNav('otherSports');
    render();
  }

  function switchDate(code) {
    if (!['yesterday', 'today', 'tomorrow'].includes(code)) return;
    state.selectedDateFilter = code;
    document.querySelectorAll('#dateTabsContainer .date-tab-btn').forEach(button => {
      const active = button.dataset.date === code;
      button.classList.toggle('active', active);
      button.classList.toggle('bg-sky-500', active);
      button.classList.toggle('text-gray-950', active);
      button.classList.toggle('font-black', active);
      button.classList.toggle('text-gray-400', !active);
    });
    renderMatches();
  }

  function openArticle(id, updateHistory) {
    state.activeSingleArticleId = id;
    if (updateHistory && history.pushState) history.pushState({ articleId: id }, '', `?article=${encodeURIComponent(id)}#article-${encodeURIComponent(id)}`);
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function checkRoute() {
    const id = new URLSearchParams(location.search).get('article') || (location.hash.startsWith('#article-') ? decodeURIComponent(location.hash.slice(9)) : '');
    state.activeSingleArticleId = id || null;
    render();
  }

  async function fetchArticleSource(url) {
    const response = await fetch(url, { cache: 'no-cache' });
    if (!response.ok) throw new Error(`Unable to load ${url} (${response.status})`);
    const articles = validArticles(await response.json());
    if (!articles) throw new Error(`${url} must contain an article array or object`);
    return articles;
  }

  async function loadArticleSource() {
    let canonicalArticles = [];
    await Promise.all([
      (async () => {
        try {
          canonicalArticles = await fetchArticleSource('/data/sportsData.json');
        } catch (error) {
          setDataSourceError('canonical', 'تعذر تحميل ملف الأخبار الأساسي؛ ستبقى البيانات المحلية المتاحة ظاهرة.', error);
        }
      })(),
      (async () => {
        try {
          const store = window.SZArticleStore;
          if (!store || typeof store.listPublished !== 'function') {
            throw new Error('إعداد خدمة المقالات غير متوفر');
          }
          publishedArticles = await store.listPublished();
          clearDataSourceError('articles');
        } catch (error) {
          publishedArticles = [];
          setDataSourceError('articles', 'تعذر تحميل المقالات المنشورة من قاعدة البيانات؛ ستبقى الأخبار المحلية متاحة.', error);
        }
      })()
    ]);

    if (!canonicalArticles.length) {
      const cachedArticles = storedArticles(SPORTS_DATA_STORAGE_KEY);
      if (cachedArticles.length) canonicalArticles = cachedArticles;
    }

    sourceNews = canonicalArticles;
    return canonicalArticles;
  }

  window.handleReadArticle = (id, sourceUrl) => {
    if (sourceUrl && /^(https?:|\.\/articles\/)/.test(sourceUrl)) window.open(sourceUrl, '_blank', 'noopener');
    else openArticle(id, true);
  };
  window.closeSingleArticleView = () => { history.pushState({}, document.title, location.pathname); state.activeSingleArticleId = null; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  window.openMatchModal = id => {
    const match = matches.find(item => String(item.id) === String(id));
    if (!match) return;
    let modal = document.getElementById('match-details-modal');
    if (!modal) { modal = document.createElement('div'); modal.id = 'match-details-modal'; modal.className = 'fixed inset-0 z-[9999] bg-black/80 flex items-center justify-center p-4'; document.body.appendChild(modal); }
    modal.innerHTML = `
      <section role="dialog" aria-modal="true" aria-label="تفاصيل المباراة" class="bg-[#1b2a3a] border border-gray-700 rounded-3xl max-w-lg w-full p-6 space-y-5 text-center text-white">
        <header class="flex items-center justify-between gap-3 border-b border-gray-700 pb-3">
          <div class="text-right">
            ${match.leagueCrest ? `<img src="${escapeHTML(match.leagueCrest)}" alt="" class="mb-2 h-7 w-7 object-contain" onerror="this.hidden=true">` : ''}
            <p class="text-sm font-black text-sky-400">${escapeHTML(match.leagueName || LEAGUE_NAMES[match.league] || match.league)}</p>
            <p class="text-xs text-gray-300">${escapeHTML(match.statusText || 'موعد المباراة')}</p>
          </div>
          <button type="button" aria-label="إغلاق تفاصيل المباراة" onclick="window.closeMatchModal()" class="w-9 h-9 rounded-full bg-gray-800 hover:bg-gray-700">✕</button>
        </header>
        <div dir="ltr" class="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <div class="flex min-w-0 flex-col items-center gap-2">
            ${teamCrest(match.homeCrest, 'w-10 h-10 object-contain')}
            <span class="text-sm font-bold">${escapeHTML(match.home)}</span>
          </div>
          <strong class="rounded-xl bg-[#0d151f] px-4 py-2 text-xl font-black text-sky-400">${escapeHTML(match.scoreDisplay || 'VS')}</strong>
          <div class="flex min-w-0 flex-col items-center gap-2">
            ${teamCrest(match.awayCrest, 'w-10 h-10 object-contain')}
            <span class="text-sm font-bold">${escapeHTML(match.away)}</span>
          </div>
        </div>
        <div class="space-y-1 border-t border-gray-700 pt-3 text-xs text-gray-300">
          <p>الموعد: ${escapeHTML(match.date || 'غير محدد')} • ${escapeHTML(match.kickoffTime || '')}</p>
          ${match.venue ? `<p>الملعب: ${escapeHTML(match.venue)}</p>` : ''}
          <p class="text-gray-400">التشكيلات والإحصائيات التفصيلية غير متاحة من مصدر البيانات الحالي.</p>
        </div>
      </section>`;
    modal.style.display = 'flex';
  };
  window.closeMatchModal = () => { const modal = document.getElementById('match-details-modal'); if (modal) modal.remove(); };
  window.szAppController = { state, render, switchLeague, switchPrimarySection, switchOtherSport, switchDateTab: switchDate, openSingleArticleView: openArticle };

  function init() {
    if (!['matches', 'standings'].includes(document.body.dataset.page)) {
      SZ_CATEGORIES.renderCompetitionControls(document);
    }
    SZ_CATEGORIES.renderSectionControls(document);
    if (document.body.dataset.page === 'standings') {
      state.activeLeague = 'PL';
      document.querySelectorAll('#leagueNavContainer .league-tab-btn').forEach(button => button.classList.toggle('active', button.dataset.league === 'PL'));
      if (ENABLE_LIVE_API) standingsLoading.add('PL');
    }
    document.querySelectorAll('#leagueNavContainer .league-tab-btn').forEach(button => button.addEventListener('click', () => switchLeague(button.dataset.league)));
    document.querySelectorAll('.sz-primary-nav [data-primary-section]').forEach(link => link.addEventListener('click', event => {
      event.preventDefault();
      switchPrimarySection(link.dataset.primarySection);
    }));
    document.querySelectorAll('#otherSportsNav [data-other-sport]').forEach(button => button.addEventListener('click', () => switchOtherSport(button.dataset.otherSport)));
    document.querySelectorAll('#tournamentNav [data-tournament]').forEach(button => button.addEventListener('click', () => switchLeague(button.dataset.tournament, 'competitions')));
    document.querySelectorAll('.mini-leagues [data-league]').forEach(button => button.addEventListener('click', () => switchLeague(button.dataset.league)));
    const categorySelect = document.getElementById('categoryFilterSelect');
    if (categorySelect) categorySelect.addEventListener('change', () => switchLeague(categorySelect.value));
    document.querySelectorAll('#quickCategories [data-filter-league]').forEach(button => {
      button.addEventListener('click', () => switchLeague(button.dataset.filterLeague, state.primarySection === 'competitions' ? 'competitions' : 'football'));
    });
    document.querySelectorAll('#dateTabsContainer .date-tab-btn').forEach(button => button.addEventListener('click', () => switchDate(button.dataset.date)));
    const search = document.getElementById('searchInput');
    if (search) search.addEventListener('input', event => { state.searchQuery = event.target.value.trim().toLowerCase(); renderNews(); });
    const reset = document.getElementById('resetSearchBtn');
    if (reset) reset.addEventListener('click', () => { state.searchQuery = ''; if (search) search.value = ''; renderNews(); });
    window.addEventListener('hashchange', checkRoute);
    window.addEventListener('popstate', checkRoute);
    window.addEventListener('storage', event => {
      if (!event.key || [SPORTS_DATA_STORAGE_KEY, MANUAL_POSTS_STORAGE_KEY].includes(event.key)) render();
    });
    window.addEventListener('pageshow', render);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
    checkRoute();
    if (document.body.dataset.page === 'standings' && ENABLE_LIVE_API) loadStandings('PL');
    loadArticleSource()
      .then(articles => { sourceNews = articles; })
      .catch(error => {
        sourceNews = [];
        console.error('Failed to load canonical sports news:', error);
      })
      .finally(() => {
        newsLoading = false;
        render();
      });
    startBreakingNewsUpdates();
    if (!['news', 'standings'].includes(document.body.dataset.page)) API_LEAGUES.forEach(loadMatches);
    window.addEventListener('click', event => { if (event.target?.id === 'match-details-modal') window.closeMatchModal(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
