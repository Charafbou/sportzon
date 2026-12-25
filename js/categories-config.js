(function (global) {
  'use strict';

  const competitions = [
    { id: 'botola', label: 'البطولة برو', icon: '🇲🇦', aliases: ['Botola Pro', 'الدوري المغربي'], newsOnly: true },
    { id: 'PD', label: 'الدوري الإسباني', icon: '🇪🇸', aliases: ['La Liga', 'laliga', 'الدوري الإسباني (الليغا)', 'الليغا'], apiCode: 'PD' },
    { id: 'PL', label: 'الدوري الإنجليزي', icon: '🏴', aliases: ['Premier League', 'الدوري الإنجليزي الممتاز'], apiCode: 'PL' },
    { id: 'seriea', label: 'الدوري الإيطالي', icon: '🇮🇹', aliases: ['SA', 'Serie A'], apiCode: 'SA' },
    { id: 'bundesliga', label: 'الدوري الألماني', icon: '🇩🇪', aliases: ['BL1', 'Bundesliga'], apiCode: 'BL1' },
    { id: 'ligue1', label: 'الدوري الفرنسي', icon: '🇫🇷', aliases: ['FL1', 'Ligue 1'], apiCode: 'FL1' },
    { id: 'CL', label: 'دوري أبطال أوروبا', icon: '🏆', aliases: ['champions', 'Champions League', 'UEFA Champions League'], apiCode: 'CL' },
    { id: 'europa-league', label: 'الدوري الأوروبي', icon: '🏆', aliases: ['EL', 'Europa League', 'UEFA Europa League'], apiCode: 'EL' },
    { id: 'conference-league', label: 'دوري المؤتمر الأوروبي', icon: '🏆', aliases: ['ECL', 'Conference League', 'UEFA Conference League'], apiCode: 'ECL' },
    { id: 'world-cup', label: 'كأس العالم', icon: '🌍', aliases: ['FIFA World Cup', 'World Cup'], newsOnly: true },
    { id: 'afcon', label: 'كأس إفريقيا', icon: '🌍', aliases: ['كأس الأمم الإفريقية', 'كأس الأمم الأفريقية', 'Africa Cup of Nations', 'AFCON'], newsOnly: true },
    { id: 'asian-cup', label: 'كأس آسيا', icon: '🌏', aliases: ['AFC Asian Cup', 'Asian Cup'], newsOnly: true },
    { id: 'euro', label: 'كأس أوروبا', icon: '🌍', aliases: ['UEFA Euro', 'European Championship'], newsOnly: true },
    { id: 'copa-america', label: 'كوبا أمريكا', icon: '🌎', aliases: ['Copa América', 'Copa America'], newsOnly: true },
    { id: 'international', label: 'دولي', icon: '🌍', aliases: ['international', 'international football'], newsOnly: true },
    { id: 'arab', label: 'الكرة العربية', icon: '🌙', aliases: ['Arab football', 'الكرة العربية'], newsOnly: true }
  ].map(competition => Object.freeze({
    ...competition,
    aliases: Object.freeze([competition.id, competition.label, ...competition.aliases])
  }));

  const otherSports = [
    { id: 'volleyball', label: 'كرة الطائرة', aliases: ['الكرة الطائرة', 'كرة طائرة', 'الطائرة', 'volleyball'] },
    { id: 'handball', label: 'كرة اليد', aliases: ['الكرة اليد', 'handball'] },
    { id: 'basketball', label: 'السلة', aliases: ['كرة السلة', 'الكرة السلة', 'basketball'] },
    { id: 'futsal', label: 'داخل القاعة', aliases: ['كرة القدم داخل القاعة', 'كرة الصالات', 'futsal', 'indoor football', 'indoor soccer'] },
    { id: 'boxing', label: 'الملاكمة', aliases: ['ملاكمة', 'boxing'] },
    { id: 'athletics', label: 'ألعاب القوى', aliases: ['العاب القوى', 'athletics', 'track and field'] }
  ].map(sport => Object.freeze({
    ...sport,
    aliases: Object.freeze([sport.id, sport.label, ...sport.aliases])
  }));

  function normalizeLabel(value) {
    return String(value || '')
      .toLowerCase()
      .normalize('NFKC')
      .replace(/[\u064B-\u065F\u0670]/g, '')
      .replace(/ـ/g, '')
      .replace(/[إأآٱ]/g, 'ا')
      .trim();
  }

  function findByAlias(value, entries) {
    const normalized = normalizeLabel(value);
    if (!normalized) return null;
    const exact = entries.find(entry => entry.aliases.some(alias => normalizeLabel(alias) === normalized));
    if (exact) return exact;
    return entries
      .flatMap(entry => entry.aliases.map(alias => ({ entry, alias: normalizeLabel(alias) })))
      .filter(candidate => candidate.alias.length > 2 && normalized.includes(candidate.alias))
      .sort((left, right) => right.alias.length - left.alias.length)[0]?.entry || null;
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
    })[character]);
  }

  const categories = {
    all: Object.freeze({ id: 'all', label: 'الرئيسية', icon: '🏠' }),
    competitions: Object.freeze(competitions),
    primarySections: Object.freeze([
      Object.freeze({ id: 'football', label: 'كرة القدم' }),
      Object.freeze({ id: 'morocco', label: 'المنتخب المغربي' }),
      Object.freeze({ id: 'otherSports', label: 'رياضات أخرى' })
    ]),
    otherSports: Object.freeze(otherSports),
    competitionFor(value) {
      return findByAlias(value, competitions);
    },
    normalizeCompetition(value) {
      return this.competitionFor(value)?.id || null;
    },
    apiLeagueForFilter(value) {
      const competition = this.competitionFor(value);
      return competition?.apiCode || (competition ? null : value);
    },
    matchesCompetition(item, filter) {
      const target = this.normalizeCompetition(filter);
      if (!target || target === 'all') return false;
      return ['league', 'categorySlug', 'category'].some(field => {
        const normalized = this.normalizeCompetition(item?.[field]);
        return normalized === target;
      });
    },
    otherSportFor(value) {
      return findByAlias(value, otherSports)?.id || null;
    },
    renderSectionControls(document) {
      const sports = document.querySelector('#otherSportsNav .sz-other-sports-nav-inner');
      if (sports) {
        sports.innerHTML = otherSports.map((sport, index) =>
          `<button type="button" data-other-sport="${escapeHTML(sport.id)}" aria-pressed="${index === 0}">${escapeHTML(sport.label)}</button>`
        ).join('');
      }
      document.querySelectorAll('.sz-primary-nav [data-primary-section]').forEach(link => {
        const section = this.primarySections.find(item => item.id === link.dataset.primarySection);
        if (section) link.textContent = section.label;
      });
    },
    renderCompetitionControls(document) {
      const all = this.all;
      const optionMarkup = `<option value="${all.id}">${all.label}</option>` + competitions
        .map(item => `<option value="${escapeHTML(item.id)}">${escapeHTML(item.label)}</option>`)
        .join('');
      const buttonClass = 'league-tab-btn px-3.5 py-1.5 rounded-xl font-black shrink-0 flex items-center gap-1 transition-all cursor-pointer bg-[#1b2a3a] text-gray-300 hover:bg-gray-800';
      const buttons = `<button type="button" data-league="${all.id}" class="league-tab-btn px-3.5 py-1.5 rounded-xl font-black shrink-0 flex items-center gap-1 transition-all cursor-pointer bg-sky-500 text-gray-950 shadow-md"><span>${all.icon} ${all.label}</span></button>` +
        competitions.map(item => `<button type="button" data-league="${escapeHTML(item.id)}" class="${buttonClass}"><span>${escapeHTML(item.icon)} ${escapeHTML(item.label)}</span></button>`).join('');

      const select = document.getElementById('categoryFilterSelect');
      if (select) select.innerHTML = optionMarkup;
      const navigation = document.getElementById('leagueNavContainer');
      if (navigation) {
        const selectMarkup = select
          ? `<label class="league-filter-label"><span class="sr-only">تصفية الأخبار والمباريات حسب القسم</span><select id="categoryFilterSelect" class="league-category-select" aria-label="تصفية الأخبار والمباريات حسب القسم">${optionMarkup}</select></label>`
          : '';
        navigation.innerHTML = `${selectMarkup}${buttons}`;
      }

      const tiles = document.getElementById('quickCategoryTiles');
      if (tiles) {
        const heading = tiles.querySelector('.sz-sidebar-title');
        tiles.innerHTML = `${heading ? heading.outerHTML : '<h3 class="sz-sidebar-title"><span aria-hidden="true">▦</span> أقسام الموقع</h3>'}` +
          `<button type="button" data-filter-league="${all.id}" class="quick-category-tile is-active"><span class="quick-category-icon">${all.icon}</span><span>${all.label}</span></button>` +
          competitions.map(item => `<button type="button" data-filter-league="${escapeHTML(item.id)}" class="quick-category-tile"><span class="quick-category-icon">${escapeHTML(item.icon)}</span><span>${escapeHTML(item.label)}</span></button>`).join('');
      }
    }
  };

  global.SZ_CATEGORIES = Object.freeze(categories);
})(typeof window !== 'undefined' ? window : globalThis);
