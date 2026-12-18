/**
 * SPORT ZONE - Clean Architecture Controller (v2.3)
 * Pure Vanilla JS - Zero Module Dependencies (CORS-safe fallback)
 */

const DEFAULT_FALLBACK_IMAGE = 'https://images.unsplash.com/photo-1508098682722-e99c43a406b2?auto=format&fit=crop&w=1200&q=80';
const STORAGE_KEY = 'sz_sports_data_v5';
const MANUAL_POSTS_KEY = 'sz_manual_posts';
const API_LEAGUES = new Set(['PL', 'PD', 'SA', 'BL1', 'FL1', 'CL']);

const LEAGUE_LABELS = {
  all: 'الرئيسية',
  botola: 'البطولة برو 🇲🇦',
  PD: 'الدوري الإسباني 🇪🇸',
  PL: 'الدوري الإنجليزي 🏴󠁧󠁢󠁥󠁮󠁧󠁿',
  SA: 'الدوري الإيطالي 🇮🇹',
  BL1: 'الدوري الألماني 🇩🇪',
  FL1: 'الدوري الفرنسي 🇫🇷',
  CL: 'دوري أبطال أوروبا 🏆',
  saudi: 'دوري روشن 🇸🇦'
};

const ALL_MATCHES = [
  { id: 'm1', league: 'PD', leagueName: 'الدوري الإسباني', home: 'راسينغ سانتاندر', away: 'إلتشي', scoreDisplay: '2 - 3', statusText: 'انتهت 🏁', dateCategory: 'yesterday' },
  { id: 'm2', league: 'saudi', leagueName: 'دوري روشن', home: 'الهلال', away: 'الخليج', scoreDisplay: '5 - 1', statusText: 'انتهت 🏁', dateCategory: 'yesterday' },
  { id: 'm6', league: 'botola', leagueName: 'البطولة المغربية', home: 'الوداد الرياضي', away: 'الرجاء الرياضي', scoreDisplay: '20:00 GMT', statusText: 'مباشر ⚡', dateCategory: 'today', isLive: true },
  { id: 'm7', league: 'PL', leagueName: 'الدوري الإنجليزي الممتاز', home: 'مانشستر سيتي', away: 'ليفربول', scoreDisplay: '17:30 GMT', statusText: 'اليوم GMT', dateCategory: 'today' },
  { id: 'm8', league: 'FL1', leagueName: 'الدوري الفرنسي', home: 'باريس سان جيرمان', away: 'مارسيليا', scoreDisplay: '21:00 GMT', statusText: 'اليوم GMT', dateCategory: 'today' },
  { id: 'm10', league: 'PL', leagueName: 'الدوري الإنجليزي الممتاز', home: 'أرسنال', away: 'تشيلسي', scoreDisplay: '18:00 GMT', statusText: 'الغد GMT', dateCategory: 'tomorrow' }
];

const STANDINGS_BY_LEAGUE = {
  all: [
    { pos: 1, team: 'الوداد الرياضي', played: 12, pts: 28 },
    { pos: 2, team: 'الجيش الملكي', played: 12, pts: 26 },
    { pos: 3, team: 'نهضة بركان', played: 12, pts: 25 },
    { pos: 4, team: 'الرجاء الرياضي', played: 12, pts: 22 }
  ],
  botola: [
    { pos: 1, team: 'الوداد الرياضي', played: 12, pts: 28 },
    { pos: 2, team: 'الجيش الملكي', played: 12, pts: 26 },
    { pos: 3, team: 'نهضة بركان', played: 12, pts: 25 },
    { pos: 4, team: 'الرجاء الرياضي', played: 12, pts: 22 }
  ],
  PL: [
    { pos: 1, team: 'ليفربول', played: 16, pts: 39 },
    { pos: 2, team: 'أرسنال', played: 16, pts: 36 },
    { pos: 3, team: 'مانشستر سيتي', played: 16, pts: 34 }
  ],
  PD: [
    { pos: 1, team: 'برشلونة', played: 17, pts: 41 },
    { pos: 2, team: 'ريال مدريد', played: 17, pts: 39 },
    { pos: 3, team: 'أتلتيكو مدريد', played: 17, pts: 36 }
  ],
  FL1: [
    { pos: 1, team: 'باريس سان جيرمان', played: 16, pts: 40 },
    { pos: 2, team: 'موناكو', played: 16, pts: 33 },
    { pos: 3, team: 'مارسيليا', played: 16, pts: 32 }
  ],
  SA: [
    { pos: 1, team: 'إنتر ميلان', played: 16, pts: 37 },
    { pos: 2, team: 'نابولي', played: 16, pts: 35 }
  ],
  BL1: [
    { pos: 1, team: 'بايرن ميونخ', played: 15, pts: 36 },
    { pos: 2, team: 'باير ليفركوزن', played: 15, pts: 32 }
  ],
  CL: [
    { pos: 1, team: 'ليفربول', played: 6, pts: 18 },
    { pos: 2, team: 'برشلونة', played: 6, pts: 15 }
  ]
};

