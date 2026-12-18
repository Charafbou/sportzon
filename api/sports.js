/* =========================================================
   SPORT ZONE - Football Data API Proxy
   Vercel Serverless Function
   ========================================================= */

const ALLOWED_LEAGUES = ["PL", "PD", "SA", "BL1", "FL1", "CL"];

const LEAGUE_NAMES = {
  PL: "الدوري الإنجليزي الممتاز",
  PD: "الدوري الإسباني",
  SA: "الدوري الإيطالي",
  BL1: "الدوري الألماني",
  FL1: "الدوري الفرنسي",
  CL: "دوري أبطال أوروبا"
};

function formatUtcTime(utcDate) {
  if (!utcDate) return "--:-- GMT";
  const d = new Date(utcDate);
  if (Number.isNaN(d.getTime())) return "--:-- GMT";
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm} GMT`;
}

function mapStatus(status, utcDate) {
  if (status === "FINISHED") return "انتهت 🏁";
  if (status === "IN_PLAY" || status === "PAUSED") return "مباشر ⚡";
  if (status === "TIMED" || status === "SCHEDULED") return formatUtcTime(utcDate);
  return status || "GMT";
}

function normalizeMatches(matches = [], league) {
  return matches.map((m) => {
    const home = m.homeTeam?.shortName || m.homeTeam?.name || "فريق 1";
    const away = m.awayTeam?.shortName || m.awayTeam?.name || "فريق 2";
    const ftHome = m.score?.fullTime?.home;
    const ftAway = m.score?.fullTime?.away;
    const isFinishedOrLive =
      m.status === "FINISHED" || m.status === "IN_PLAY" || m.status === "PAUSED";

    const scoreDisplay =
      isFinishedOrLive && ftHome !== null && ftAway !== null
        ? `${ftHome} - ${ftAway}`
        : formatUtcTime(m.utcDate);

    return {
      id: String(m.id),
      league,
      leagueName: LEAGUE_NAMES[league] || league,
      home,
      away,
      scoreDisplay,
      statusText: mapStatus(m.status, m.utcDate),
      isLive: m.status === "IN_PLAY" || m.status === "PAUSED",
      utcDate: m.utcDate || ""
    };
  });
}

function normalizeStandings(data) {
  const totalTable =
    data?.standings?.find((s) => s.type === "TOTAL")?.table ||
    data?.standings?.[0]?.table ||
    [];

  return totalTable.map((row) => ({
    pos: row.position,
    team: row.team?.shortName || row.team?.name || "فريق",
    crest: row.team?.crest || "",
    played: row.playedGames,
    won: row.won,
    draw: row.draw,
    lost: row.lost,
    gf: row.goalsFor,
    ga: row.goalsAgainst,
    gd: row.goalDifference,
    pts: row.points
  }));
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  try {
    const type = typeof req.query?.type === "string" ? req.query.type : "";
    const league =
      typeof req.query?.league === "string"
        ? req.query.league.toUpperCase()
        : "PL";
    const date = typeof req.query?.date === "string" ? req.query.date : "";
    const dateFrom =
      typeof req.query?.dateFrom === "string" ? req.query.dateFrom : "";
    const dateTo = typeof req.query?.dateTo === "string" ? req.query.dateTo : "";

    if (league === "BOTOLA") {
      return res.status(200).json({
        league: "BOTOLA",
        timezone: "GMT",
        unsupportedByProvider: true,
        matches: [],
        standings: []
      });
    }

    if (!ALLOWED_LEAGUES.includes(league)) {
      return res.status(400).json({
        error: "Invalid league",
        allowedLeagues: [...ALLOWED_LEAGUES, "BOTOLA"]
      });
    }

    const token = process.env.FOOTBALL_DATA_TOKEN;
    if (!token) {
      return res.status(500).json({
        error: "Missing FOOTBALL_DATA_TOKEN environment variable"
      });
    }

    let endpoint = "";

    if (type === "matches") {
      if (date) {
        endpoint = `competitions/${league}/matches?dateFrom=${encodeURIComponent(date)}&dateTo=${encodeURIComponent(date)}`;
      } else if (dateFrom && dateTo) {
        endpoint = `competitions/${league}/matches?dateFrom=${encodeURIComponent(dateFrom)}&dateTo=${encodeURIComponent(dateTo)}`;
      } else {
        endpoint = `competitions/${league}/matches`;
      }
    } else if (type === "standings") {
      endpoint = `competitions/${league}/standings`;
    } else {
      return res.status(400).json({
        error: "Invalid type. Use matches or standings."
      });
    }

    const apiUrl = `https://api.football-data.org/v4/${endpoint}`;

    const response = await fetch(apiUrl, {
      method: "GET",
      headers: {
        "X-Auth-Token": token,
        Accept: "application/json"
      }
    });

    const text = await response.text();
    let data = null;

    try {
      data = text ? JSON.parse(text) : null;
    } catch (_) {
      return res.status(502).json({
        error: "Invalid JSON response from Football-Data API"
      });
    }

    if (!response.ok) {
      return res.status(response.status).json({
        error: "Football-Data API request failed",
        status: response.status,
        details: data
      });
    }

    res.setHeader(
      "Cache-Control",
      "s-maxage=120, stale-while-revalidate=300"
    );

    if (type === "matches") {
      return res.status(200).json({
        ...data,
        timezone: "GMT",
        matches: normalizeMatches(data?.matches || [], league)
      });
    }

    return res.status(200).json({
      ...data,
      timezone: "GMT",
      standingsTable: normalizeStandings(data)
    });
  } catch (error) {
    return res.status(500).json({
      error: "Failed to fetch football data",
      details: error.message
    });
  }
}
