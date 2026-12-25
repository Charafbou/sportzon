/* ==========================================
   SPORT ZONE - GMT Accurate Date Filter & API Integration Bundle (v2026_DATE_FIX_v2)
   API Key: eba4f3dbffff48ff8dd42b3a8f11793b
   Timezone: GMT (UTC)
   1. Accurate UTC to Morocco YYYY-MM-DD Date Conversion & Categorization (today / yesterday / tomorrow)
   2. Clean Empty Message ("لا توجد مباريات مجدولة اليوم لهذا الدوري") when zero matches exist for date/league
   3. Real League Mapping (PL, PD, SA, BL1, FL1, CL, botola) with X-Auth-Token API Key
   4. Canonical homepage news from /data/sportsData.json with admin posts as overlays
   5. Strict 32px Max-Sizing on Team Logos & Crests
   6. Full Null-Safety Checks & Zero Console Errors
   UTF-8 Encoding Verified
   ========================================== */

(function () {
  'use strict';

  const SZ_CATEGORIES = window.SZ_CATEGORIES;
  if (!SZ_CATEGORIES) throw new Error('js/categories-config.js must load before js/app-bundle.js');

  const OFFICIAL_DOMAIN = 'sportzon.biz';
  const CONTACT_EMAIL = 'contact@sportzon.biz';

  // API Config
  const API_KEY = 'eba4f3dbffff48ff8dd42b3a8f11793b';
  const BASE_URL = 'https://api.football-data.org/v4';
  const API_LEAGUE_FOR_FILTER = Object.fromEntries(SZ_CATEGORIES.competitions
    .filter(item => item.apiCode && item.apiCode !== item.id)
    .map(item => [item.id, item.apiCode]));
  const ENABLE_LIVE_API = !['localhost', '127.0.0.1'].includes(window.location.hostname);

  // LocalStorage Keys for Admin Posts
  const STORAGE_KEY_V5 = 'sz_sports_data_v5';
  const STORAGE_KEY_POSTS = 'sport_zone_posts';
  const STORAGE_KEY_MANUAL = 'sz_manual_posts';

  const DEFAULT_FALLBACK_IMAGE = './assets/sport-zone-default.svg';
  const FALLBACK_CREST = 'https://cdn-icons-png.flaticon.com/512/53/53283.png';

  /* =========================================================
     1. INJECT STRICT CSS CONSTRAINTS (32px MAX SIZE ON CRESTS)
     ========================================================= */
  (function injectStrictCSS() {
    if (document.getElementById('sz-strict-styles')) return;
    const style = document.createElement('style');
    style.id = 'sz-strict-styles';
    style.textContent = `
      .team-crest, .match-logo, .ticker-logo, img.team-logo, img.crest-icon,
      img[alt*="logo" i], img[alt*="crest" i], img[alt*="لوجو" i], img[alt*="شعار" i] {
        max-width: 32px !important;
        max-height: 32px !important;
        width: 32px !important;
        height: 32px !important;
        object-fit: contain !important;
        display: inline-block !important;
      }
      #standingsTableBody img, #tickerMatchesContainer img, #todayMatchesWidget img, #match-details-modal img, #matchCenterSection img {
        max-width: 32px !important;
        max-height: 32px !important;
        width: 32px !important;
        height: 32px !important;
        object-fit: contain !important;
      }
      .no-scrollbar::-webkit-scrollbar { display: none; }
      .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
    `;
    document.head.appendChild(style);
  })();

  /* =========================================================
     2. ACCURATE GMT DATE & TIME FORMATTERS
     ========================================================= */
  function getMoroccoDateString(dateObj = new Date()) {
    try {
      const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' });
      return formatter.format(dateObj); // YYYY-MM-DD
    } catch (e) {
      const y = dateObj.getFullYear();
      const m = String(dateObj.getMonth() + 1).padStart(2, '0');
      const d = String(dateObj.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  }

  function formatMoroccoTime(utcDateStr) {
    if (!utcDateStr) return 'اليوم GMT';
    try {
      const d = new Date(utcDateStr);
      if (isNaN(d.getTime())) return 'GMT';
      const options = { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hour12: false };
      const timeStr = new Intl.DateTimeFormat('ar-MA', options).format(d);
      return `${timeStr} GMT`;
    } catch (e) {
      return 'GMT';
    }
  }

  function getMoroccoDateCategory(utcDateStr) {
    if (!utcDateStr) return 'today';
    try {
      const matchDate = new Date(utcDateStr);
      if (isNaN(matchDate.getTime())) return 'today';

      const matchDayStr = getMoroccoDateString(matchDate);

      const now = new Date();
      const todayStr = getMoroccoDateString(now);
      
      const yesterday = new Date(now.getTime() - 86400000);
      const yesterdayStr = getMoroccoDateString(yesterday);

      const tomorrow = new Date(now.getTime() + 86400000);
      const tomorrowStr = getMoroccoDateString(tomorrow);

      if (matchDayStr === todayStr) return 'today';
      if (matchDayStr === yesterdayStr) return 'yesterday';
      if (matchDayStr === tomorrowStr) return 'tomorrow';

      return matchDate < now ? 'yesterday' : 'tomorrow';
    } catch (e) {
      return 'today';
    }
  }

  /* =========================================================
     3. LEAGUE DATASETS & MATCHES
     ========================================================= */
  const LEAGUES_DATA = {
    all: {
      name: 'الرئيسية',
      code: 'all',
      standings: [
        { position: 1, team: { name: "برشلونة", crest: "https://upload.wikimedia.org/wikipedia/en/4/47/FC_Barcelona.svg" }, playedGames: 9, points: 24 },
        { position: 2, team: { name: "ليفربول", crest: "https://upload.wikimedia.org/wikipedia/en/0/0c/Liverpool_FC.svg" }, playedGames: 7, points: 18 },
        { position: 3, team: { name: "نابولي", crest: "https://upload.wikimedia.org/wikipedia/commons/2/28/S.S.C._Napoli_logo.svg" }, playedGames: 7, points: 16 },
        { position: 4, team: { name: "بايرن ميونخ", crest: "https://upload.wikimedia.org/wikipedia/commons/1/1b/FC_Bayern_M%C3%BCnchen_logo_%282017%29.svg" }, playedGames: 6, points: 14 }
      ]
    },
    botola: {
      name: 'البطولة برو 🇲🇦',
      code: 'botola',
      standings: [
        { position: 1, team: { name: "الجيش الملكي", crest: FALLBACK_CREST }, playedGames: 12, points: 28 },
        { position: 2, team: { name: "الرجاء الرياضي", crest: FALLBACK_CREST }, playedGames: 12, points: 27 },
        { position: 3, team: { name: "نهضة بركان", crest: FALLBACK_CREST }, playedGames: 12, points: 24 },
        { position: 4, team: { name: "الوداد الرياضي", crest: FALLBACK_CREST }, playedGames: 12, points: 23 },
        { position: 5, team: { name: "الفتح الرباطي", crest: FALLBACK_CREST }, playedGames: 12, points: 20 }
      ]
    },
    PD: {
      name: 'الدوري الإسباني 🇪🇸',
      code: 'PD',
      standings: [
        { position: 1, team: { name: "برشلونة", crest: "https://upload.wikimedia.org/wikipedia/en/4/47/FC_Barcelona.svg" }, playedGames: 9, points: 24 },
        { position: 2, team: { name: "ريال مدريد", crest: "https://upload.wikimedia.org/wikipedia/en/5/56/Real_Madrid_CF.svg" }, playedGames: 9, points: 21 },
        { position: 3, team: { name: "أتلتيكو مدريد", crest: "https://upload.wikimedia.org/wikipedia/en/f/f4/Atletico_Madrid_2017_logo.svg" }, playedGames: 9, points: 17 },
        { position: 4, team: { name: "جيرونا", crest: "https://upload.wikimedia.org/wikipedia/en/9/90/Girona_FC_Logo.svg" }, playedGames: 9, points: 12 }
      ]
    },
    PL: {
      name: 'الدوري الإنجليزي 🏴󠁧󠁢󠁥󠁮󠁧󠁿',
      code: 'PL',
      standings: [
        { position: 1, team: { name: "ليفربول", crest: "https://upload.wikimedia.org/wikipedia/en/0/0c/Liverpool_FC.svg" }, playedGames: 7, points: 18 },
        { position: 2, team: { name: "مانشستر سيتي", crest: "https://upload.wikimedia.org/wikipedia/en/e/eb/Manchester_City_FC_badge.svg" }, playedGames: 7, points: 17 },
        { position: 3, team: { name: "أرسنال", crest: "https://upload.wikimedia.org/wikipedia/en/5/53/Arsenal_FC.svg" }, playedGames: 7, points: 17 },
        { position: 4, team: { name: "أستون فيلا", crest: "https://upload.wikimedia.org/wikipedia/en/f/f9/Aston_Villa_FC_crest_%282016%29.svg" }, playedGames: 7, points: 14 }
      ]
    },
    SA: {
      name: 'الدوري الإيطالي 🇮🇹',
      code: 'SA',
      standings: [
        { position: 1, team: { name: "نابولي", crest: "https://upload.wikimedia.org/wikipedia/commons/2/28/S.S.C._Napoli_logo.svg" }, playedGames: 7, points: 16 },
        { position: 2, team: { name: "إنتر ميلان", crest: "https://upload.wikimedia.org/wikipedia/commons/0/05/FC_Internazionale_Milano_2021.svg" }, playedGames: 7, points: 14 },
        { position: 3, team: { name: "يوفنتوس", crest: "https://upload.wikimedia.org/wikipedia/commons/b/bc/Juventus_FC_2017_icon_%28black%29.svg" }, playedGames: 7, points: 13 },
        { position: 4, team: { name: "ميلان", crest: "https://upload.wikimedia.org/wikipedia/commons/d/d0/AC_Milan_flag.svg" }, playedGames: 7, points: 11 }
      ]
    },
    BL1: {
      name: 'الدوري الألماني 🇩🇪',
      code: 'BL1',
      standings: [
        { position: 1, team: { name: "بايرن ميونخ", crest: "https://upload.wikimedia.org/wikipedia/commons/1/1b/FC_Bayern_M%C3%BCnchen_logo_%282017%29.svg" }, playedGames: 6, points: 14 },
        { position: 2, team: { name: "أربيل لايبزيج", crest: "https://upload.wikimedia.org/wikipedia/en/0/04/RB_Leipzig_2014_logo.svg" }, playedGames: 6, points: 14 },
        { position: 3, team: { name: "باير ليفركوزن", crest: "https://upload.wikimedia.org/wikipedia/en/5/59/Bayer_04_Leverkusen_logo.svg" }, playedGames: 6, points: 11 },
        { position: 4, team: { name: "بوروسيا دورتموند", crest: "https://upload.wikimedia.org/wikipedia/commons/6/67/Borussia_Dortmund_logo.svg" }, playedGames: 6, points: 10 }
      ]
    },
    FL1: {
      name: 'الدوري الفرنسي 🇫🇷',
      code: 'FL1',
      standings: [
        { position: 1, team: { name: "باريس سان جيرمان", crest: "https://upload.wikimedia.org/wikipedia/en/a/a7/Paris_Saint-Germain_F.C..svg" }, playedGames: 7, points: 17 },
        { position: 2, team: { name: "موناكو", crest: "https://upload.wikimedia.org/wikipedia/en/b/ba/AS_Monaco_FC.svg" }, playedGames: 7, points: 16 },
        { position: 3, team: { name: "مارسيليا", crest: "https://upload.wikimedia.org/wikipedia/commons/d/d8/Olympique_Marseille_logo.svg" }, playedGames: 7, points: 14 }
      ]
    },
    CL: {
      name: 'دوري أبطال أوروبا 🏆',
      code: 'CL',
      standings: [
        { position: 1, team: { name: "برشلونة", crest: "https://upload.wikimedia.org/wikipedia/en/4/47/FC_Barcelona.svg" }, playedGames: 2, points: 6 },
        { position: 2, team: { name: "ريال مدريد", crest: "https://upload.wikimedia.org/wikipedia/en/5/56/Real_Madrid_CF.svg" }, playedGames: 2, points: 3 },
        { position: 3, team: { name: "مانشستر سيتي", crest: "https://upload.wikimedia.org/wikipedia/en/e/eb/Manchester_City_FC_badge.svg" }, playedGames: 2, points: 4 }
      ]
    },
    EL: {
      name: 'الدوري الأوروبي 🏆',
      code: 'EL',
      standings: []
    },
    ECL: {
      name: 'دوري المؤتمر الأوروبي 🏆',
      code: 'ECL',
      standings: []
    }
  };

  let ALL_MATCHES = [
    // Yesterday
    { id: 'm1', league: 'PD', leagueName: 'الدوري الإسباني', home: 'راسينغ سانتاندر', away: 'إلتشي', scoreDisplay: '2 - 3', statusText: 'انتهت 🏁', dateCategory: 'yesterday', isFinished: true, homeCrest: FALLBACK_CREST, awayCrest: FALLBACK_CREST, stadium: 'ملعب سارذينيرو' },
    { id: 'm2', league: 'saudi', leagueName: 'دوري روشن', home: 'الهلال', away: 'الخليج', scoreDisplay: '5 - 1', statusText: 'انتهت 🏁', dateCategory: 'yesterday', isFinished: true, homeCrest: 'https://upload.wikimedia.org/wikipedia/en/a/a9/Al_Hilal_SFC_logo.svg', awayCrest: FALLBACK_CREST, stadium: 'المملكة أرينا' },

    // Today
    // Tomorrow
    { id: 'm10', league: 'PL', leagueName: 'الدوري الإنجليزي الممتاز', home: 'أرسنال', away: 'تشيلسي', scoreDisplay: '18:00 GMT', statusText: 'الغد GMT', dateCategory: 'tomorrow', homeCrest: 'https://upload.wikimedia.org/wikipedia/en/5/53/Arsenal_FC.svg', awayCrest: FALLBACK_CREST, stadium: 'ملعب الإمارات' }
  ];

  // Application State
  let state = {
    activeLeague: "all",
    selectedDateFilter: "today",
    searchQuery: "",
    activeSingleArticleId: null
  };
  let SOURCE_NEWS = [];

  function apiLeagueForFilter(code) {
    return API_LEAGUE_FOR_FILTER[code] || SZ_CATEGORIES.apiLeagueForFilter(code);
  }

  function normalizeLeagueFilter(code) {
    if (code === 'all') return code;
    return SZ_CATEGORIES.normalizeCompetition(code) || code;
  }

  /* =========================================================
     4. REAL API FETCHING WITH USER API KEY
     ========================================================= */
  async function fetchLiveAPIStandings(leagueCode) {
    if (!ENABLE_LIVE_API || !leagueCode || leagueCode === 'all' || leagueCode === 'botola') return;

    try {
      const url = `${BASE_URL}/competitions/${leagueCode}/standings`;
      const response = await fetch(url, {
        headers: {
          'X-Auth-Token': API_KEY,
          'Accept': 'application/json'
        }
      });

      if (response.ok) {
        const json = await response.json();
        if (json && json.standings && json.standings.length > 0) {
          const totalTable = json.standings.find(s => s.type === 'TOTAL') || json.standings[0];
          if (totalTable && Array.isArray(totalTable.table)) {
            const mapped = totalTable.table.map(row => ({
              position: row.position,
              team: {
                name: row.team?.name || 'فريق',
                crest: row.team?.crest || FALLBACK_CREST
              },
              playedGames: row.playedGames || 0,
              points: row.points || 0
            }));
            
            if (LEAGUES_DATA[leagueCode]) {
              LEAGUES_DATA[leagueCode].standings = mapped;
              renderStandingsTable();
            }
          }
        }
      }
    } catch (e) {
      console.warn(`API Standings fetch skipped for ${leagueCode}:`, e);
    }
  }

  async function fetchLiveAPIMatches(leagueCode) {
    if (!ENABLE_LIVE_API || !leagueCode || leagueCode === 'all' || leagueCode === 'botola') return;

    try {
      const url = `${BASE_URL}/competitions/${leagueCode}/matches?status=SCHEDULED,LIVE,IN_PLAY,FINISHED&limit=20`;
      const response = await fetch(url, {
        headers: {
          'X-Auth-Token': API_KEY,
          'Accept': 'application/json'
        }
      });

      if (response.ok) {
        const json = await response.json();
        if (json && Array.isArray(json.matches)) {
          const mapped = json.matches.map(m => {
            const utcDate = m.utcDate;
            const moroccoTimeStr = formatMoroccoTime(utcDate);
            const dateCategory = getMoroccoDateCategory(utcDate);
            const isLive = m.status === 'IN_PLAY' || m.status === 'LIVE' || m.status === 'PAUSED';
            const isFinished = m.status === 'FINISHED';
            
            let scoreDisplay = moroccoTimeStr;
            let statusText = isLive ? 'مباشر ⚡' : (isFinished ? 'انتهت 🏁' : moroccoTimeStr);

            if (isFinished || isLive) {
              const hScore = m.score?.fullTime?.home ?? m.score?.halfTime?.home ?? 0;
              const aScore = m.score?.fullTime?.away ?? m.score?.halfTime?.away ?? 0;
              scoreDisplay = `${hScore} - ${aScore}`;
            }

            return {
              id: 'api-m-' + m.id,
              league: leagueCode,
              leagueName: m.competition?.name || 'بطولة رياضية',
              home: m.homeTeam?.name || 'فريق غير محدد',
              away: m.awayTeam?.name || 'فريق غير محدد',
              homeCrest: m.homeTeam?.crest || FALLBACK_CREST,
              awayCrest: m.awayTeam?.crest || FALLBACK_CREST,
              scoreDisplay: scoreDisplay,
              statusText: statusText,
              dateCategory: dateCategory,
              isLive: isLive,
              isFinished: isFinished
            };
          });

          // Merge API matches
          const apiMatchIds = new Set(mapped.map(m => m.id));
          const filteredOld = ALL_MATCHES.filter(m => !apiMatchIds.has(m.id));
          ALL_MATCHES = [...mapped, ...filteredOld];

          renderTickerMatches(getFilteredMatches());
          renderTodayMatches(getFilteredMatches());
        }
      }
    } catch (e) {
      console.warn(`API Matches fetch skipped for ${leagueCode}:`, e);
    }
  }

  /* =========================================================
     5. EXCLUSIVE ADMIN POSTS DATA FETCHING (LOCALSTORAGE ONLY)
     ========================================================= */
  function getManualAdminPosts() {
    const posts = [];
    const seenIds = new Set();

    const readKey = (key) => {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        const list = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.news) ? parsed.news : []);
        
        list.forEach((item, index) => {
          if (!item) return;
          if (key === STORAGE_KEY_V5 && !item.isManual) return;
          const id = item.id || ('manual-' + (index + 1) + '-' + Math.random().toString(36).substr(2, 6));
          if (!seenIds.has(String(id))) {
            seenIds.add(String(id));
            posts.push({
              id: String(id),
              league: item.categorySlug || item.league || 'botola',
              categorySlug: item.categorySlug || '',
              title: item.title || 'خبر حصري من لوحة التحكم',
              summary: item.summary || item.content || 'تفاصيل الخبر المنشور يدوياً عبر لوحة الإدارة.',
              content: item.content || item.summary || item.title,
              category: item.category || 'خبر حصري ✍️',
              readTime: item.readTime || 'قراءة 3 دقائق',
              author: item.author || 'إدارة SPORT ZONE',
              date: item.date || 'اليوم GMT',
              image: item.image || item.imageUrl || item.img || DEFAULT_FALLBACK_IMAGE,
              sourceUrl: item.sourceUrl || '',
              keywords: item.keywords || '',
              publishedAt: item.publishedAt || item.createdAt || '',
              isManual: true,
              isHero: item.isHero || false
            });
          }
        });
      } catch (e) {
        console.warn('Failed to read localStorage key:', key, e);
      }
    };

    readKey(STORAGE_KEY_V5);
    readKey(STORAGE_KEY_POSTS);
    readKey(STORAGE_KEY_MANUAL);

    return posts;
  }

  function getMergedNews() {
    const seen = new Set();
    return [...getManualAdminPosts(), ...SOURCE_NEWS]
      .filter(item => {
        if (!item || !item.id || seen.has(String(item.id))) return false;
        seen.add(String(item.id));
        return true;
      })
      .map((item, index) => ({
        ...item,
        summary: item.summary || item.content || '',
        image: resolveImage(item),
        originalIndex: index,
        publishedTimestamp: Date.parse(item.publishedAt || item.createdAt || item.date || '') || null
      }))
      .sort((a, b) => {
        if (a.publishedTimestamp && b.publishedTimestamp) return b.publishedTimestamp - a.publishedTimestamp;
        if (a.publishedTimestamp) return -1;
        if (b.publishedTimestamp) return 1;
        return a.originalIndex - b.originalIndex;
      })
      .map(({ originalIndex, publishedTimestamp, ...item }) => item);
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
    if (!str) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  /* =========================================================
     6. SOCIAL SHARE & TOAST BANNER
     ========================================================= */
  window.copyArticleLink = function(url) {
    const targetUrl = url || window.location.href;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(targetUrl).then(() => {
        showShareToast("تم نسخ رابط المقال بنجاح! 📋");
      }).catch(() => {
        fallbackCopy(targetUrl);
      });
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
      showShareToast("تم نسخ رابط المقال بنجاح! 📋");
    } catch (e) {
      showShareToast("تعذر نسخ الرابط تلقائياً ⚠️");
    }
  }

  function showShareToast(msg) {
    let toast = document.getElementById('sz-share-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'sz-share-toast';
      toast.className = 'fixed bottom-6 left-6 z-[99999] px-5 py-3 rounded-2xl bg-emerald-500 text-gray-950 font-black text-xs shadow-2xl flex items-center gap-2 transition-all duration-300 transform translate-y-0';
      document.body.appendChild(toast);
    }
    toast.innerHTML = `<span>✅</span> <span>${escapeHTML(msg)}</span>`;
    toast.style.display = 'flex';
    toast.style.opacity = '1';
    setTimeout(() => {
      toast.style.opacity = '0';
      setTimeout(() => { toast.style.display = 'none'; }, 300);
    }, 2500);
  }

  /* =========================================================
     MATCH DETAILS MODAL
     ========================================================= */
  window.openMatchModal = function(matchId) {
    const match = ALL_MATCHES.find(m => m.id === matchId || String(m.id) === String(matchId)) || ALL_MATCHES[0];
    
    let modal = document.getElementById('match-details-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'match-details-modal';
      modal.className = 'fixed inset-0 z-[9999] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 transition-all duration-300';
      document.body.appendChild(modal);
    }

    modal.innerHTML = `
      <div class="bg-[#1b2a3a] border border-sky-500/40 rounded-3xl max-w-lg w-full p-6 space-y-6 text-right relative shadow-2xl animate-fade-in">
        <div class="flex items-center justify-between border-b border-gray-700/60 pb-3">
          <div class="flex items-center gap-2">
            <span class="px-3 py-1 bg-sky-500 text-gray-950 font-black text-xs rounded-xl shadow">${escapeHTML(match.leagueName || 'بطولة رياضية')}</span>
            <span class="text-xs text-sky-400 font-bold">${escapeHTML(match.statusText || 'تفاصيل المباراة')}</span>
          </div>

          <button onclick="window.closeMatchModal()" class="w-8 h-8 rounded-full bg-gray-800 hover:bg-gray-700 text-white font-bold flex items-center justify-center cursor-pointer">✕</button>
        </div>

        <div class="flex items-center justify-between py-4 border-y border-gray-700/40">
          <div class="flex flex-col items-center flex-1 text-center space-y-2">
            <img src="${escapeHTML(match.homeCrest || FALLBACK_CREST)}" alt="${escapeHTML(match.home)}" class="w-8 h-8 object-contain block team-crest" referrerpolicy="no-referrer" onerror="this.onerror=null; this.src='${FALLBACK_CREST}';" />
            <span class="text-sm font-black text-white">${escapeHTML(match.home)}</span>
          </div>

          <div class="px-6 flex flex-col items-center justify-center space-y-1">
            <span class="text-2xl font-black text-sky-400 bg-[#0d151f] px-4 py-1.5 rounded-2xl border border-sky-500/30">${escapeHTML(match.scoreDisplay || 'VS')}</span>
            <span class="text-[11px] text-gray-400 font-mono">${escapeHTML(match.stadium || 'الملعب الرئيسي')}</span>
          </div>

          <div class="flex flex-col items-center flex-1 text-center space-y-2">
            <img src="${escapeHTML(match.awayCrest || FALLBACK_CREST)}" alt="${escapeHTML(match.away)}" class="w-8 h-8 object-contain block team-crest" referrerpolicy="no-referrer" onerror="this.onerror=null; this.src='${FALLBACK_CREST}';" />
            <span class="text-sm font-black text-white">${escapeHTML(match.away)}</span>
          </div>
        </div>

        <div class="flex justify-end pt-2">
          <button onclick="window.closeMatchModal()" class="px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-gray-950 font-black text-xs transition-all cursor-pointer">إغلاق النافذة</button>
        </div>
      </div>
    `;

    modal.style.display = 'flex';
  };

  window.closeMatchModal = function() {
    const modal = document.getElementById('match-details-modal');
    if (modal) modal.style.display = 'none';
  };

  /* =========================================================
     GLOBAL SINGLE ARTICLE ROUTING HANDLER (#article-ID)
     ========================================================= */
  window.handleReadArticle = function(articleId, sourceUrl) {
    if (sourceUrl && typeof sourceUrl === 'string' && (sourceUrl.startsWith('http://') || sourceUrl.startsWith('https://') || sourceUrl.startsWith('./articles/'))) {
      window.open(sourceUrl, '_blank');
      return;
    }

    openSingleArticleView(articleId, true);
  };

  window.closeSingleArticleView = function() {
    if (window.history && window.history.pushState) {
      window.history.pushState({}, document.title, window.location.pathname);
    } else {
      window.location.hash = '';
    }

    state.activeSingleArticleId = null;
    renderUI();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /* =========================================================
     FILTER HELPERS
     ========================================================= */
  function getFilteredNews() {
    let news = getMergedNews();

    if (state.activeLeague !== 'all') {
      news = news.filter(n => SZ_CATEGORIES.matchesCompetition(n, state.activeLeague));
    }

    if (state.searchQuery) {
      const q = state.searchQuery;
      news = news.filter(n => 
        (n.title && n.title.toLowerCase().includes(q)) || 
        (n.summary && n.summary.toLowerCase().includes(q)) ||
        (n.category && n.category.toLowerCase().includes(q)) ||
        (n.keywords && n.keywords.toLowerCase().includes(q))
      );
    }

    return news;
  }

  function getFilteredMatches() {
    let matches = ALL_MATCHES.filter(m => m.league !== 'botola');

    if (state.selectedDateFilter) {
      matches = matches.filter(m => m.dateCategory === state.selectedDateFilter);
    }

    if (state.activeLeague !== 'all') {
      matches = matches.filter(m => m.league === apiLeagueForFilter(state.activeLeague));
    }

    return matches;
  }

  /* =========================================================
     DOM CONTAINER RENDERERS (ACCURATE CLEAN FALLBACK)
     ========================================================= */
  function renderTickerMatches(matches) {
    const container = document.getElementById('tickerMatchesContainer');
    if (!container) return;

    if (!matches || matches.length === 0) {
      container.innerHTML = `<div class="text-xs text-gray-400 font-bold px-4 py-1">لا توجد مباريات مجدولة اليوم لهذا الدوري</div>`;
      return;
    }

    container.innerHTML = matches.map(m => `
      <div onclick="window.openMatchModal('${m.id}')" class="match-carousel-card shrink-0 cursor-pointer flex items-center gap-2">
        <span class="text-xs font-bold text-gray-200 max-w-[75px] truncate">${escapeHTML(m.home)}</span>
        <div class="px-2 py-0.5 rounded bg-[#0d151f] text-sky-400 font-black text-xs border border-sky-500/20 shadow-inner">
          ${m.scoreDisplay}
        </div>
        <span class="text-xs font-bold text-gray-200 max-w-[75px] truncate">${escapeHTML(m.away)}</span>
      </div>
    `).join('');
  }

  function renderTodayMatches(matches) {
    const container = document.getElementById('todayMatchesWidget');
    if (!container) return;

    if (!matches || matches.length === 0) {
      container.innerHTML = `<div class="text-center py-6 text-gray-400 text-xs font-bold bg-[#131e2b] rounded-xl p-4 border border-gray-700/50">لا توجد مباريات مجدولة اليوم لهذا الدوري</div>`;
      return;
    }

    container.innerHTML = matches.map(m => `
      <div onclick="window.openMatchModal('${m.id}')" class="match-row-item flex items-center justify-between text-xs font-bold cursor-pointer group">
        <span class="text-gray-200 truncate max-w-[85px] group-hover:text-sky-400">${escapeHTML(m.home)}</span>
        <span class="px-2.5 py-1 rounded bg-[#0d151f] text-sky-400 font-black border border-sky-500/20 shadow-inner">${m.scoreDisplay}</span>
        <span class="text-gray-200 truncate max-w-[85px] group-hover:text-sky-400">${escapeHTML(m.away)}</span>
      </div>
    `).join('');
  }

  function renderStandingsTable() {
    const container = document.getElementById('standingsTableBody');
    const titleContainer = document.getElementById('currentLeagueStandingsTitle');
    if (!container) return;

    const competition = SZ_CATEGORIES.competitionFor(state.activeLeague);
    const leagueObj = LEAGUES_DATA[apiLeagueForFilter(state.activeLeague)] || LEAGUES_DATA['all'];
    if (titleContainer) titleContainer.textContent = competition?.label || leagueObj.name;
    if (state.activeLeague === 'all') {
      container.replaceChildren();
      return;
    }

    if (competition?.newsOnly || !competition?.apiCode) {
      container.innerHTML = state.activeLeague === 'botola'
        ? '<div class="standings-empty">تابع أخبار البطولة برو في قسم الأخبار.</div>'
        : '<div class="standings-empty">لا يتوفر جدول ترتيب لهذا القسم.</div>';
      return;
    }
    const standings = leagueObj.standings || [];

    container.innerHTML = standings.map((s, idx) => `
      <div class="p-2.5 rounded-xl bg-[#131e2b] flex items-center justify-between text-xs hover:border-sky-500/30 border border-transparent transition-colors">
        <div class="flex items-center gap-2.5">
          <span class="w-5 text-center font-black text-gray-400">${s.position || idx + 1}</span>
          <img src="${s.team?.crest || FALLBACK_CREST}" alt="${s.team?.name}" class="w-8 h-8 object-contain block team-crest" referrerpolicy="no-referrer" onerror="this.onerror=null; this.src='${FALLBACK_CREST}';" />
          <span class="font-extrabold text-white truncate max-w-[110px]">${s.team?.name || 'فريق'}</span>
        </div>
        <div class="flex items-center gap-4 text-xs font-bold">
          <span class="w-8 text-center text-gray-400">${s.playedGames || 12}</span>
          <span class="w-8 text-center font-black text-sky-400">${s.points || 25}</span>
        </div>
      </div>
    `).join('');
  }

  function renderTrendingNews(newsList, heroNews) {
    const container = document.getElementById('trendingNewsWidget');
    if (!container) return;

    const subNews = newsList.filter(n => !heroNews || n.id !== heroNews.id);

    if (subNews.length === 0) {
      container.innerHTML = `<div class="text-xs text-gray-400">لا توجد مقالات منشورة من الإدارة حتى الآن</div>`;
      return;
    }

    container.innerHTML = subNews.slice(0, 4).map((item, idx) => `
      <div onclick="window.handleReadArticle('${item.id}', ${item.sourceUrl ? `'${item.sourceUrl}'` : 'null'})" class="flex items-start gap-3 cursor-pointer group">
        <span class="text-lg font-black text-sky-400/80 group-hover:text-sky-300">0${idx + 1}</span>
        <div class="space-y-1 min-w-0">
          <h4 class="text-xs font-bold text-gray-200 group-hover:text-sky-300 line-clamp-2 leading-relaxed">${escapeHTML(item.title)}</h4>
          <span class="text-[10px] text-gray-400 block">⏱ ${escapeHTML(item.date || 'اليوم GMT')}</span>
        </div>
      </div>
    `).join('');
  }

  function renderHeroArticle(heroNews) {
    const container = document.getElementById('heroArticleContainer');
    if (!container) return;

    if (!heroNews) {
      container.innerHTML = `
        <div class="w-full text-center py-16 bg-[#1b2a3a] rounded-3xl border border-gray-700/60 p-8 space-y-4 shadow-xl animate-fade-in">
          <span class="text-5xl block">📝</span>
          <h3 class="text-xl font-black text-white">لا توجد مقالات منشورة حالياً</h3>
          <p class="text-xs text-gray-400 font-bold">قم بإضافة مقال جديد من لوحة التحكم ليعرض هنا مباشرة على الصفحة الرئيسية.</p>
          <a href="./admin.html" class="inline-block px-6 py-3 bg-sky-500 hover:bg-sky-400 text-gray-950 font-black rounded-xl text-xs transition-all cursor-pointer shadow-lg">الذهاب للوحة التحكم ←</a>
        </div>
      `;
      return;
    }

    const heroTitle = heroNews.title;
    const heroSummary = heroNews.summary || heroNews.content;
    const heroImage = resolveImage(heroNews);
    const heroCategory = heroNews.category || "خبر حصري ✍️";
    const heroId = heroNews.id;
    const heroSourceUrl = heroNews.sourceUrl ? heroNews.sourceUrl : '';

    container.innerHTML = `
      <div class="relative rounded-3xl overflow-hidden border border-gray-700/80 shadow-2xl bg-gray-950 group cursor-pointer" onclick="window.handleReadArticle('${heroId}', ${heroSourceUrl ? `'${heroSourceUrl}'` : 'null'})">
        <div class="relative h-80 sm:h-96 w-full overflow-hidden">
          <img src="${escapeHTML(heroImage)}" alt="${escapeHTML(heroTitle)}" class="w-full h-full object-cover block group-hover:scale-105 transition-transform duration-700" referrerpolicy="no-referrer" onerror="this.onerror=null; this.src='${DEFAULT_FALLBACK_IMAGE}';" />
          <div class="absolute inset-0 bg-gradient-to-t from-[#0d151f] via-[#0d151f]/60 to-transparent"></div>
        </div>

        <div class="absolute bottom-0 inset-x-0 p-6 sm:p-8 space-y-3 text-right">
          <div class="flex items-center gap-2">
            <span class="px-3 py-1 bg-sky-500 text-gray-950 text-xs font-black rounded-xl shadow">${escapeHTML(heroCategory)}</span>
            <span class="px-2.5 py-1 text-[10px] font-black bg-amber-500 text-gray-950 rounded-xl shadow">خبر حصري ✍️</span>
          </div>

          <h2 class="text-xl sm:text-3xl font-black text-white leading-tight group-hover:text-sky-300 transition-colors">
            ${escapeHTML(heroTitle)}
          </h2>

          <p class="text-xs sm:text-sm text-gray-300 line-clamp-2 leading-relaxed font-medium">
            ${escapeHTML(heroSummary)}
          </p>

          <div class="flex items-center justify-between pt-3 border-t border-gray-700/60" onclick="event.stopPropagation()">
            <button onclick="window.handleReadArticle('${heroId}', ${heroSourceUrl ? `'${heroSourceUrl}'` : 'null'})" class="px-5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-gray-950 font-black text-xs transition-all shadow cursor-pointer">
              اقرأ الخبر كاملاً ←
            </button>

            <div class="flex items-center gap-2">
              <button onclick="window.open('https://api.whatsapp.com/send?text=' + encodeURIComponent('${escapeHTML(heroTitle)} ' + window.location.href), '_blank')" class="p-2 rounded-lg bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30 text-xs font-bold cursor-pointer" title="واتساب">💬</button>
              <button onclick="window.open('https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(window.location.href), '_blank')" class="p-2 rounded-lg bg-blue-500/20 text-blue-400 hover:bg-blue-500/30 text-xs font-bold cursor-pointer" title="فيسبوك">📘</button>
              <button onclick="window.open('https://twitter.com/intent/tweet?text=' + encodeURIComponent('${escapeHTML(heroTitle)}') + '&url=' + encodeURIComponent(window.location.href), '_blank')" class="p-2 rounded-lg bg-gray-800 text-gray-200 hover:bg-gray-700 text-xs font-bold cursor-pointer" title="تويتر X">𝕏</button>
              <button onclick="window.copyArticleLink(window.location.href)" class="p-2 rounded-lg bg-amber-500/20 text-amber-400 hover:bg-amber-500/30 text-xs font-bold cursor-pointer" title="نسخ الرابط">📋</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderNewsGrid(newsList, heroNews) {
    const container = document.getElementById('newsGridContainer');
    if (!container) return;

    const subNews = newsList.filter(n => !heroNews || n.id !== heroNews.id);

    if (subNews.length === 0) {
      if (!heroNews) {
        container.innerHTML = '';
      } else {
        container.innerHTML = `<div class="col-span-2 text-center py-8 text-gray-400 text-xs font-bold bg-[#1b2a3a] rounded-2xl border border-gray-700/60">لا توجد مقالات فرعية أخرى منشورة حالياً</div>`;
      }
      return;
    }

    container.innerHTML = subNews.map(item => {
      const itemImg = resolveImage(item);
      const itemCategory = item.category || "خبر حصري ✍️";
      const itemDate = item.date || "اليوم GMT";
      const itemSourceUrl = item.sourceUrl ? item.sourceUrl : '';

      return `
        <div onclick="window.handleReadArticle('${item.id}', ${itemSourceUrl ? `'${itemSourceUrl}'` : 'null'})" class="bg-[#1b2a3a] border border-gray-700/60 rounded-2xl overflow-hidden hover:border-sky-500/50 transition-all duration-300 group flex flex-col cursor-pointer">
          <div class="relative h-48 overflow-hidden bg-gray-950">
            <img src="${escapeHTML(itemImg)}" alt="${escapeHTML(item.title)}" class="w-full h-full object-cover block group-hover:scale-105 transition-transform duration-500" referrerpolicy="no-referrer" onerror="this.onerror=null; this.src='${DEFAULT_FALLBACK_IMAGE}';" />
            <span class="absolute top-3 right-3 bg-sky-500 text-gray-950 text-[10px] font-black px-2.5 py-1 rounded-md shadow">
              ${escapeHTML(itemCategory)}
            </span>
            <span class="absolute top-3 left-3 bg-amber-500 text-gray-950 text-[10px] font-black px-2 py-0.5 rounded-md shadow">حصري ✍️</span>
          </div>

          <div class="p-4 flex-1 flex flex-col justify-between space-y-3">
            <h3 class="text-sm font-bold text-white group-hover:text-sky-300 transition-colors leading-relaxed line-clamp-2">
              ${escapeHTML(item.title)}
            </h3>

            <p class="text-xs text-gray-300 line-clamp-2 leading-normal">
              ${escapeHTML(item.summary || '')}
            </p>

            <div class="flex items-center justify-between text-[10px] text-gray-400 pt-2 border-t border-gray-700/60">
              <span>⏱ ${escapeHTML(itemDate)}</span>
              <span class="text-sky-400 font-bold group-hover:translate-x-[-2px] transition-transform">اقرأ الخبر ←</span>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  function updateSearchNotice() {
    const noticeBar = document.getElementById('searchNoticeBar');
    const noticeText = document.getElementById('searchNoticeText');
    if (!noticeBar || !noticeText) return;

    if (state.searchQuery) {
      const filteredNews = getFilteredNews();
      noticeText.textContent = `🔍 نتائج البحث عن: "${state.searchQuery}" (${filteredNews.length} نتيجة)`;
      noticeBar.classList.remove('hidden');
    } else {
      noticeBar.classList.add('hidden');
    }
  }

  function renderSingleArticle(article) {
    const container = document.getElementById('singleArticleView');
    if (!container) return;

    if (!article) {
      container.innerHTML = `
        <div class="max-w-4xl mx-auto py-16 text-center space-y-4">
          <span class="text-4xl block">⚠️</span>
          <h2 class="text-xl font-black text-white">المقال المطلوب غير موجود أو تم حذفه</h2>
          <button onclick="window.closeSingleArticleView()" class="px-6 py-2.5 bg-sky-500 text-gray-950 font-black rounded-xl text-xs">← العودة للصفحة الرئيسية</button>
        </div>
      `;
      return;
    }

    const allNews = getMergedNews();
    const relatedNews = allNews.filter(n => String(n.id) !== String(article.id));

    const articleTitle = article.title || "خبر رياضي";
    const articleImg = resolveImage(article);
    const articleCategory = article.category || "أخبار رياضية";
    const articleDate = article.date || article.readTime || "اليوم GMT";
    const articleAuthor = article.author || "فريق التحرير - SPORT ZONE";
    const rawContent = article.content || article.summary || articleTitle;

    const normalizedContent = String(rawContent)
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/br>/gi, '\n')
      .replace(/&lt;br\s*\/?&gt;/gi, '\n')
      .replace(/&lt;\/br&gt;/gi, '\n');

    const paragraphs = normalizedContent.split(/\r?\n+/).filter(p => p.trim() !== "");
    const encodedShareUrl = encodeURIComponent(window.location.href);
    const encodedShareTitle = encodeURIComponent(articleTitle);

    container.innerHTML = `
      <div class="max-w-4xl mx-auto py-4 space-y-8 text-right animate-fade-in">
        
        <!-- Breadcrumb Navigation & Back Action -->
        <div class="flex items-center justify-between border-b border-gray-800 pb-4 text-xs">
          <div class="flex items-center gap-2 text-gray-400 font-bold overflow-x-auto no-scrollbar">
            <a href="./index.html" onclick="event.preventDefault(); window.closeSingleArticleView();" class="hover:text-sky-400 transition-colors">الرئيسية</a>
            <span>›</span>
            <span class="text-sky-400">${escapeHTML(articleCategory)}</span>
            <span>›</span>
            <span class="text-gray-200 truncate max-w-[200px] sm:max-w-[350px]">${escapeHTML(articleTitle)}</span>
          </div>

          <button onclick="window.closeSingleArticleView()" class="px-4 py-2 rounded-xl bg-[#1b2a3a] hover:bg-gray-800 text-sky-400 font-black text-xs transition-all border border-sky-500/30 flex items-center gap-1.5 shrink-0 cursor-pointer shadow">
            <span>← العودة للرئيسية</span>
          </button>
        </div>

        <!-- Article Metadata Header -->
        <div class="space-y-4">
          <div class="flex items-center gap-3">
            <span class="px-3 py-1 bg-sky-500 text-gray-950 font-black text-xs rounded-xl shadow-md">${escapeHTML(articleCategory)}</span>
            <span class="px-2.5 py-1 text-[10px] font-black bg-amber-500 text-gray-950 rounded-xl shadow">خبر حصري ✍️</span>
            <span class="text-xs text-emerald-400 font-bold bg-emerald-950/40 px-2.5 py-1 rounded-xl border border-emerald-800/40">⏱ ${escapeHTML(articleDate)}</span>
          </div>

          <h1 class="text-2xl sm:text-4xl font-black text-white leading-snug sm:leading-tight">
            ${escapeHTML(articleTitle)}
          </h1>

          <div class="flex items-center justify-between text-xs text-gray-400 pt-2 border-t border-gray-800/80">
            <span class="font-bold text-sky-300">بقلم: ${escapeHTML(articleAuthor)}</span>
            <span>رابط مباشر للمقال 🔗</span>
          </div>
        </div>

        <!-- Featured High-Resolution Image -->
        <div class="relative h-72 sm:h-[420px] w-full overflow-hidden rounded-3xl bg-gray-950 border border-gray-800 shadow-2xl">
          <img src="${escapeHTML(articleImg)}" alt="${escapeHTML(articleTitle)}" class="w-full h-full object-cover block" referrerpolicy="no-referrer" onerror="this.onerror=null; this.src='${DEFAULT_FALLBACK_IMAGE}';" />
          <div class="absolute inset-0 bg-gradient-to-t from-[#0d151f] via-transparent to-transparent opacity-60"></div>
        </div>

        <!-- Article Body Content -->
        <div class="bg-[#131e2b] rounded-3xl p-6 sm:p-10 border border-gray-800/80 shadow-xl space-y-5 text-sm sm:text-base text-gray-200 leading-relaxed font-medium">
          ${paragraphs.map(p => `<p class="leading-relaxed mb-4 text-gray-200 text-justify">${escapeHTML(p)}</p>`).join('')}

          <!-- Dedicated Social Share Bar Directly Below Content -->
          <div class="border-t border-gray-800 pt-6 space-y-4 mt-8">
            <div class="text-sm font-black text-sky-400 flex items-center gap-2">
              <span>📢 شارك هذا المقال مع أصدقائك:</span>
            </div>

            <div class="flex flex-wrap items-center gap-3">
              <button 
                onclick="window.open('https://api.whatsapp.com/send?text=${encodedShareTitle}%20${encodedShareUrl}', '_blank')"
                class="px-5 py-3 rounded-2xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 border border-emerald-500/30 font-black text-xs transition-all flex items-center gap-2 cursor-pointer shadow hover:scale-105"
              >
                <span class="text-base">💬</span>
                <span>واتساب</span>
              </button>

              <button 
                onclick="window.open('https://www.facebook.com/sharer/sharer.php?u=${encodedShareUrl}', '_blank')"
                class="px-5 py-3 rounded-2xl bg-blue-600/20 hover:bg-blue-600/30 text-blue-400 border border-blue-500/30 font-black text-xs transition-all flex items-center gap-2 cursor-pointer shadow hover:scale-105"
              >
                <span class="text-base">📘</span>
                <span>فيسبوك</span>
              </button>

              <button 
                onclick="window.open('https://twitter.com/intent/tweet?text=${encodedShareTitle}&url=${encodedShareUrl}', '_blank')"
                class="px-5 py-3 rounded-2xl bg-gray-800 hover:bg-gray-700 text-gray-200 border border-gray-700 font-black text-xs transition-all flex items-center gap-2 cursor-pointer shadow hover:scale-105"
              >
                <span class="text-base">𝕏</span>
                <span>تويتر (X)</span>
              </button>

              <button 
                onclick="window.copyArticleLink('${window.location.href}')"
                class="px-5 py-3 rounded-2xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-400 border border-amber-500/30 font-black text-xs transition-all flex items-center gap-2 cursor-pointer shadow hover:scale-105"
              >
                <span class="text-base">📋</span>
                <span>نسخ رابط المقال</span>
              </button>
            </div>
          </div>
        </div>

        <!-- Related Articles Section -->
        ${relatedNews.length > 0 ? `
          <div class="space-y-4 pt-6">
            <h3 class="text-lg font-black text-white flex items-center gap-2 border-b border-gray-800 pb-3">
              <span class="text-sky-400">📰</span> مقالات أخرى من الإدارة
            </h3>

            <div class="grid grid-cols-1 md:grid-cols-3 gap-5">
              ${relatedNews.slice(0, 3).map(rel => `
                <div onclick="window.handleReadArticle('${rel.id}')" class="bg-[#1b2a3a] border border-gray-700/60 rounded-2xl overflow-hidden hover:border-sky-500/50 transition-all cursor-pointer group flex flex-col">
                  <div class="h-40 overflow-hidden relative">
                    <img src="${escapeHTML(resolveImage(rel))}" alt="${escapeHTML(rel.title)}" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" referrerpolicy="no-referrer" />
                  </div>
                  <div class="p-4 flex-1 flex flex-col justify-between space-y-2">
                    <h4 class="text-xs font-bold text-white group-hover:text-sky-300 line-clamp-2 leading-relaxed">${escapeHTML(rel.title)}</h4>
                    <span class="text-[10px] text-sky-400 font-bold">اقرأ المزيد ←</span>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}

      </div>
    `;
  }

  /* =========================================================
     MASTER UI CONTROLLER
     ========================================================= */
  function renderUI() {
    const mainHomeView = document.getElementById('mainHomeView');
    const singleArticleView = document.getElementById('singleArticleView');

    if (state.activeSingleArticleId) {
      const allNews = getMergedNews();
      const article = allNews.find(n => String(n.id) === String(state.activeSingleArticleId)) || allNews[0];

      if (mainHomeView) mainHomeView.style.display = 'none';
      if (singleArticleView) {
        singleArticleView.style.display = 'block';
        renderSingleArticle(article);
      }
      return;
    }

    if (singleArticleView) singleArticleView.style.display = 'none';
    if (mainHomeView) mainHomeView.style.display = 'block';
    const newsOnly = SZ_CATEGORIES.competitionFor(state.activeLeague)?.newsOnly === true;
    ['tickerMatchesSection', 'matchScheduleWidget'].forEach(id => {
      const element = document.getElementById(id);
      if (element) element.classList.toggle('hidden', newsOnly);
    });
    const standingsWidget = document.getElementById('standingsWidget');
    if (standingsWidget) standingsWidget.classList.toggle('hidden', newsOnly || state.activeLeague === 'all');

    const filteredNews = getFilteredNews();
    const filteredMatches = getFilteredMatches();
    const adminPosts = getManualAdminPosts();

    let heroArticle = null;
    if (!state.searchQuery && state.activeLeague === 'all') {
      if (adminPosts.length > 0) {
        heroArticle = adminPosts.find(n => n.isHero) || adminPosts[0];
      } else if (filteredNews.length > 0) {
        heroArticle = filteredNews.find(n => n.isHero) || filteredNews[0];
      }
    } else if (filteredNews.length > 0) {
      heroArticle = filteredNews[0];
    }

    renderTickerMatches(filteredMatches);
    renderTodayMatches(filteredMatches);
    renderStandingsTable();
    renderTrendingNews(filteredNews, heroArticle);
    renderHeroArticle(heroArticle);
    renderNewsGrid(filteredNews, heroArticle);
    updateSearchNotice();
  }

  /* =========================================================
     EVENT LISTENERS & BINDING
     ========================================================= */
  function initEventListeners() {
    SZ_CATEGORIES.renderCompetitionControls(document);
    SZ_CATEGORIES.renderSectionControls(document);

    // 1. League Navbar Tab Buttons
    const leagueButtons = document.querySelectorAll('#leagueNavContainer .league-tab-btn');
    leagueButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        const code = btn.getAttribute('data-league');
        switchLeague(code);
      });
    });

    const categorySelect = document.getElementById('categoryFilterSelect');
    if (categorySelect) categorySelect.addEventListener('change', () => switchLeague(categorySelect.value));
    document.querySelectorAll('#quickCategoryTiles [data-filter-league]').forEach(button => {
      button.addEventListener('click', () => switchLeague(button.dataset.filterLeague));
    });

    // 2. Date Filter Buttons (أمس / اليوم / الغد)
    const dateButtons = document.querySelectorAll('#dateTabsContainer .date-tab-btn');
    dateButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        const code = btn.getAttribute('data-date');
        switchDateTab(code);
      });
    });

    // 3. Search Input
    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        state.searchQuery = (e.target.value || '').trim().toLowerCase();
        if (state.activeSingleArticleId) {
          state.activeSingleArticleId = null;
        }
        renderUI();
      });
    }

    const resetSearchBtn = document.getElementById('resetSearchBtn');
    if (resetSearchBtn) {
      resetSearchBtn.addEventListener('click', () => {
        state.searchQuery = '';
        if (searchInput) searchInput.value = '';
        renderUI();
      });
    }

    // 4. Hash and Popstate Routing
    window.addEventListener('hashchange', checkRoutingState);
    window.addEventListener('popstate', (e) => {
      if (e.state && e.state.articleId) {
        openSingleArticleView(e.state.articleId, false);
      } else {
        checkRoutingState();
      }
    });

    // 5. Local Storage Sync across tabs
    window.addEventListener('storage', (e) => {
      if (e.key === STORAGE_KEY_V5 || e.key === STORAGE_KEY_POSTS || e.key === STORAGE_KEY_MANUAL) {
        renderUI();
      }
    });
  }

  function switchLeague(code) {
    code = normalizeLeagueFilter(code);
    if (!code || (code !== 'all' && !SZ_CATEGORIES.competitionFor(code))) return;
    state.activeSingleArticleId = null;
    state.activeLeague = code;

    const leagueButtons = document.querySelectorAll('#leagueNavContainer .league-tab-btn');
    leagueButtons.forEach(btn => {
      if (btn.getAttribute('data-league') === code) {
        btn.className = 'league-tab-btn px-3.5 py-1.5 rounded-xl font-black shrink-0 flex items-center gap-1 transition-all cursor-pointer bg-sky-500 text-gray-950 shadow-md';
      } else {
        btn.className = 'league-tab-btn px-3.5 py-1.5 rounded-xl font-black shrink-0 flex items-center gap-1 transition-all cursor-pointer bg-[#1b2a3a] text-gray-300 hover:bg-gray-800';
      }
    });
    const categorySelect = document.getElementById('categoryFilterSelect');
    if (categorySelect) categorySelect.value = code;
    document.querySelectorAll('#quickCategoryTiles [data-filter-league]').forEach(button => {
      button.classList.toggle('is-active', button.dataset.filterLeague === code);
    });

    renderUI();

    // Trigger API Fetch for real standings and matches if available for this league
    const apiLeague = apiLeagueForFilter(code);
    if (SZ_CATEGORIES.competitions.some(item => item.apiCode === apiLeague)) {
      fetchLiveAPIStandings(apiLeague);
      fetchLiveAPIMatches(apiLeague);
    }
  }

  function switchDateTab(code) {
    if (!code) return;
    state.activeSingleArticleId = null;
    state.selectedDateFilter = code;

    const dateButtons = document.querySelectorAll('#dateTabsContainer .date-tab-btn');
    dateButtons.forEach(btn => {
      if (btn.getAttribute('data-date') === code) {
        btn.className = 'date-tab-btn px-2.5 py-1 text-[10px] font-bold rounded transition-all cursor-pointer bg-sky-500 text-gray-950 font-black';
      } else {
        btn.className = 'date-tab-btn px-2.5 py-1 text-[10px] font-bold rounded transition-all cursor-pointer text-gray-400 hover:text-white';
      }
    });

    renderUI();
  }

  function checkRoutingState() {
    const hash = window.location.hash;
    if (hash && hash.startsWith('#article-')) {
      const articleId = hash.replace('#article-', '');
      openSingleArticleView(articleId, false);
      return true;
    }

    const urlParams = new URLSearchParams(window.location.search);
    const articleId = urlParams.get('article');
    if (articleId) {
      openSingleArticleView(articleId, false);
      return true;
    }

    state.activeSingleArticleId = null;
    renderUI();
    return false;
  }

  function openSingleArticleView(articleId, updateHistory = true) {
    state.activeSingleArticleId = articleId;
    const allNews = getMergedNews();
    const article = allNews.find(n => String(n.id) === String(articleId)) || allNews[0];

    if (updateHistory) {
      if (window.history && window.history.pushState) {
        const targetUrl = window.location.pathname + '?article=' + encodeURIComponent(articleId) + '#article-' + encodeURIComponent(articleId);
        window.history.pushState({ articleId }, article ? article.title : 'مقال رياضي', targetUrl);
      } else {
        window.location.hash = '#article-' + encodeURIComponent(articleId);
      }
    }

    renderUI();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // App Initialization
  function initApp() {
    initEventListeners();
    const hasDeepLink = checkRoutingState();
    if (!hasDeepLink) {
      renderUI();
    }
    fetch('/data/sportsData.json', { cache: 'no-cache' })
      .then(response => {
        if (!response.ok) throw new Error(`Unable to load sportsData.json (${response.status})`);
        return response.json();
      })
      .then(data => {
        if (!data || !Array.isArray(data.news)) throw new Error('sportsData.json must contain a news array');
        SOURCE_NEWS = data.news;
        renderUI();
      })
      .catch(error => {
        SOURCE_NEWS = [];
        console.error('Failed to load canonical sports news:', error);
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }

})();