const DEFAULT_NEWS = [
  {
    id: 'art-botola-101',
    league: 'botola',
    title: 'رسمياً | رفع منحة بطل البطولة الاحترافية إلى 10 ملايين درهم (مليار سنتيم)',
    summary: 'قررت الجامعة الملكية المغربية لكرة القدم زيادة الجوائز المالية المخصصة لأندية البطولة الاحترافية لدعم التنافسية بمختلف الأندية الوطنية.',
    content: 'أعلنت الجامعة الملكية المغربية لكرة القدم عن رفع القيمة المالية المخصصة لبطل البطولة الاحترافية إلى 10 ملايين درهم (ما يعادل مليار سنتيم مغربي)، وذلك بهدف تحفيز الأندية ودعم التنافسية في المشهد الكروي الوطني.\n\nوتأتي هذه الخطوة الاستثنائية ضمن الاستراتيجية الجديدة لتطوير كرة القدم الوطنية وتأهيل الأندية للمنافسات القارية والدولية.\n\nواستحسنت الأندية الوطنية هذا القرار الذي سينعش خزائن الفرق ويساعدها على إبرام تعاقدات وازنة.',
    category: 'البطولة برو 🇲🇦',
    readTime: 'قراءة 4 دقائق',
    author: 'فريق التحرير - SPORT ZONE',
    date: 'اليوم 20:00 GMT',
    image: 'https://images.unsplash.com/photo-1508098682722-e99c43a406b2?auto=format&fit=crop&w=1200&q=80',
    sourceUrl: '',
    isHero: true
  },
  {
    id: 'art-pl-102',
    league: 'PL',
    title: 'غزو مغربي للدوري الإنجليزي الممتاز: تألق لافت للنجوم المغاربة بالأراضي الإنجليزية',
    summary: 'تقرير خاص حول البصمة التاريخية التي يتركها اللاعبون المغاربة في أقوى دوريات العالم هذا الموسم.',
    content: 'واصل النجوم المغاربة التألق والبروز في الملاعب الإنجليزية بتقديم عروض كروية استثنائية رفقة أنديتهم بالدوري الإنجليزي الممتاز.\n\nوتسلط وسائل الإعلام الإنجليزية الضوء على اللمسات التكتيكية والقدرات الفنية التي أضافها المحترفون المغاربة.',
    category: 'الدوري الإنجليزي 🏴󠁧󠁢󠁥󠁮󠁧󠁿',
    readTime: 'قراءة 5 دقائق',
    author: 'د. طارق الأحمد',
    date: 'اليوم 17:30 GMT',
    image: 'https://images.unsplash.com/photo-1522778119026-d647f0596c20?auto=format&fit=crop&w=800&q=80',
    sourceUrl: '',
    isHero: false,
    isVideo: true
  },
  {
    id: 'art-pd-103',
    league: 'PD',
    title: 'صراع الصدارة يشتعل بالليغا: برشلونة وريال مدريد في مواجهة مرتقبة حاسمة',
    summary: 'تحليل شامل لآخر استعدادات الفريقين للكلاسيكو الحاسم بملعب سانتياغو برنابيو.',
    content: 'تتوجه أنظار عشاق الكرة العالمية نحو ملعب سانتياغو برنابيو لمتابعة مواجهة الكلاسيكو المرتقبة بين ريال مدريد وبرشلونة.',
    category: 'الدوري الإسباني 🇪🇸',
    readTime: 'قراءة 3 دقائق',
    author: 'متابعات أوروبا',
    date: 'أمس 21:00 GMT',
    image: 'https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=800&q=80',
    sourceUrl: '',
    isHero: false
  },
  {
    id: 'art-fl1-104',
    league: 'FL1',
    title: 'الدوري الفرنسي: صراع القمة والحضور المغربي في ملاعب الليغ 1',
    summary: 'نظرة على أبرز نتائج الجولة وحضور اللاعبين المغاربة في فرنسا.',
    content: 'يشهد الدوري الفرنسي هذا الموسم تنافساً قوياً على المراكز الأوروبية مع متابعة خاصة لأداء المحترفين المغاربة.',
    category: 'الدوري الفرنسي 🇫🇷',
    readTime: 'قراءة 3 دقائق',
    author: 'فريق التحرير - SPORT ZONE',
    date: 'اليوم 15:00 GMT',
    image: 'https://images.unsplash.com/photo-1517466787929-bc90951d0974?auto=format&fit=crop&w=800&q=80',
    sourceUrl: '',
    isHero: false
  }
];

