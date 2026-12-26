(function () {
  const KEYS = ['sz_sports_data_v5', 'sz_manual_posts'];
  const isBreaking = (x) => x && (x.isBreaking === true || x.breaking === true || x.urgent === true);

  function getBreaking() {
    for (const k of KEYS) {
      try {
        const raw = JSON.parse(localStorage.getItem(k) || 'null');
        const list = Array.isArray(raw) ? raw : (raw?.articles || raw?.posts || []);
        const found = list.find(isBreaking);
        if (found && found.title) return found;
      } catch (_) {}
    }
    return null;
  }

  function apply() {
    const strip = document.querySelector('#breakingNewsStrip, .sz-breaking-strip');
    const link = document.querySelector('#breakingNewsHeadline');
    if (!strip || !link) return;
    const item = getBreaking();
    if (!item) {
      link.textContent = '';
      strip.hidden = true;
      strip.style.display = 'none';
      return;
    }
    link.textContent = String(item.title).trim();
    if (item.url || item.link) link.href = item.url || item.link;
    strip.hidden = false;
    strip.style.display = '';
  }

  new MutationObserver(apply).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', apply);
  window.addEventListener('storage', apply);
})();