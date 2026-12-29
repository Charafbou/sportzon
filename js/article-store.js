(function (global) {
  'use strict';

  const TABLE = 'articles';
  const BREAKING_TABLE = 'breaking_news';
  const ARTICLE_COLUMNS = [
    'id', 'title', 'content', 'category', 'author', 'date', 'image',
    'isBreaking', 'isHero', 'isManual', 'published', 'summary', 'keywords',
    'sourceUrl', 'sport', 'league'
  ];

  function getConfig() {
    const config = global.SZ_SUPABASE;
    if (!config || !config.url || !config.publishableKey) {
      throw new Error('إعدادات Supabase غير مكتملة');
    }
    return config;
  }

  function articleRow(article) {
    const row = {};
    ARTICLE_COLUMNS.forEach(column => {
      if (article[column] !== undefined) row[column] = article[column];
    });
    if ((row.league === undefined || row.league === null || row.league === '') &&
      article.categorySlug !== undefined) {
      row.league = article.categorySlug;
    }
    if (!row.image) {
      const image = article.imageUrl !== undefined ? article.imageUrl : article.img;
      if (image) row.image = image;
    }
    return row;
  }

  function mapArticleRow(row) {
    const image = row.image || row.imageUrl || row.img || '';
    return {
      ...row,
      id: String(row.id),
      categorySlug: row.categorySlug || row.league || '',
      image,
      imageUrl: row.imageUrl || image,
      img: row.img || image,
      summary: row.summary || row.content || '',
      date: row.date || (row.created_at ? new Date(row.created_at).toLocaleDateString('ar') : ''),
      publishedAt: row.created_at || null,
      isManual: row.isManual !== false
    };
  }

  async function request(table, query, options) {
    const config = getConfig();
    const settings = options || {};
    const headers = {
      apikey: config.publishableKey,
      Authorization: `Bearer ${settings.accessToken || config.publishableKey}`
    };
    if (settings.body !== undefined) headers['Content-Type'] = 'application/json';
    if (settings.prefer) headers.Prefer = settings.prefer;

    let response;
    try {
      response = await fetch(`${config.url.replace(/\/+$/, '')}/rest/v1/${table}?${query}`, {
        method: settings.method || 'GET',
        headers,
        body: settings.body === undefined ? undefined : JSON.stringify(settings.body),
        cache: 'no-store'
      });
    } catch (error) {
      throw new Error(`تعذر الاتصال بخدمة المقالات: ${error.message || 'تحقق من اتصال الإنترنت'}`);
    }

    let payload = null;
    try {
      payload = await response.json();
    } catch (_) {
      if (response.ok) return null;
    }
    if (!response.ok) {
      const message = payload && (payload.message || payload.msg || payload.error_description);
      let explanation = message || `فشل طلب البيانات (HTTP ${response.status})`;
      if (response.status === 401) {
        explanation = `رفض Supabase جلسة الدخول أو مفتاح المشروع (401). سجّل الدخول مجدداً وتحقق من إعدادات Auth. ${explanation}`;
      } else if (response.status === 403) {
        explanation = `رفضت صلاحيات قاعدة البيانات العملية (403). تحقّق من سياسات RLS ومنح Admin. ${explanation}`;
      } else if (response.status === 404) {
        explanation = `لم يجد Supabase الجدول أو العمود المطلوب في Data API (404). تحقّق من schema public وتحديث schema cache وتطبيق ملف SQL الموافق. ${explanation}`;
      }
      const error = new Error(explanation);
      error.status = response.status;
      if (payload && payload.code) error.code = payload.code;
      throw error;
    }
    return payload;
  }

  function queryFor(filters) {
    return new URLSearchParams(filters).toString();
  }

  async function listPublished() {
    const rows = await request(TABLE, queryFor({
      select: '*',
      published: 'eq.true',
      order: 'created_at.desc'
    }));
    if (!Array.isArray(rows)) throw new Error('استجابة المقالات المنشورة غير صالحة');
    return rows.map(mapArticleRow);
  }

  async function listAdmin(accessToken) {
    const rows = await request(TABLE, queryFor({
      select: '*',
      order: 'created_at.desc'
    }), { accessToken });
    if (!Array.isArray(rows)) throw new Error('استجابة قائمة المقالات غير صالحة');
    return rows.map(mapArticleRow);
  }

  async function save(article, accessToken) {
    const id = String(article && article.id || '').trim();
    if (!id) throw new Error('معرّف المقال مطلوب للحفظ');
    const rows = await request(TABLE, queryFor({ on_conflict: 'id' }), {
      method: 'POST',
      accessToken,
      prefer: 'resolution=merge-duplicates,return=representation',
      body: articleRow({ ...article, id })
    });
    if (!Array.isArray(rows) || rows.length !== 1) {
      throw new Error('لم تؤكد قاعدة البيانات حفظ المقال');
    }
    return mapArticleRow(rows[0]);
  }

  async function insertIfMissing(article, accessToken) {
    const id = String(article && article.id || '').trim();
    if (!id) throw new Error('معرّف المقال مطلوب للاستيراد');
    const rows = await request(TABLE, queryFor({ on_conflict: 'id' }), {
      method: 'POST',
      accessToken,
      prefer: 'resolution=ignore-duplicates,return=representation',
      body: articleRow({ ...article, id })
    });
    const check = await request(TABLE, queryFor({ select: '*', id: `eq.${id}`, limit: '1' }), { accessToken });
    if (!Array.isArray(check) || check.length !== 1) {
      throw new Error(`تعذر التحقق من حفظ المقال القديم (${id})`);
    }
    return { inserted: Array.isArray(rows) && rows.length === 1, article: mapArticleRow(check[0]) };
  }

  async function update(id, changes, accessToken) {
    const rows = await request(TABLE, queryFor({ id: `eq.${String(id)}` }), {
      method: 'PATCH',
      accessToken,
      prefer: 'return=representation',
      body: articleRow(changes)
    });
    if (!Array.isArray(rows) || rows.length !== 1) {
      throw new Error('لم يتم العثور على المقال أو لم تسمح صلاحيات Admin بتعديله');
    }
    return mapArticleRow(rows[0]);
  }

  async function remove(id, accessToken) {
    const rows = await request(TABLE, queryFor({ id: `eq.${String(id)}` }), {
      method: 'DELETE',
      accessToken,
      prefer: 'return=representation'
    });
    if (!Array.isArray(rows) || rows.length !== 1) {
      throw new Error('لم يتم العثور على المقال أو لم تسمح صلاحيات Admin بحذفه');
    }
    return mapArticleRow(rows[0]);
  }

  function mapBreakingRow(row) {
    return { ...row, id: String(row.id) };
  }

  async function listBreakingActive() {
    const rows = await request(BREAKING_TABLE, queryFor({
      select: 'id,text,is_active,created_at,updated_at',
      is_active: 'eq.true',
      order: 'created_at.desc'
    }));
    if (!Array.isArray(rows)) throw new Error('استجابة الشريط العاجل غير صالحة');
    return rows.map(mapBreakingRow);
  }

  async function listBreakingAdmin(accessToken) {
    const rows = await request(BREAKING_TABLE, queryFor({
      select: '*',
      order: 'created_at.desc'
    }), { accessToken });
    if (!Array.isArray(rows)) throw new Error('استجابة إدارة الشريط العاجل غير صالحة');
    return rows.map(mapBreakingRow);
  }

  async function addBreakingText(text, accessToken) {
    const cleanText = String(text || '').trim();
    if (!cleanText) throw new Error('اكتب نصاً صالحاً للشريط العاجل');
    const rows = await request(BREAKING_TABLE, '', {
      method: 'POST',
      accessToken,
      prefer: 'return=representation',
      body: { text: cleanText, is_active: true }
    });
    if (!Array.isArray(rows) || rows.length !== 1) {
      throw new Error('لم تؤكد قاعدة البيانات حفظ نص الشريط العاجل');
    }
    return mapBreakingRow(rows[0]);
  }

  async function insertBreakingTextIfMissing(text, accessToken) {
    const cleanText = String(text || '').trim().replace(/\s+/g, ' ');
    if (!cleanText) return false;
    const normalized = value => String(value || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
    const existing = await listBreakingAdmin(accessToken);
    if (existing.some(item => normalized(item.text) === normalized(cleanText))) return false;
    try {
      await addBreakingText(cleanText, accessToken);
      return true;
    } catch (error) {
      if (error.code === '23505') return false;
      throw error;
    }
  }

  async function updateBreaking(id, changes, accessToken) {
    const rows = await request(BREAKING_TABLE, queryFor({ id: `eq.${String(id)}` }), {
      method: 'PATCH',
      accessToken,
      prefer: 'return=representation',
      body: { text: String(changes.text || '').trim(), is_active: Boolean(changes.is_active) }
    });
    if (!Array.isArray(rows) || rows.length !== 1) {
      throw new Error('لم يتم العثور على عنصر الشريط أو لم تسمح صلاحيات Admin بتعديله');
    }
    return mapBreakingRow(rows[0]);
  }

  async function removeBreaking(id, accessToken) {
    const rows = await request(BREAKING_TABLE, queryFor({ id: `eq.${String(id)}` }), {
      method: 'DELETE',
      accessToken,
      prefer: 'return=representation'
    });
    if (!Array.isArray(rows) || rows.length !== 1) {
      throw new Error('لم يتم العثور على عنصر الشريط أو لم تسمح صلاحيات Admin بحذفه');
    }
    return mapBreakingRow(rows[0]);
  }

  global.SZArticleStore = {
    listPublished,
    listAdmin,
    save,
    insertIfMissing,
    update,
    remove,
    mapArticleRow,
    listBreakingActive,
    listBreakingAdmin,
    addBreakingText,
    insertBreakingTextIfMissing,
    updateBreaking,
    removeBreaking
  };
})(window);