const state = {
  league: 'all',
  dateCategory: 'today',
  searchQuery: '',
  activeSingleArticleId: null
};

function safeParseJSON(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) {
    return fallback;
  }
}

function resolveImage(item) {
  if (!item) return DEFAULT_FALLBACK_IMAGE;
  const url = item.image || item.imageUrl || item.img || item.thumbnail;
  if (url && typeof url === 'string' && url.trim() !== '' && !url.includes('placeholder')) {
    return url.trim();
  }
  return DEFAULT_FALLBACK_IMAGE;
}

function escapeHTML(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function normalizeGmtLabel(text) {
  if (!text) return '';
  return String(text).replace(/GMT\+1/gi, 'GMT');
}

function getDateIsoByCategory(dateCategory) {
  const now = new Date();
  const offsetDays = dateCategory === 'yesterday' ? -1 : dateCategory === 'tomorrow' ? 1 : 0;
  const target = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offsetDays));
  return target.toISOString().slice(0, 10);
}

function getManualPosts() {
  const manualNews = [];
  const existingIds = new Set();

  const localData = safeParseJSON(localStorage.getItem(STORAGE_KEY), {});
  if (localData && Array.isArray(localData.news)) {
    localData.news.forEach(item => {
      if (item && item.id && (String(item.id).startsWith('manual-') || item.isManual) && !existingIds.has(item.id)) {
        existingIds.add(item.id);
        manualNews.push(item);
      }
    });
  }

  const mSaved = safeParseJSON(localStorage.getItem(MANUAL_POSTS_KEY), []);
  if (Array.isArray(mSaved)) {
    mSaved.forEach(item => {
      if (item && item.id && !existingIds.has(item.id)) {
        existingIds.add(item.id);
        manualNews.push(item);
      }
    });
  }

  return manualNews;
}

function getMergedNews() {
  const manualNews = getManualPosts();
  const manualIds = new Set(manualNews.map(m => m.id));
  const filteredDefault = DEFAULT_NEWS.filter(n => !manualIds.has(n.id));
  return [...manualNews, ...filteredDefault];
}

function getFilteredNews() {
  const all = getMergedNews();
  return all.filter(item => {
    const matchLeague = state.league === 'all' || item.league === state.league;
    const q = state.searchQuery.trim().toLowerCase();
    const matchSearch = !q ||
      (item.title && item.title.toLowerCase().includes(q)) ||
      (item.summary && item.summary.toLowerCase().includes(q)) ||
      (item.category && item.category.toLowerCase().includes(q));
    return matchLeague && matchSearch;
  });
}

function getMatchesByLeague(league = 'all') {
  if (!league || league === 'all') return ALL_MATCHES;
  return ALL_MATCHES.filter(m => m.league === league);
}

