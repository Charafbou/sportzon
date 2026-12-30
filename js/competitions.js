(function () {
  'use strict';

  const categories = window.SZ_CATEGORIES;
  const codes = ['PL', 'PD', 'SA', 'BL1', 'FL1', 'CL'];
  const competitions = codes.map(code => categories.competitions.find(item => item.apiCode === code)).filter(Boolean);
  const requested = new URLSearchParams(location.search).get('league');
  const competition = competitions.find(item => item.id === requested || item.apiCode === requested);
  const node = id => document.getElementById(id);
  const escape = value => String(value == null ? '' : value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
  })[char]);
  const normalize = value => String(value || '').toLowerCase().normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670]/g, '').replace(/ـ/g, '').replace(/[إأآٱ]/g, 'ا').trim();
  const crest = team => {
    const available = team?.crest && team.crest !== 'https://cdn-icons-png.flaticon.com/512/53/53283.png';
    return `<span class="team-crest">${available ? `<img src="${escape(team.crest)}" alt="" onerror="this.style.display='none';this.nextElementSibling.hidden=false">` : ''}<span class="team-crest-fallback" aria-label="الشعار غير متاح"${available ? ' hidden' : ''}>—</span></span>`;
  };

  function isRelatedArticle(article, item) {
    const classified = ['league', 'categorySlug', 'category'].map(field => {
      const value = normalize(article[field]);
      return categories.competitions.find(entry => entry.aliases.some(alias => normalize(alias) === value));
    }).filter(Boolean);
    return classified.length > 0 && classified.every(entry => entry.id === item.id);
  }

  async function getJSON(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }

  function renderStandings(payload) {
    const groups = Array.isArray(payload.standings) ? payload.standings.filter(group => group.type === 'TOTAL' && Array.isArray(group.table) && group.table.length) : [];
    if (!groups.length && Array.isArray(payload.table) && payload.table.length) groups.push({ table: payload.table });
    if (!groups.length) return 'لا يتوفر ترتيب لهذه المنافسة أو المرحلة من المصدر الحالي.';
    return groups.map(group => `${group.group ? `<h3>${escape(group.group)}</h3>` : ''}
      <div class="table-wrap" tabindex="0" role="region" aria-label="جدول الترتيب">
      <table><thead><tr><th scope="col">#</th><th scope="col">الشعار</th><th scope="col">الفريق</th><th scope="col">لعب</th><th scope="col">فاز</th><th scope="col">تعادل</th><th scope="col">خسر</th><th scope="col">له</th><th scope="col">عليه</th><th scope="col">الفارق</th><th scope="col">النقاط</th></tr></thead>
      <tbody>${group.table.map(row => {
        const stat = (label, value) => `<td data-label="${label}" aria-label="${label} ${escape(value ?? '—')}">${escape(value ?? '—')}</td>`;
        return `<tr><td class="hub-rank">${escape(row.position ?? '—')}</td><td class="hub-crest">${crest(row.team)}</td><td class="hub-team-name">${escape(row.team?.name || 'فريق غير محدد')}</td>${stat('لعب', row.playedGames)}${stat('فاز', row.won)}${stat('تعادل', row.draw)}${stat('خسر', row.lost)}${stat('له', row.goalsFor)}${stat('عليه', row.goalsAgainst)}${stat('الفارق', row.goalDifference)}${stat('النقاط', row.points)}</tr>`;
      }).join('')}</tbody></table></div>`).join('');
  }

  function renderMatches(items, empty) {
    if (!items.length) return empty;
    return items.map(match => {
      const date = new Date(match.utcDate || NaN);
      const time = Number.isNaN(date.getTime()) ? 'موعد غير محدد' : new Intl.DateTimeFormat('ar', { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' }).format(date);
      const live = ['IN_PLAY', 'LIVE', 'PAUSED'].includes(match.status);
      const finished = match.status === 'FINISHED';
      const home = match.score?.fullTime?.home ?? match.score?.regularTime?.home ?? match.score?.halfTime?.home;
      const away = match.score?.fullTime?.away ?? match.score?.regularTime?.away ?? match.score?.halfTime?.away;
      const kickoff = Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
      const score = (live || finished) && home != null && away != null ? `${escape(home)} - ${escape(away)}` : ['SCHEDULED', 'TIMED'].includes(match.status) ? kickoff : '—';
      const status = { FINISHED: 'انتهت', IN_PLAY: 'مباشر', LIVE: 'مباشر', PAUSED: 'استراحة', POSTPONED: 'مؤجلة', SCHEDULED: 'قادمة', TIMED: 'قادمة' }[match.status] || 'الحالة غير متاحة';
      return `<div class="hub-match"><div class="hub-match-meta"><span>${status}</span><time>${match.status === 'POSTPONED' ? 'الموعد السابق: ' : ''}${escape(time)}</time></div><div class="hub-match-teams"><span class="hub-match-team">${crest(match.homeTeam)}<span>${escape(match.homeTeam?.name || 'فريق غير محدد')}</span></span><strong class="hub-score">${score}</strong><span class="hub-match-team">${crest(match.awayTeam)}<span>${escape(match.awayTeam?.name || 'فريق غير محدد')}</span></span></div></div>`;
    }).join('');
  }

  async function loadSports(item) {
    const base = `/api/sports?league=${encodeURIComponent(item.apiCode)}`;
    const [standings, matches] = await Promise.allSettled([
      getJSON(`${base}&type=standings`),
      getJSON(`${base}&type=matches`)
    ]);
    node('hub-standings').innerHTML = standings.status === 'fulfilled'
      ? renderStandings(standings.value)
      : 'تعذر تحميل الترتيب من مصدر البيانات؛ يرجى المحاولة لاحقاً.';
    if (matches.status !== 'fulfilled' || !Array.isArray(matches.value.matches)) {
      node('hub-results').textContent = 'تعذر تحميل النتائج من مصدر البيانات؛ يرجى المحاولة لاحقاً.';
      node('hub-fixtures').textContent = 'تعذر تحميل المواعيد من مصدر البيانات؛ يرجى المحاولة لاحقاً.';
      return;
    }
    const sorted = matches.value.matches.filter(match => !Number.isNaN(Date.parse(match.utcDate)))
      .sort((a, b) => Date.parse(a.utcDate) - Date.parse(b.utcDate));
    const results = sorted.filter(match => match.status === 'FINISHED').slice(-6).reverse();
    const live = sorted.filter(match => ['IN_PLAY', 'LIVE', 'PAUSED'].includes(match.status));
    const fixtures = sorted.filter(match => ['SCHEDULED', 'TIMED', 'POSTPONED'].includes(match.status) && Date.parse(match.utcDate) >= Date.now()).slice(0, 6);
    node('hub-results').innerHTML = renderMatches(results, 'لا توجد نتائج سابقة متاحة في الموسم الحالي.');
    node('hub-live-section').hidden = !live.length;
    node('hub-live').innerHTML = renderMatches(live, '');
    node('hub-fixtures').innerHTML = renderMatches(fixtures, 'لا توجد مباريات قادمة متاحة في الموسم الحالي.');
  }

  async function loadArticles(item) {
    const [published, canonical] = await Promise.allSettled([
      Promise.resolve().then(() => window.SZArticleStore.listPublished()),
      getJSON('/data/sportsData.json')
    ]);
    const source = published.status === 'fulfilled' && Array.isArray(published.value) ? published.value : [];
    const payload = canonical.status === 'fulfilled' ? canonical.value : null;
    const local = Array.isArray(payload) ? payload : Array.isArray(payload?.news) ? payload.news : [];
    const seen = new Set();
    const relevant = [...source, ...local].filter(article => {
      if (!article || !article.id || !article.title || seen.has(String(article.id))) return false;
      seen.add(String(article.id));
      return isRelatedArticle(article, item);
    }).slice(0, 6);
    const notice = published.status === 'rejected' || canonical.status === 'rejected'
      ? '<p>تعذر تحميل بعض مصادر الأخبار.</p>' : '';
    node('hub-articles').innerHTML = notice + (relevant.length ? relevant.map(article => {
      const image = article.image || article.imageUrl || '';
      return `<article class="hub-article">${image ? `<img src="${escape(image)}" alt="" onerror="this.hidden=true">` : ''}
        <a href="./news.html?article=${encodeURIComponent(article.id)}">${escape(article.title)}</a></article>`;
    }).join('') : '<p>لا توجد أخبار مصنفة لهذه المنافسة حالياً.</p>');
  }

  if (!requested) {
    node('competition-list').innerHTML = competitions.map(item =>
      `<a class="competition-card" href="./competitions.html?league=${encodeURIComponent(item.id)}">${escape(item.icon)} ${escape(item.label)} ←</a>`
    ).join('');
  } else if (!competition) {
    node('hub-intro').textContent = 'هذه المنافسة غير متاحة من مصدر البيانات الحالي.';
  } else {
    node('hub-title').textContent = `${competition.icon} ${competition.label}`;
    node('hub-intro').hidden = true;
    node('competition-content').hidden = false;
    document.title = `${competition.label} | SPORT ZONE`;
    loadSports(competition);
    loadArticles(competition);
  }
})();
