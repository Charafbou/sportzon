/* ==========================================
   SPORT ZONE - Morocco GMT+1 Timezone & Date Filter API Service
   CORS-safe proxy first + localStorage cache + offline fallback
   ========================================== */

const FALLBACK_CREST = 'https://cdn-icons-png.flaticon.com/512/53/53283.png';
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

const FALLBACK_MATCHES = {
  PL: [
    {
      id: 'fb-pl-1',
      league: 'PL',
      leagueName: 'الدوري الإنجليزي الممتاز',
      home: 'مانشستر سيتي',
      away: 'ليفربول',
      homeCrest: FALLBACK_CREST,
      awayCrest: FALLBACK_CREST,
      scoreDisplay: '17:30 GMT+1',
      statusText: 'اليوم GMT+1',
      dateCategory: 'today',
      isLive: false,
      isFinished: false
    },
    {
      id: 'fb-pl-2',
      league: 'PL',
      leagueName: 'الدوري الإنجليزي الممتاز',
      home: 'أرسنال',
      away: 'تشيلسي',
      homeCrest: FALLBACK_CREST,
      awayCrest: FALLBACK_CREST,
      scoreDisplay: '18:00 GMT+1',
      statusText: 'الغد GMT+1',
      dateCategory: 'tomorrow',
      isLive: false,
      isFinished: false
    }
  ],
  PD: [
    {
      id: 'fb-pd-1',
      league: 'PD',
      leagueName: 'الدوري الإسباني',
      home: 'راسينغ سانتاندر',
      away: 'إلتشي',
      homeCrest: FALLBACK_CREST,
      awayCrest: FALLBACK_CREST,
      scoreDisplay: '2 - 3',
      statusText: 'انتهت 🏁',
      dateCategory: 'yesterday',
      isLive: false,
      isFinished: true
    }
  ],
  botola: [
    {
      id: 'fb-botola-1',
      league: 'botola',
      leagueName: 'البطولة المغربية',
      home: 'الوداد الرياضي',
      away: 'الرجاء الرياضي',
      homeCrest: FALLBACK_CREST,
      awayCrest: FALLBACK_CREST,
      scoreDisplay: '20:00 GMT+1',
      statusText: 'مباشر ⚡',
      dateCategory: 'today',
      isLive: true,
      isFinished: false
    }
  ]
};

const FALLBACK_STANDINGS = {
  PL: [
    { position: 1, team: { name: 'Liverpool', crest: FALLBACK_CREST }, playedGames: 16, points: 39 },
    { position: 2, team: { name: 'Arsenal', crest: FALLBACK_CREST }, playedGames: 16, points: 33 },
    { position: 3, team: { name: 'Manchester City', crest: FALLBACK_CREST }, playedGames: 16, points: 30 }
  ],
  PD: [
    { position: 1, team: { name: 'Barcelona', crest: FALLBACK_CREST }, playedGames: 17, points: 38 },
    { position: 2, team: { name: 'Real Madrid', crest: FALLBACK_CREST }, playedGames: 17, points: 37 },
    { position: 3, team: { name: 'Atletico Madrid', crest: FALLBACK_CREST }, playedGames: 17, points: 35 }
  ]
};

export function getMoroccoDateString(dateObj = new Date()) {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Casablanca',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });
    return formatter.format(dateObj);
  } catch (e) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
}

export function formatMoroccoTime(utcDateStr) {
  if (!utcDateStr) return 'اليوم GMT+1';
  try {
    const d = new Date(utcDateStr);
    if (isNaN(d.getTime())) return 'GMT+1';
    const options = {
      timeZone: 'Africa/Casablanca',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    };
    const timeStr = new Intl.DateTimeFormat('ar-MA', options).format(d);
    return `${timeStr} GMT+1`;
  } catch (e) {
    return 'GMT+1';
  }
}

export function getMoroccoDateCategory(utcDateStr) {
  if (!utcDateStr) return 'today';
  try {
    const matchDate = new Date(utcDateStr);
    if (isNaN(matchDate.getTime())) return 'today';

    const matchDayStr = getMoroccoDateString(matchDate);
    const now = new Date();
    const todayStr = getMoroccoDateString(now);
    const yesterdayStr = getMoroccoDateString(new Date(now.getTime() - 86400000));
    const tomorrowStr = getMoroccoDateString(new Date(now.getTime() + 86400000));

    if (matchDayStr === todayStr) return 'today';
    if (matchDayStr === yesterdayStr) return 'yesterday';
    if (matchDayStr === tomorrowStr) return 'tomorrow';

    return matchDate < now ? 'yesterday' : 'tomorrow';
  } catch (e) {
    return 'today';
  }
}