async function fetchMatchesFromApi(league, dateCategory) {
  const targetLeague = API_LEAGUES.has(league) ? league : 'PL';
  const dateIso = getDateIsoByCategory(dateCategory);
  const url = `/api/sports?type=matches&league=${encodeURIComponent(targetLeague)}&date=${encodeURIComponent(dateIso)}`;

  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Matches API error: ${res.status}`);
  const data = await res.json();
  return Array.isArray(data.matches) ? data.matches : [];
}

async function fetchStandingsFromApi(league) {
  const targetLeague = API_LEAGUES.has(league) ? league : 'PL';
  const url = `/api/sports?type=standings&league=${encodeURIComponent(targetLeague)}`;

  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Standings API error: ${res.status}`);
  const data = await res.json();
  if (Array.isArray(data.standingsTable)) return data.standingsTable;

  const totalTable =
    data?.standings?.find(s => s.type === 'TOTAL')?.table ||
    data?.standings?.[0]?.table ||
    [];

  return totalTable.map(row => ({
    pos: row.position,
    team: row.team?.shortName || row.team?.name || 'فريق',
    crest: row.team?.crest || '',
    played: row.playedGames,
    pts: row.points
  }));
}

function renderMatchesMarkup(items) {
  return items.map(m => `
    <div class="ticker-item ${m.isLive ? 'is-live' : ''}">
      <span class="ticker-league">${escapeHTML(m.leagueName)}</span>
      <span class="ticker-teams">${escapeHTML(m.home)} <strong>${escapeHTML(normalizeGmtLabel(m.scoreDisplay))}</strong> ${escapeHTML(m.away)}</span>
      <span class="ticker-status">${escapeHTML(normalizeGmtLabel(m.statusText))}</span>
    </div>
  `).join('');
}

async function renderTicker() {
  const container = document.getElementById('tickerMatchesContainer');
  if (!container) return;

  if (state.league === 'botola') {
    const botolaFallback = ALL_MATCHES.filter(m => m.league === 'botola');
    container.innerHTML = renderMatchesMarkup(botolaFallback);
    return;
  }

  try {
    const apiMatches = await fetchMatchesFromApi(state.league, state.dateCategory);
    if (apiMatches.length) {
      container.innerHTML = renderMatchesMarkup(apiMatches);
      return;
    }
  } catch (_) {}

  const list = getMatchesByLeague(state.league);
  const items = list.length ? list : ALL_MATCHES;
  container.innerHTML = renderMatchesMarkup(items);
}

async function renderTodayMatchesWidget() {
  const container = document.getElementById('todayMatchesWidget');
  if (!container) return;

  if (state.league === 'botola') {
    container.innerHTML = '<div class="empty-state">البطولة المغربية غير متوفرة حالياً في مصدر البيانات المباشر (التوقيت: GMT).</div>';
    return;
  }

  try {
    const apiMatches = await fetchMatchesFromApi(state.league, state.dateCategory);
    if (apiMatches.length) {
      container.innerHTML = apiMatches.map(m => `
        <div class="match-widget-row">
          <div class="match-meta">
            <span>${escapeHTML(m.leagueName)}</span>
            <span>${escapeHTML(normalizeGmtLabel(m.statusText))}</span>
          </div>
          <div class="match-teams-line">
            <strong>${escapeHTML(m.home)}</strong>
            <span class="match-score">${escapeHTML(normalizeGmtLabel(m.scoreDisplay))}</span>
            <strong>${escapeHTML(m.away)}</strong>
          </div>
        </div>
      `).join('');
      return;
    }
  } catch (_) {}

  const byDate = ALL_MATCHES.filter(m => m.dateCategory === state.dateCategory);
  const byLeague = state.league === 'all' ? byDate : byDate.filter(m => m.league === state.league);
  const list = byLeague.length ? byLeague : byDate;

  if (!list.length) {
    container.innerHTML = '<div class="empty-state">لا توجد مباريات في هذا التاريخ.</div>';
    return;
  }

  container.innerHTML = list.map(m => `
    <div class="match-widget-row">
      <div class="match-meta">
        <span>${escapeHTML(m.leagueName)}</span>
        <span>${escapeHTML(normalizeGmtLabel(m.statusText))}</span>
      </div>
      <div class="match-teams-line">
        <strong>${escapeHTML(m.home)}</strong>
        <span class="match-score">${escapeHTML(normalizeGmtLabel(m.scoreDisplay))}</span>
        <strong>${escapeHTML(m.away)}</strong>
      </div>
    </div>
  `).join('');
}

