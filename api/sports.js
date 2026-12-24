/* =========================================================
   SPORT ZONE - Football Data API Proxy
   Vercel Serverless Function (Fixed & Ready)
   ========================================================= */

export default async function handler(req, res) {
  // CORS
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
    const league = typeof req.query?.league === "string" ? req.query.league.toUpperCase() : "PL";
    const date = typeof req.query?.date === "string" ? req.query.date : "";
    const dateFrom = typeof req.query?.dateFrom === "string" ? req.query.dateFrom : "";
    const dateTo = typeof req.query?.dateTo === "string" ? req.query.dateTo : "";

    const allowedLeagues = ["PL", "PD", "SA", "BL1", "FL1", "CL", "EL", "ECL"];
    if (!allowedLeagues.includes(league)) {
      return res.status(400).json({ error: "Invalid league", allowedLeagues });
    }

    // المفتاح مدمج مباشرة لتفادي مشاكل إعدادات Vercel
    const token = process.env.FOOTBALL_DATA_TOKEN || "eba4f3dbffff48ff8dd42b3a8f11793b";

    let endpoint = "";

    if (type === "matches") {
      if (date) {
        endpoint = `competitions/${league}/matches?dateFrom=${date}&dateTo=${date}`;
      } else if (dateFrom && dateTo) {
        endpoint = `competitions/${league}/matches?dateFrom=${dateFrom}&dateTo=${dateTo}`;
      } else {
        endpoint = `competitions/${league}/matches`;
      }
    } else if (type === "standings") {
      endpoint = `competitions/${league}/standings`;
    } else {
      return res.status(400).json({ error: "Invalid type. Use matches or standings." });
    }

    const apiUrl = `https://api.football-data.org/v4/${endpoint}`;

    const response = await fetch(apiUrl, {
      method: "GET",
      headers: {
        "X-Auth-Token": token,
        "Accept": "application/json"
      }
    });

    const text = await response.text();
    let data = null;

    try {
      data = text ? JSON.parse(text) : null;
    } catch (parseError) {
      return res.status(502).json({ error: "Invalid JSON response from Football-Data API" });
    }

    if (!response.ok) {
      return res.status(response.status).json({
        error: "Football-Data API request failed",
        status: response.status,
        details: data
      });
    }

    const fallbackIcon = "https://cdn-icons-png.flaticon.com/512/53/53283.png";
    const teamNames = {
      "Manchester City FC": "Manchester City",
      "Manchester City": "Manchester City",
      "Liverpool FC": "Liverpool",
      "Liverpool": "Liverpool",
      "Arsenal FC": "Arsenal",
      "Arsenal": "Arsenal",
      "Chelsea FC": "Chelsea",
      "Chelsea": "Chelsea",
      "FC Barcelona": "Barcelona",
      "Barcelona": "Barcelona",
      "Real Madrid CF": "Real Madrid",
      "Real Madrid": "Real Madrid"
    };
    const teamLogos = {
      "Liverpool": "https://upload.wikimedia.org/wikipedia/en/0/0c/Liverpool_FC.svg",
      "Arsenal": "https://upload.wikimedia.org/wikipedia/en/5/53/Arsenal_FC.svg",
      "Manchester City": "https://upload.wikimedia.org/wikipedia/en/e/eb/Manchester_City_FC_badge.svg",
      "Chelsea": "https://upload.wikimedia.org/wikipedia/en/c/cc/Chelsea_FC.svg",
      "Barcelona": "https://upload.wikimedia.org/wikipedia/en/4/47/FC_Barcelona_%28crest%29.svg",
      "Real Madrid": "https://upload.wikimedia.org/wikipedia/en/5/56/Real_Madrid_CF.svg"
    };

    if (type === "matches" && data && Array.isArray(data.matches)) {
      data.matches = data.matches.map(match => {
        const normalizeTeam = team => {
          const originalName = team?.name || "فريق غير محدد";
          const name = teamNames[originalName] || originalName;
          return {
            ...team,
            name,
            crest: team?.crest || teamLogos[name] || fallbackIcon
          };
        };
        return {
          ...match,
          homeTeam: normalizeTeam(match.homeTeam),
          awayTeam: normalizeTeam(match.awayTeam)
        };
      }).sort((a, b) => {
        const aTime = a.utcDate ? new Date(a.utcDate).getTime() : Number.MAX_SAFE_INTEGER;
        const bTime = b.utcDate ? new Date(b.utcDate).getTime() : Number.MAX_SAFE_INTEGER;
        return aTime - bTime;
      });
    }

    if (type === "standings" && data && Array.isArray(data.standings)) {
      data.standings = data.standings.map(group => {
        if (!Array.isArray(group.table)) return group;
        const table = group.table
          .map(row => {
            const originalName = row.team?.name || "فريق غير محدد";
            const name = teamNames[originalName] || originalName;
            return {
              ...row,
              team: {
                ...row.team,
                name,
                crest: row.team?.crest || teamLogos[name] || fallbackIcon
              }
            };
          })
          .sort((a, b) =>
            (Number(b.points) - Number(a.points)) ||
            ((Number(b.goalsFor) - Number(b.goalsAgainst)) - (Number(a.goalsFor) - Number(a.goalsAgainst))) ||
            (Number(b.goalsFor) - Number(a.goalsFor))
          )
          .map((row, index) => ({ ...row, position: index + 1 }));
        return { ...group, table };
      });
      if (Array.isArray(data.table)) {
        const totalTable = data.standings.find(group => group.type === "TOTAL")?.table;
        data.table = totalTable
          ? totalTable
          : data.table
              .map(row => {
                const originalName = row.team?.name || "فريق غير محدد";
                const name = teamNames[originalName] || originalName;
                return {
                  ...row,
                  team: {
                    ...row.team,
                    name,
                    crest: row.team?.crest || teamLogos[name] || fallbackIcon
                  }
                };
              })
              .sort((a, b) =>
                (Number(b.points) - Number(a.points)) ||
                ((Number(b.goalsFor) - Number(b.goalsAgainst)) - (Number(a.goalsFor) - Number(a.goalsAgainst))) ||
                (Number(b.goalsFor) - Number(a.goalsFor))
              )
              .map((row, index) => ({ ...row, position: index + 1 }));
      }
    }

    // كاش لمدة دقيقة لتسريع استجابة الموقع
    res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=120");
    return res.status(200).json(data);

  } catch (error) {
    return res.status(500).json({ error: "Failed to fetch football data", details: error.message });
  }
}