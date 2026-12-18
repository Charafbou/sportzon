/**
 * SPORT ZONE - Clean Architecture Controller (v2.1)
 * Pure Vanilla JS - Zero Module Dependencies (CORS-safe fallback)
 */

const DEFAULT_FALLBACK_IMAGE = 'https://images.unsplash.com/photo-1508098682722-e99c43a406b2?auto=format&fit=crop&w=1200&q=80';
const STORAGE_KEY = 'sz_sports_data_v5';
const MANUAL_POSTS_KEY = 'sz_manual_posts';

const ALL_MATCHES = [
  { id: 'm1', league: 'PD', leagueName: 'الدوري الإسباني', home: 'راسينغ سانتاندر', away: 'إلتشي', scoreDisplay: '2 - 3', statusText: 'انتهت 🏁', dateCategory: 'yesterday' },
  { id: 'm2', league: 'saudi', leagueName: 'دوري روشن', home: 'الهلال', away: 'الخليج', scoreDisplay: '5 - 1', statusText: 'انتهت 🏁', dateCategory: 'yesterday' },
  { id: 'm6', league: 'botola', leagueName: 'البطولة المغربية', home: 'الوداد الرياضي', away: 'الرجاء الرياضي', scoreDisplay: '20:00 GMT+1', statusText: 'مباشر ⚡', dateCategory: 'today', isLive: true },
  { id: 'm7', league: 'PL', leagueName: 'الدوري الإنجليزي الممتاز', home: 'مانشستر سيتي', away: 'ليفربول', scoreDisplay: '17:30 GMT+1', statusText: 'اليوم GMT+1', dateCategory: 'today' },
  { id: 'm10', league: 'PL', leagueName: 'الدوري الإنجليزي الممتاز', home: 'أرسنال', away: 'تشيلسي', scoreDisplay: '18:00 GMT+1', statusText: 'الغد GMT+1', dateCategory: 'tomorrow' }
];

const DEFAULT_NEWS = [
  {
    id: "art-botola-101",
    league: "botola",
    title: "رسمياً | رفع منحة بطل البطولة الاحترافية إلى 10 ملايين درهم (مليار سنتيم)",
    summary: "قررت الجامعة الملكية المغربية لكرة القدم زيادة الجوائز المالية المخصصة لأندية البطولة الاحترافية لدعم التنافسية بمختلف الأندية الوطنية.",
    content: "أعلنت الجامعة الملكية المغربية لكرة القدم عن رفع القيمة المالية المخصصة لبطل البطولة الاحترافية إلى 10 ملايين درهم (ما يعادل مليار سنتيم مغربي)، وذلك بهدف تحفيز الأندية ودعم التنافسية في المشهد الكروي الوطني.\n\nوتأتي هذه الخطوة الاستثنائية ضمن الاستراتيجية الجديدة لتطوير كرة القدم الوطنية وتأهيل الأندية للمنافسات القارية والدولية، خاصة مع الطفرة الكبيرة التي تشهدها الرياضة المغربية على المستوى القاري والعالمي.\n\nواستحسنت الأندية الوطنية هذا القرار الذي سينعش خزائن الفرق ويساعدها على إبرام تعاقدات وازنة في فترة الانتقالات القادمة.",
    category: "البطولة برو 🇲🇦",
    readTime: "قراءة 4 دقائق",
    author: "فريق التحرير - SPORT ZONE",
    date: "اليوم 20:00 GMT+1",
    image: "https://images.unsplash.com/photo-1508098682722-e99c43a406b2?auto=format&fit=crop&w=1200&q=80",
    sourceUrl: "",
    isHero: true
  },
  {
    id: "art-pl-102",
    league: "PL",
    title: "غزو مغربي للدوري الإنجليزي الممتاز: تألق لافت للنجوم المغاربة بالأراضي الإنجليزية",
    summary: "تقرير خاص حول البصمة التاريخية التي يتركها اللاعبون المغاربة في أقوى دوريات العالم هذا الموسم.",
    content: "واصل النجوم المغاربة التألق والبروز في الملاعب الإنجليزية بتقديم عروض كروية استثنائية رفقة أنديتهم بالدوري الإنجليزي الممتاز (البريميرليج)، حيث حصد اللاعبون المغاربة أعلى التقييمات في الجولات الأخيرة.\n\nوتسلط وسائل الإعلام الإنجليزية الضوء على اللمسات التكتيكية والقدرات الفنية الهائلة التي أضافها المحترفون المغاربة لأنديتهم، مما عزز أسهمهم في سوق الانتقالات الصيفية.\n\nويرى الخبراء والمحللون أن هذا التألق يعكس تطور الكرة المغربية وجاهزية محترفيها للمنافسات الكبرى.",
    category: "الدوري الإنجليزي 🏴󠁧󠁢󠁥󠁮󠁧󠁿",
    readTime: "قراءة 5 دقائق",
    author: "د. طارق الأحمد",
    date: "اليوم 17:30 GMT+1",
    image: "https://images.unsplash.com/photo-1522778119026-d647f0596c20?auto=format&fit=crop&w=800&q=80",
    sourceUrl: "",
    isHero: false,
    isVideo: true
  },
  {
    id: "art-pd-103",
    league: "PD",
    title: "صراع الصدارة يشتعل بالليغا: برشلونة وريال مدريد في مواجهة مرتقبة حاسمة",
    summary: "تحليل شامل لآخر استعدادات الفريقين للكلاسيكو الحاسم بملعب سانتياغو برنابيو.",
    content: "تتوجه أنظار عشاق الكرة العالمية نحو ملعب سانتياغو برنابيو في العاصمة الإسبانية مدريد، لمتابعة مواجهة الكلاسيكو المرتقبة بين الغريمين التقليديين ريال مدريد وبرشلونة لحسم صدارة الدوري الإسباني.\n\nويتطلع كلا الفريقين لتحقيق الفوز وانتزاع النقاط الثلاث لتأكيد الأفضلية والمضي قدماً نحو منصة التتويج بلقب الليغا.",
    category: "الدوري الإسباني 🇪🇸",
    readTime: "قراءة 3 دقائق",
    author: "متابعات أوروبا",
    date: "أمس 21:00 GMT+1",
    image: "https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=800&q=80",
    sourceUrl: "",
    isHero: false
  }
];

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
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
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