async function renderStandings() {
  const body = document.getElementById('standingsTableBody');
  const title = document.getElementById('currentLeagueStandingsTitle');
  if (title) {
    title.textContent = LEAGUE_LABELS[state.league] || 'الرئيسية';
  }
  if (!body) return;

  if (state.league === 'botola') {
    body.innerHTML = '<div class="empty-state">ترتيب البطولة المغربية غير متوفر عبر API الحالي.</div>';
    return;
  }

  try {
    const rows = await fetchStandingsFromApi(state.league);
    if (rows.length) {
      body.innerHTML = rows.map(r => `
        <div class="standing-row">
          <span class="standing-position">${r.pos}</span>
          <span class="standing-team">
            ${r.crest ? `<img src="${escapeHTML(r.crest)}" alt="" class="team-crest" loading="lazy">` : ''}
            <span>${escapeHTML(r.team)}</span>
          </span>
          <span>${r.played}</span>
          <strong class="standing-points">${r.pts}</strong>
        </div>
      `).join('');
      return;
    }
  } catch (_) {}

  const rows = STANDINGS_BY_LEAGUE[state.league] || STANDINGS_BY_LEAGUE.all;
  body.innerHTML = rows.map(r => `
    <div class="standing-row">
      <span class="standing-position">${r.pos}</span>
      <span class="standing-team"><span>${escapeHTML(r.team)}</span></span>
      <span>${r.played}</span>
      <strong class="standing-points">${r.pts}</strong>
    </div>
  `).join('');
}

function renderTrending() {
  const container = document.getElementById('trendingNewsWidget');
  if (!container) return;

  const list = getMergedNews().slice(0, 4);
  container.innerHTML = list.map((a, idx) => `
    <button type="button" class="trending-item" data-article-id="${escapeHTML(a.id)}" data-source-url="${escapeHTML(a.sourceUrl || '')}">
      <span class="trending-num">${idx + 1}</span>
      <span class="trending-title">${escapeHTML(a.title)}</span>
    </button>
  `).join('');
}

function renderHeroAndGrid() {
  const heroEl = document.getElementById('heroArticleContainer');
  const gridEl = document.getElementById('newsGridContainer');
  const list = getFilteredNews();

  if (heroEl) {
    const hero = list.find(n => n.isHero) || list[0];
    if (!hero) {
      heroEl.innerHTML = '<div class="empty-state">لا توجد أخبار مطابقة للبحث أو الدوري المختار.</div>';
    } else {
      heroEl.innerHTML = `
        <article class="hero-card" data-article-id="${escapeHTML(hero.id)}" data-source-url="${escapeHTML(hero.sourceUrl || '')}">
          <img src="${escapeHTML(resolveImage(hero))}" alt="${escapeHTML(hero.title)}" loading="eager">
          <div class="hero-overlay">
            <span class="badge">${escapeHTML(hero.category || 'أخبار')}</span>
            <h1>${escapeHTML(hero.title)}</h1>
            <p>${escapeHTML(hero.summary || '')}</p>
            <div class="article-meta">
              <span>${escapeHTML(hero.author || 'SPORT ZONE')}</span>
              <span>${escapeHTML(normalizeGmtLabel(hero.date || ''))}</span>
              <span>${escapeHTML(hero.readTime || '')}</span>
            </div>
          </div>
        </article>
      `;
    }
  }

  if (gridEl) {
    const heroId = (list.find(n => n.isHero) || list[0])?.id;
    const rest = list.filter(n => n.id !== heroId);
    gridEl.innerHTML = rest.map(a => `
      <article class="news-card" data-article-id="${escapeHTML(a.id)}" data-source-url="${escapeHTML(a.sourceUrl || '')}">
        <img src="${escapeHTML(resolveImage(a))}" alt="${escapeHTML(a.title)}" loading="lazy">
        <div class="news-card-body">
          <span class="badge">${escapeHTML(a.category || 'رياضة')}</span>
          <h3>${escapeHTML(a.title)}</h3>
          <p>${escapeHTML(a.summary || '')}</p>
          <div class="news-card-footer">
            <span>${escapeHTML(normalizeGmtLabel(a.date || ''))}</span>
            <button type="button" class="copy-article-btn" data-article-id="${escapeHTML(a.id)}">نسخ الرابط</button>
          </div>
        </div>
      </article>
    `).join('');
  }
}

