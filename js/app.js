/* SPORT ZONE homepage controller. Uses the same-origin /api/sports proxy. */
(function () {
  'use strict';

  const SZ_CATEGORIES = window.SZ_CATEGORIES;
  if (!SZ_CATEGORIES) {
    throw new Error('js/categories-config.js must load before js/app.js');
  }

  const CACHE_TTL_MS = 10 * 60 * 1000;
  const pendingRequests = new Map();

  const API_LEAGUES = [
    ...new Set(
      SZ_CATEGORIES.competitions
        .map((item) => item.apiCode)
        .filter(Boolean)
    )
  ];

  const API_LEAGUE_FOR_FILTER = Object.fromEntries(
    SZ_CATEGORIES.competitions
      .filter((item) => item.apiCode && item.apiCode !== item.id)
      .map((item) => [item.id, item.apiCode])
  );

  const ENABLE_LIVE_API = !['localhost', '127.0.0.1'].includes(location.hostname);
  const FALLBACK_IMAGE = './assets/sport-zone-default.svg';
  const FALLBACK_CREST = './assets/sport-zone-default.svg';
  const FALLBACK_BREAKING_HEADLINE = 'تغطية متواصلة لأبرز أخبار ونتائج الرياضة';

  const SPORTS_DATA_STORAGE_KEY = 'sz_sports_data_v5';
  const MANUAL_POSTS_STORAGE_KEY = 'sz_manual_posts';

  const LEAGUE_NAMES = {
    all: SZ_CATEGORIES.all.label,
    ...Object.fromEntries(
      SZ_CATEGORIES.competitions.map((item) => [
        item.id,
        `${item.label}${item.icon ? ` ${item.icon}` : ''}`
      ])
    )
  };

  function isBreakingArticle(item) {
    if (!item || typeof item !== 'object') return false;
    return item.isBreaking === true || item.breaking === true || item.urgent === true;
  }

  function extractArticlesFromValue(parsed) {
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray(parsed.articles)) return parsed.articles;
    if (parsed && Array.isArray(parsed.posts)) return parsed.posts;
    return [];
  }

  function readLocalArticles() {
    const combined = [];
    for (const key of [SPORTS_DATA_STORAGE_KEY, MANUAL_POSTS_STORAGE_KEY]) {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        combined.push(...extractArticlesFromValue(JSON.parse(raw)));
      } catch (_) {}
    }
    return combined;
  }

  function renderBreakingTicker(fallbackArticles = []) {
    const strip = document.querySelector('#breakingNewsStrip, .sz-breaking-strip');
    const headlineEl = document.querySelector('#breakingNewsHeadline');
    if (!headlineEl) return;

    const allCandidates = [
      ...readLocalArticles(),
      ...(Array.isArray(fallbackArticles) ? fallbackArticles : [])
    ];
    const breakingItem = allCandidates.find(isBreakingArticle) || null;

    if (breakingItem && breakingItem.title) {
      headlineEl.textContent = String(breakingItem.title).trim();
      const targetUrl = breakingItem.url || breakingItem.link;
      if (targetUrl) headlineEl.setAttribute('href', targetUrl);
      if (strip) {
        strip.hidden = false;
        strip.style.display = '';
      }
      return;
    }

    headlineEl.textContent = '';
    if (strip) {
      strip.hidden = true;
      strip.style.display = 'none';
    }
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(url, fallback = '#') {
    if (!url || typeof url !== 'string') return fallback;
    const trimmed = url.trim();
    if (trimmed.startsWith('./') || trimmed.startsWith('/') || trimmed.startsWith('#')) {
      return trimmed;
    }
    try {
      const parsed = new URL(trimmed, location.origin);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.href;
      }
    } catch (_) {}
    return fallback;
  }

  function normalizeImageUrl(article) {
    const raw = article?.image || article?.img || article?.cover || article?.thumbnail || '';
    return safeUrl(raw, FALLBACK_IMAGE);
  }

  function normalizeArticleUrl(article) {
    const raw =
      article?.url ||
      article?.link ||
      (article?.id != null && article.id !== ''
        ? `./article.html?id=${encodeURIComponent(article.id)}`
        : '#');
    return safeUrl(raw, '#');
  }

  function getArticleKey(article) {
    if (article?.id != null && article.id !== '') return `id:${String(article.id)}`;
    return `title:${String(article?.title || '').trim().toLowerCase()}`;
  }

  function getArticleTimestamp(article) {
    const raw = article?.updatedAt || article?.publishedAt || article?.date || article?.createdAt || 0;
    const ts = typeof raw === 'number' ? raw : Date.parse(raw);
    return Number.isFinite(ts) ? ts : 0;
  }

  function mergeArticles(localList, remoteList) {
    const map = new Map();
    for (const item of remoteList) {
      if (!item || typeof item !== 'object' || !item.title) continue;
      map.set(getArticleKey(item), item);
    }
    for (const item of localList) {
      if (!item || typeof item !== 'object' || !item.title) continue;
      const key = getArticleKey(item);
      const prev = map.get(key) || {};
      map.set(key, { ...prev, ...item });
    }
    return [...map.values()].sort((a, b) => getArticleTimestamp(b) - getArticleTimestamp(a));
  }

  async function fetchJsonWithCache(url, cacheKey) {
    if (pendingRequests.has(url)) return pendingRequests.get(url);

    if (cacheKey) {
      try {
        const cachedRaw = sessionStorage.getItem(cacheKey);
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw);
          if (cached && Date.now() - cached.savedAt < CACHE_TTL_MS) {
            return cached.data;
          }
        }
      } catch (_) {}
    }

    const request = fetch(url, { cache: 'no-cache' })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
        return res.json();
      })
      .then((data) => {
        if (cacheKey) {
          try {
            sessionStorage.setItem(cacheKey, JSON.stringify({ savedAt: Date.now(), data }));
          } catch (_) {}
        }
        return data;
      })
      .finally(() => {
        pendingRequests.delete(url);
      });

    pendingRequests.set(url, request);
    return request;
  }

  async function loadSportsData() {
    try {
      const data = await fetchJsonWithCache('./data/sportsData.json', null);
      return extractArticlesFromValue(data);
    } catch (err) {
      console.warn('[SPORT ZONE] تعذر تحميل data/sportsData.json:', err);
      return [];
    }
  }

  async function loadReadOnlyJson(path, cacheKey) {
    try {
      return await fetchJsonWithCache(path, cacheKey);
    } catch (err) {
      console.warn(`[SPORT ZONE] تعذر تحميل ${path}:`, err);
      return null;
    }
  }

  async function fetchLiveProxy(endpoint) {
    if (!ENABLE_LIVE_API) return null;
    const mapped = API_LEAGUE_FOR_FILTER[endpoint] || endpoint;
    const url = `/api/sports?league=${encodeURIComponent(mapped)}`;
    return loadReadOnlyJson(url, `sz_api_${mapped}`);
  }

  function createArticleCard(article, isLead) {
    const title = escapeHtml(article.title || 'خبر رياضي');
    const summary = escapeHtml(article.summary || article.excerpt || article.description || '');
    const categoryKey = String(article.league || article.category || 'all');
    const categoryLabel = escapeHtml(LEAGUE_NAMES[categoryKey] || article.category || 'رياضة');
    const dateText = escapeHtml(article.dateLabel || article.date || '');
    const imgSrc = escapeHtml(normalizeImageUrl(article));
    const linkHref = escapeHtml(normalizeArticleUrl(article));
    const breakingBadge = isBreakingArticle(article)
      ? '<span class="sz-card-badge sz-badge-breaking">عاجل</span>'
      : '';

    if (isLead) {
      return `
        <article class="sz-lead-card" data-category="${escapeHtml(categoryKey)}">
          <a href="${linkHref}" class="sz-lead-media">
            <img
              src="${imgSrc}"
              alt="${title}"
              width="1200"
              height="675"
              fetchpriority="high"
              decoding="sync"
              onerror="this.onerror=null;this.src='${FALLBACK_IMAGE}';"
            />
          </a>
          <div class="sz-lead-body">
            <div class="sz-meta-row">
              ${breakingBadge}
              <span class="sz-card-badge">${categoryLabel}</span>
              ${dateText ? `<time class="sz-card-date">${dateText}</time>` : ''}
            </div>
            <h2 class="sz-lead-title"><a href="${linkHref}">${title}</a></h2>
            ${summary ? `<p class="sz-lead-summary">${summary}</p>` : ''}
          </div>
        </article>
      `;
    }

    return `
      <article class="sz-news-card" data-category="${escapeHtml(categoryKey)}">
        <a href="${linkHref}" class="sz-card-media">
          <img
            src="${imgSrc}"
            alt="${title}"
            width="600"
            height="338"
            loading="lazy"
            decoding="async"
            onerror="this.onerror=null;this.src='${FALLBACK_IMAGE}';"
          />
        </a>
        <div class="sz-card-body">
          <div class="sz-meta-row">
            ${breakingBadge}
            <span class="sz-card-badge">${categoryLabel}</span>
            ${dateText ? `<time class="sz-card-date">${dateText}</time>` : ''}
          </div>
          <h3 class="sz-card-title"><a href="${linkHref}">${title}</a></h3>
          ${summary ? `<p class="sz-card-summary">${summary}</p>` : ''}
        </div>
      </article>
    `;
  }

  function renderArticles(articles, filter = 'all') {
    const leadContainer = document.querySelector('#leadArticle, .sz-lead-container');
    const gridContainer = document.querySelector('#newsGrid, #articlesGrid, .sz-news-grid');

    const filtered =
      filter === 'all'
        ? articles
        : articles.filter((item) => String(item.league || item.category || 'all') === filter);

    if (!filtered.length) {
      if (leadContainer) leadContainer.innerHTML = '';
      if (gridContainer) {
        gridContainer.innerHTML = '<p class="sz-empty-state">لا توجد مقالات متاحة حالياً في هذا التصنيف.</p>';
      }
      return;
    }

    const [leadArticle, ...restArticles] = filtered;

    if (leadContainer) {
      leadContainer.innerHTML = createArticleCard(leadArticle, true);
      if (gridContainer) {
        gridContainer.innerHTML = restArticles.map((item) => createArticleCard(item, false)).join('');
      }
      return;
    }

    if (gridContainer) {
      gridContainer.innerHTML = filtered
        .map((item, idx) => createArticleCard(item, idx === 0))
        .join('');
    }
  }

  function bindCategoryFilters(getArticles, setActiveFilter) {
    const buttons = document.querySelectorAll('[data-league-filter], [data-filter]');
    if (!buttons.length) return;

    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const filter =
          btn.getAttribute('data-league-filter') || btn.getAttribute('data-filter') || 'all';
        setActiveFilter(filter);
        buttons.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        renderArticles(getArticles(), filter);
      });
    });
  }

  async function init() {
    let activeFilter = 'all';
    const remoteArticles = await loadSportsData();
    let allArticles = mergeArticles(readLocalArticles(), remoteArticles);

    renderBreakingTicker(allArticles);
    renderArticles(allArticles, activeFilter);
    bindCategoryFilters(
      () => allArticles,
      (nextFilter) => {
        activeFilter = nextFilter;
      }
    );

    window.SPORT_ZONE_APP = {
      FALLBACK_IMAGE,
      FALLBACK_CREST,
      FALLBACK_BREAKING_HEADLINE,
      API_LEAGUES,
      getBreakingArticles: () => allArticles.filter(isBreakingArticle),
      refreshBreaking: () => renderBreakingTicker(allArticles),
      loadMatches: () => loadReadOnlyJson('./data/matchesData.json', 'sz_matches_ro'),
      loadMercato: () => loadReadOnlyJson('./data/mercato.json', 'sz_mercato_ro'),
      fetchLiveProxy
    };

    window.addEventListener('storage', (event) => {
      if (event.key === SPORTS_DATA_STORAGE_KEY || event.key === MANUAL_POSTS_STORAGE_KEY) {
        allArticles = mergeArticles(readLocalArticles(), remoteArticles);
        renderBreakingTicker(allArticles);
        renderArticles(allArticles, activeFilter);
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();