/* Matches & League Filter Helpers (CORS-safe fallback) */
function getMatchesByLeague(league = 'all') {
  if (!league || league === 'all') return ALL_MATCHES;
  return ALL_MATCHES.filter(m => m.league === league);
}

function renderMatchesList(league = 'all') {
  const container = document.getElementById('matches-list') || document.querySelector('[data-matches-container]');
  if (!container) return;

  const matches = getMatchesByLeague(league);
  if (!matches.length) {
    container.innerHTML = '<div class="text-center py-8 text-sm opacity-75">لا توجد مباريات متاحة لهذا الدوري حالياً.</div>';
    return;
  }

  container.innerHTML = matches.map(m => `
    <div class="match-card rounded-xl p-4 border border-white/10 bg-white/5 flex items-center justify-between gap-3">
      <div class="text-xs opacity-75">${escapeHTML(m.leagueName)}</div>
      <div class="font-bold text-sm">${escapeHTML(m.home)} vs ${escapeHTML(m.away)}</div>
      <div class="text-xs font-black text-emerald-400">${escapeHTML(m.scoreDisplay)} · ${escapeHTML(m.statusText)}</div>
    </div>
  `).join('');
}

function initLeagueButtons() {
  const buttons = document.querySelectorAll('[data-league], .league-btn');
  if (!buttons.length) return;

  buttons.forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const league = btn.getAttribute('data-league') || btn.dataset.league || 'all';
      buttons.forEach(b => b.classList.remove('active', 'bg-emerald-500', 'text-gray-950'));
      btn.classList.add('active', 'bg-emerald-500', 'text-gray-950');
      renderMatchesList(league);
    });
  });
}

/* Social Share Helpers */
window.copyArticleLink = function(url) {
  const targetUrl = url || window.location.href;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(targetUrl).then(() => {
      showShareToast("تم نسخ رابط المقال بنجاح! 📋");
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
    showShareToast("تم نسخ رابط المقال بنجاح! 📋");
  } catch (_) {
    showShareToast("تعذر نسخ الرابط تلقائياً ⚠️");
  }
}

function showShareToast(msg) {
  let toast = document.getElementById('sz-share-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'sz-share-toast';
    toast.className = 'fixed bottom-6 left-6 z-[99999] px-5 py-3 rounded-2xl bg-emerald-500 text-gray-950 font-black text-xs shadow-2xl flex items-center gap-2 transition-all duration-300';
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

window.handleReadArticle = function(articleId, sourceUrl) {
  if (sourceUrl && typeof sourceUrl === 'string' && (sourceUrl.startsWith('http://') || sourceUrl.startsWith('https://') || sourceUrl.startsWith('./articles/'))) {
    window.open(sourceUrl, '_blank');
    return;
  }
  if (window.szAppController && typeof window.szAppController.openSingleArticleView === 'function') {
    window.szAppController.openSingleArticleView(articleId, true);
  }
};

window.closeSingleArticleView = function() {
  if (window.history && window.history.pushState) {
    window.history.pushState({}, document.title, window.location.pathname);
  } else {
    window.location.hash = '';
  }
  if (window.szAppController && window.szAppController.state) {
    window.szAppController.state.activeSingleArticleId = null;
    if (typeof window.szAppController.render === 'function') {
      window.szAppController.render();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
};

document.addEventListener('DOMContentLoaded', () => {
  initLeagueButtons();
  renderMatchesList('all');
});