function readCache(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.timestamp || (Date.now() - parsed.timestamp) > CACHE_TTL_MS) {
      return null;
    }
    return parsed.data;
  } catch (_) {
    return null;
  }
}

function writeCache(key, data) {
  try {
    localStorage.setItem(key, JSON.stringify({ timestamp: Date.now(), data }));
  } catch (_) {}
}

export class SportsApiService {
  constructor() {
    this.proxyBase = '/api';
    this.standingsCache = {};
    this.matchesCache = {};
  }

  async fetchLeagueStandings(leagueCode) {
    if (!leagueCode || leagueCode === 'all' || leagueCode === 'botola') return null;
    if (this.standingsCache[leagueCode]) return this.standingsCache[leagueCode];

    const cacheKey = `sz_standings_${leagueCode}`;
    const cached = readCache(cacheKey);
    if (cached) {
      this.standingsCache[leagueCode] = cached;
      return cached;
    }

    try {
      const response = await fetch(`${this.proxyBase}/standings?competition=${encodeURIComponent(leagueCode)}`);
      if (response.ok) {
        const json = await response.json();
        const rows = Array.isArray(json?.table) ? json.table : json?.standings?.[0]?.table;
        if (Array.isArray(rows) && rows.length > 0) {
          const mapped = rows.map(row => ({
            position: row.position,
            team: {
              name: row.team?.name || 'فريق',
              crest: row.team?.crest || FALLBACK_CREST
            },
            playedGames: row.playedGames || 0,
            points: row.points || 0
          }));
          this.standingsCache[leagueCode] = mapped;
          writeCache(cacheKey, mapped);
          return mapped;
        }
      }
    } catch (_) {
      // Fallback silently to avoid CORS console errors
    }

    const fallback = FALLBACK_STANDINGS[leagueCode] || FALLBACK_STANDINGS.PL;
    this.standingsCache[leagueCode] = fallback;
    return fallback;
  }

  async fetchLeagueMatches(leagueCode) {
    if (!leagueCode || leagueCode === 'all') {
      return [
        ...(FALLBACK_MATCHES.botola || []),
        ...(FALLBACK_MATCHES.PL || []),
        ...(FALLBACK_MATCHES.PD || [])
      ];
    }

    if (this.matchesCache[leagueCode]) return this.matchesCache[leagueCode];

    const cacheKey = `sz_matches_${leagueCode}`;
    const cached = readCache(cacheKey);
    if (cached) {
      this.matchesCache[leagueCode] = cached;
      return cached;
    }

    if (leagueCode !== 'botola') {
      try {
        const response = await fetch(`${this.proxyBase}/matches?competition=${encodeURIComponent(leagueCode)}`);
        if (response.ok) {
          const json = await response.json();
          if (Array.isArray(json?.matches) && json.matches.length > 0) {
            const mapped = json.matches.map(m => {
              const utcDate = m.utcDate;
              const moroccoTimeStr = formatMoroccoTime(utcDate);
              const dateCategory = getMoroccoDateCategory(utcDate);
              const isLive = m.status === 'IN_PLAY' || m.status === 'LIVE' || m.status === 'PAUSED';
              const isFinished = m.status === 'FINISHED';
              const scoreDisplay = (isFinished || isLive)
                ? `${m.score?.fullTime?.home ?? 0} - ${m.score?.fullTime?.away ?? 0}`
                : moroccoTimeStr;

              return {
                id: 'api-m-' + m.id,
                league: leagueCode,
                leagueName: m.competition?.name || 'بطولة رياضية',
                home: m.homeTeam?.name || 'الفريق الأرضي',
                away: m.awayTeam?.name || 'الفريق الضيف',
                homeCrest: m.homeTeam?.crest || FALLBACK_CREST,
                awayCrest: m.awayTeam?.crest || FALLBACK_CREST,
                scoreDisplay,
                statusText: isLive ? 'مباشر ⚡' : (isFinished ? 'انتهت 🏁' : moroccoTimeStr),
                dateCategory,
                isLive,
                isFinished
              };
            });

            this.matchesCache[leagueCode] = mapped;
            writeCache(cacheKey, mapped);
            return mapped;
          }
        }
      } catch (_) {
        // Fallback silently to avoid CORS console errors
      }
    }

    const fallback = FALLBACK_MATCHES[leagueCode] || FALLBACK_MATCHES.PL;
    this.matchesCache[leagueCode] = fallback;
    return fallback;
  }
}

export const sportsApi = new SportsApiService();