function renderVideos() {
  const container = document.getElementById('videosContainer');
  if (!container) return;

  const videos = getMergedNews().filter(a => a.isVideo);
  const items = videos.length ? videos : getMergedNews().slice(0, 2);

  container.innerHTML = items.map(v => `
    <article class="video-card" data-article-id="${escapeHTML(v.id)}" data-source-url="${escapeHTML(v.sourceUrl || '')}">
      <img src="${escapeHTML(resolveImage(v))}" alt="${escapeHTML(v.title)}" loading="lazy">
      <div class="video-card-body">
        <span class="badge">🎬 تغطية مصورة</span>
        <h3>${escapeHTML(v.title)}</h3>
      </div>
    </article>
  `).join('');
}

function renderMatchesList(league = state.league) {
  const container = document.getElementById('matches-list') || document.querySelector('[data-matches-container]');
  if (!container) return;

  const matches = getMatchesByLeague(league);
  if (!matches.length) {
    container.innerHTML = '<div class="empty-state">لا توجد مباريات متاحة لهذا الدوري حالياً.</div>';
    return;
  }

  container.innerHTML = matches.map(m => `
    <div class="match-card">
      <div class="match-league">${escapeHTML(m.leagueName)}</div>
      <div class="match-teams">${escapeHTML(m.home)} vs ${escapeHTML(m.away)}</div>
      <div class="match-status">${escapeHTML(normalizeGmtLabel(m.scoreDisplay))} · ${escapeHTML(normalizeGmtLabel(m.statusText))}</div>
    </div>
  `).join('');
}

function updateSearchNotice() {
  const bar = document.getElementById('searchNoticeBar');
  const text = document.getElementById('searchNoticeText');
  if (!bar || !text) return;

  if (state.searchQuery.trim()) {
    text.textContent = `نتائج البحث عن: "${state.searchQuery.trim()}"`;
    bar.classList.remove('hidden');
  } else {
    bar.classList.add('hidden');
  }
}

function openSingleArticleView(articleId, pushHistory = true) {
  const section = document.getElementById('singleArticleView');
  const homeView = document.getElementById('mainHomeView');
  const article = getMergedNews().find(a => a.id === articleId);
  if (!section || !article) return;

  state.activeSingleArticleId = articleId;
  if (homeView) homeView.style.display = 'none';
  section.style.display = 'block';

  const paragraphs = String(article.content || article.summary || '')
    .split('\n\n')
    .filter(Boolean)
    .map(p => `<p>${escapeHTML(p)}</p>`)
    .join('');

  section.innerHTML = `
    <div class="single-article-actions">
      <button type="button" id="backHomeBtn">← العودة للرئيسية</button>
      <button type="button" id="copyCurrentArticleBtn">نسخ الرابط 📋</button>
    </div>
    <article class="single-article-card">
      <span class="badge">${escapeHTML(article.category || 'أخبار')}</span>
      <h1>${escapeHTML(article.title)}</h1>
      <div class="article-meta">
        <span>${escapeHTML(article.author || 'SPORT ZONE')}</span>
        <span>${escapeHTML(normalizeGmtLabel(article.date || ''))}</span>
        <span>${escapeHTML(article.readTime || '')}</span>
      </div>
      <img src="${escapeHTML(resolveImage(article))}" alt="${escapeHTML(article.title)}">
      <div class="single-article-body">${paragraphs}</div>
    </article>
  `;

  if (pushHistory && window.history && window.history.pushState) {
    window.history.pushState({ articleId }, article.title, `?article=${encodeURIComponent(articleId)}`);
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function syncActiveLeagueUI(league) {
  const buttons = document.querySelectorAll('[data-league], .league-tab-btn, .league-btn');
  buttons.forEach(btn => {
    const val = btn.getAttribute('data-league') || btn.dataset.league || 'all';
    const isActive = val === league;
    btn.classList.toggle('active', isActive);
  });
}

function renderAll() {
  syncActiveLeagueUI(state.league);
  updateSearchNotice();
  renderTicker();
  renderTodayMatchesWidget();
  renderStandings();
  renderTrending();
  renderHeroAndGrid();
  renderVideos();
  renderMatchesList(state.league);
}

function initLeagueButtons() {
  const buttons = document.querySelectorAll('[data-league], .league-tab-btn, .league-btn');
  buttons.forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      state.league = btn.getAttribute('data-league') || btn.dataset.league || 'all';
      if (state.activeSingleArticleId) {
        window.closeSingleArticleView();
        return;
      }
      renderAll();
    });
  });
}

