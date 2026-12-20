const SPORTS_API_CACHE = new Map();
const SPORTS_API_TTL_MS = 60 * 1000;
const SPORTS_API_INFLIGHT = new Map();

function normalizeMatchStatus(status, utcDate) {
  const raw = String(status || '').toUpperCase();
  if (raw === 'IN_PLAY' || raw === 'LIVE' || raw === 'PAUSED') {
    return { statusText: 'مباشر ⚡', isLive: true };
  }
  if (raw === 'FINISHED' || raw === 'FT') {
    return { statusText: 'انتهت 🏁', isLive: false };
  }
  if (utcDate) {
    const d = new Date(utcDate);
    if (!Number.isNaN(d.getTime())) {
      const hh = String(d.getUTCHours()).padStart(2, '0');
      const mm = String(d.getUTCMinutes()).padStart(2, '0');
      return { statusText: `${hh}:${mm} GMT`, isLive: false };
    }
  }
  return { statusText: normalizeGmtLabel(status || 'GMT'), isLive: false };
}

function normalizeMatchItem(item, fallbackLeague, index = 0) {
  if (!item || typeof item !== 'object') return null;

  const home =
    item.home ||
    item.homeTeam?.shortName ||
    item.homeTeam?.name ||
    'فريق 1';
  const away =
    item.away ||
    item.awayTeam?.shortName ||
    item.awayTeam?.name ||
    'فريق 2';

  const homeGoals = item.score?.fullTime?.home ?? item.fullTime?.home ?? null;
  const awayGoals = item.score?.fullTime?.away ?? item.fullTime?.away ?? null;

  let scoreDisplay = item.scoreDisplay || item.score || '';
  if (!scoreDisplay && homeGoals !== null && awayGoals !== null) {
    scoreDisplay = `${homeGoals} - ${awayGoals}`;
  }
  if (!scoreDisplay && item.utcDate) {
    const d = new Date(item.utcDate);
    if (!Number.isNaN(d.getTime())) {
      const hh = String(d.getUTCHours()).padStart(2, '0');
      const mm = String(d.getUTCMinutes()).padStart(2, '0');
      scoreDisplay = `${hh}:${mm} GMT`;
    }
  }

  const statusInfo = normalizeMatchStatus(item.status || item.statusText, item.utcDate);
  const leagueCode = item.league || item.competition?.code || fallbackLeague;
  const leagueName =
    item.leagueName ||
    item.competition?.name ||
    LEAGUE_LABELS[leagueCode] ||
    leagueCode;

  return {
    id: item.id || `api-m-${leagueCode}-${index}`,
    league: leagueCode,
    leagueName: normalizeGmtLabel(leagueName),
    home,
    away,
    scoreDisplay: normalizeGmtLabel(scoreDisplay || 'GMT'),
    statusText: item.statusText ? normalizeGmtLabel(item.statusText) : statusInfo.statusText,
    isLive: Boolean(item.isLive ?? statusInfo.isLive),
    utcDate: item.utcDate || ''
  };
}

async function fetchSportsJsonWithCache(cacheKey, url) {
  const cached = SPORTS_API_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.ts < SPORTS_API_TTL_MS) {
    return cached.data;
  }

  if (SPORTS_API_INFLIGHT.has(cacheKey)) {
    return SPORTS_API_INFLIGHT.get(cacheKey);
  }

  const requestPromise = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    try {
      const res = await fetch(url, {
        cache: 'no-store',
        signal: controller.signal
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `Sports API error: ${res.status}`);
      }
      SPORTS_API_CACHE.set(cacheKey, { ts: Date.now(), data });
      return data;
    } finally {
      clearTimeout(timer);
      SPORTS_API_INFLIGHT.delete(cacheKey);
    }
  })();

  SPORTS_API_INFLIGHT.set(cacheKey, requestPromise);
  return requestPromise;
}

async function fetchMatchesFromApi(league, dateCategory) {
  const targetLeague = API_LEAGUES.has(league) ? league : 'PL';
  const dateIso = getDateIsoByCategory(dateCategory);
  const url = `/api/sports?type=matches&league=${encodeURIComponent(targetLeague)}&date=${encodeURIComponent(dateIso)}`;

  const data = await fetchSportsJsonWithCache(`matches:${targetLeague}:${dateIso}`, url);
  const rawList = Array.isArray(data.matches)
    ? data.matches
    : Array.isArray(data.data)
      ? data.data
      : [];

  return rawList
    .map((m, idx) => normalizeMatchItem(m, targetLeague, idx))
    .filter(Boolean);
}

async function fetchStandingsFromApi(league) {
  const targetLeague = API_LEAGUES.has(league) ? league : 'PL';
  const url = `/api/sports?type=standings&league=${encodeURIComponent(targetLeague)}`;

  const data = await fetchSportsJsonWithCache(`standings:${targetLeague}`, url);

  let rows = [];
  if (Array.isArray(data.standingsTable)) {
    rows = data.standingsTable;
  } else {
    const totalTable =
      data?.standings?.find(s => s.type === 'TOTAL')?.table ||
      data?.standings?.[0]?.table ||
      [];

    rows = totalTable.map(row => ({
      pos: row.position,
      team: row.team?.shortName || row.team?.name || 'فريق',
      crest: row.team?.crest || '',
      played: row.playedGames,
      pts: row.points
    }));
  }

  return rows
    .filter(r => r && (r.team || r.position || r.pos))
    .map((r, idx) => ({
      pos: Number(r.pos ?? r.position ?? idx + 1),
      team: String(r.team || 'فريق'),
      crest: String(r.crest || ''),
      played: Number(r.played ?? r.playedGames ?? 0),
      pts: Number(r.pts ?? r.points ?? 0)
    }))
    .sort((a, b) => a.pos - b.pos);
}