function initDateTabs() {
  const container = document.getElementById('dateTabsContainer');
  if (!container) return;

  container.querySelectorAll('.date-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.dateCategory = btn.dataset.date || 'today';
      container.querySelectorAll('.date-tab-btn').forEach(b => b.classList.toggle('active', b === btn));
      renderTodayMatchesWidget();
    });
  });
}

function initSearch() {
  const input = document.getElementById('searchInput');
  const resetBtn = document.getElementById('resetSearchBtn');

  input?.addEventListener('input', (e) => {
    state.searchQuery = e.target.value || '';
    updateSearchNotice();
    renderHeroAndGrid();
  });

  resetBtn?.addEventListener('click', () => {
    state.searchQuery = '';
    if (input) input.value = '';
    renderAll();
  });
}

/* Social Share Helpers */
window.copyArticleLink = function(url) {
  const targetUrl = url || window.location.href;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(targetUrl).then(() => {
      showShareToast('تم نسخ رابط المقال بنجاح! 📋');
    }).catch(() => fallbackCopy(targetUrl));
  } else {
    fallbackCopy(targetUrl);
  }
};

function fallbackCopy(text) {
  try {
    const input = document.createElement('input');
    input.value = text;
    document.body.appendChild(input);
    input.select();
    document.execCommand('copy');
    document.body.removeChild(input);
    showShareToast('تم نسخ رابط المقال بنجاح! 📋');
  } catch (_) {
    showShareToast('تعذر نسخ الرابط تلقائياً ⚠️');
  }
}

function showShareToast(msg) {
  let toast = document.getElementById('szToast') || document.getElementById('sz-share-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'sz-share-toast';
    toast.className = 'toast';
    document.body.appendChild(toast);
  }
  toast.textContent = `✅ ${msg}`;
  toast.classList.add('show');
  toast.style.display = 'flex';
  toast.style.opacity = '1';
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.classList.remove('show');
    setTimeout(() => { toast.style.display = 'none'; }, 300);
  }, 2500);
}

window.handleReadArticle = function(articleId, sourceUrl) {
  if (sourceUrl && typeof sourceUrl === 'string' && (sourceUrl.startsWith('http://') || sourceUrl.startsWith('https://') || sourceUrl.startsWith('./articles/'))) {
    window.open(sourceUrl, '_blank', 'noopener,noreferrer');
    return;
  }
  openSingleArticleView(articleId, true);
};

window.closeSingleArticleView = function() {
  state.activeSingleArticleId = null;
  const section = document.getElementById('singleArticleView');
  const homeView = document.getElementById('mainHomeView');
  if (section) section.style.display = 'none';
  if (homeView) homeView.style.display = 'block';

  if (window.history && window.history.pushState) {
    window.history.pushState({}, document.title, window.location.pathname);
  } else {
    window.location.hash = '';
  }
  renderAll();
  window.scrollTo({ top: 0, behavior: 'smooth' });
};

function initDelegatedEvents() {
  document.addEventListener('click', (e) => {
    const copyBtn = e.target.closest('.copy-article-btn');
    if (copyBtn) {
      e.stopPropagation();
      const id = copyBtn.getAttribute('data-article-id') || '';
      const url = `${window.location.origin}/?article=${encodeURIComponent(id)}`;
      window.copyArticleLink(url);
      return;
    }

    if (e.target.closest('#backHomeBtn')) {
      window.closeSingleArticleView();
      return;
    }

    if (e.target.closest('#copyCurrentArticleBtn')) {
      window.copyArticleLink();
      return;
    }

    const articleTarget = e.target.closest('[data-article-id]');
    if (articleTarget) {
      const id = articleTarget.getAttribute('data-article-id');
      const sourceUrl = articleTarget.getAttribute('data-source-url') || '';
      if (id) {
        window.handleReadArticle(id, sourceUrl);
      }
    }
  });
}

window.szAppController = {
  state,
  render: renderAll,
  openSingleArticleView
};

document.addEventListener('DOMContentLoaded', () => {
  initLeagueButtons();
  initDateTabs();
  initSearch();
  initDelegatedEvents();
  renderAll();

  const params = new URLSearchParams(window.location.search);
  const articleId = params.get('article');
  if (articleId) {
    openSingleArticleView(articleId, false);
  }
});
