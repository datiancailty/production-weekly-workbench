(() => {
  'use strict';

  const VERBS = ['完成', '开展', '处理完成', '配合', '参加', '自定义'];
  const DEFAULT_STATION = 'WKC3';
  const DEFAULT_FILE_PREFIX = '08065';
  const DEFAULT_ORG_SUBJECT = '中乌管道合资公司（ATG）WKC3站';

  const STORAGE_KEY_PROMPT = 'pww:slot3:prompt';
  const STORAGE_KEY_PAT = 'pww:github:pat';
  const GITHUB_API_URL =
    'https://api.github.com/repos/datiancailty/production-weekly-workbench/contents/slots/wkc3-chronicle/prompts.js';
  const GITHUB_COMMIT_MESSAGE = 'chore(wkc3-chronicle): sync prompt template';

  function getDefaultPrompt() {
    if (globalThis.ChroniclePrompts && typeof globalThis.ChroniclePrompts.chronicle === 'string') {
      return globalThis.ChroniclePrompts.chronicle;
    }
    if (typeof require === 'function') {
      return require('./prompts.js').chronicle;
    }
    throw new Error('默认 Prompt 模板（prompts.js）未加载');
  }

  function safeStorage(storage) {
    if (storage) return storage;
    try {
      return globalThis.localStorage || null;
    } catch {
      return null;
    }
  }

  function loadLocalPrompt(storage) {
    const store = safeStorage(storage);
    const saved = store ? store.getItem(STORAGE_KEY_PROMPT) : null;
    if (typeof saved === 'string' && saved.trim()) {
      return { text: saved, isCustom: true };
    }
    return { text: getDefaultPrompt(), isCustom: false };
  }

  function saveLocalPrompt(text, storage) {
    const store = safeStorage(storage);
    const cleaned = String(text ?? '');
    if (!cleaned.trim()) throw new Error('Prompt 模板不能为空');
    if (store) store.setItem(STORAGE_KEY_PROMPT, cleaned);
    return cleaned;
  }

  function resetLocalPrompt(storage) {
    const store = safeStorage(storage);
    if (store) store.removeItem(STORAGE_KEY_PROMPT);
    return getDefaultPrompt();
  }

  function loadGithubPat(storage) {
    const store = safeStorage(storage);
    return (store && store.getItem(STORAGE_KEY_PAT)) || '';
  }

  function saveGithubPat(token, storage) {
    const cleaned = String(token ?? '').trim();
    if (!cleaned) throw new Error('Token 不能为空');
    const store = safeStorage(storage);
    if (store) store.setItem(STORAGE_KEY_PAT, cleaned);
  }

  function clearGithubPat(storage) {
    const store = safeStorage(storage);
    if (store) store.removeItem(STORAGE_KEY_PAT);
  }

  function serializePromptsModule(promptText) {
    const data = JSON.stringify({ chronicle: String(promptText ?? '') }, null, 2);
    return (
      `(() => {\n` +
      `  'use strict';\n\n` +
      `  const PROMPTS = Object.freeze(${data});\n\n` +
      `  globalThis.ChroniclePrompts = PROMPTS;\n` +
      `  if (typeof module !== 'undefined' && module.exports) module.exports = PROMPTS;\n` +
      `})();\n`
    );
  }

  function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(String(str ?? ''));
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }

  function formatGithubHttpError(status) {
    if (status === 401) return 'Token 无效或已过期（401），请检查 GitHub PAT';
    if (status === 403) return 'Token 权限不足或触发限流（403），请确认具备仓库 Contents 写权限';
    if (status === 404) return '目标仓库或文件未找到（404），请检查路径与 Token 访问权限';
    if (status === 409) return '远端文件存在版本冲突（409），请重试同步以获取最新内容';
    return `同步失败（HTTP ${status}）`;
  }

  async function syncPromptToGithub(promptText, options = {}) {
    const cleaned = String(promptText ?? '');
    if (!cleaned.trim()) throw new Error('Prompt 模板不能为空');

    const storage = safeStorage(options.storage);
    const token = String(options.token !== undefined ? options.token : loadGithubPat(storage)).trim();
    if (!token) throw new Error('请先在下方「GitHub 同步设置」中保存 Personal Access Token');

    const fetchFn = options.fetchFn || globalThis.fetch;
    if (typeof fetchFn !== 'function') throw new Error('当前环境不支持网络请求');

    const headers = {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
    };

    let getRes;
    try {
      getRes = await fetchFn(`${GITHUB_API_URL}?ref=main`, {
        method: 'GET',
        headers,
        redirect: 'manual',
      });
    } catch (err) {
      if (err && /redirect/i.test(String(err.message || err.name))) {
        throw new Error('请求被重定向并已拦截，同步已中止');
      }
      throw new Error('网络连接失败或已离线，无法访问 GitHub API');
    }

    if (getRes.type === 'opaqueredirect' || (getRes.status >= 300 && getRes.status < 400)) {
      throw new Error('请求被重定向并已拦截，同步已中止');
    }

    if (!getRes.ok) {
      throw new Error(formatGithubHttpError(getRes.status));
    }

    const meta = await getRes.json();
    const sha = meta && meta.sha;
    if (!sha) throw new Error('未能从 GitHub 获取目标文件 SHA');

    const moduleSource = serializePromptsModule(cleaned);
    const content = utf8ToBase64(moduleSource);

    let putRes;
    try {
      putRes = await fetchFn(GITHUB_API_URL, {
        method: 'PUT',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: GITHUB_COMMIT_MESSAGE,
          content,
          sha,
          branch: 'main',
        }),
        redirect: 'manual',
      });
    } catch (err) {
      if (err && /redirect/i.test(String(err.message || err.name))) {
        throw new Error('请求被重定向并已拦截，同步已中止');
      }
      throw new Error('网络连接失败或已离线，无法提交到 GitHub API');
    }

    if (putRes.type === 'opaqueredirect' || (putRes.status >= 300 && putRes.status < 400)) {
      throw new Error('请求被重定向并已拦截，同步已中止');
    }

    if (!putRes.ok) {
      throw new Error(formatGithubHttpError(putRes.status));
    }

    saveLocalPrompt(cleaned, storage);
    return {
      ok: true,
      message: '已同步至 GitHub main，约 1 分钟后全网生效',
    };
  }

  function getBukharaNow(now = new Date()) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Tashkent',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const get = (t) => parts.find((p) => p.type === t)?.value || '';
    return {
      year: get('year'),
      month: String(Number(get('month'))),
      display: `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`,
    };
  }

  function stripPrefixes(str) {
    let s = String(str ?? '');
    let prev;
    do {
      prev = s;
      s = s.replace(/^\s*(?:#{1,6}\s+|>\s*|[•·\-*+]\s+)/, '');
      s = s.replace(/^\s*[•·]+\s*/, '');
    } while (s !== prev);
    return s;
  }

  function stripMarkdown(str) {
    let s = String(str ?? '');
    s = s.replace(/\*\*((?:(?!\*\*)[^\n])+?)\*\*/g, '$1');
    s = s.replace(/`([^`\n]+)`/g, '$1');
    s = s.replace(/(?<![0-9*])\*([^\s*\n](?:[^*\n]*?[^\s*\n])?)\*(?![0-9*])/g, (m, inner) =>
      /^\d+(?:\s*\*\s*\d+)*$/.test(inner) ? m : inner
    );
    return s;
  }

  function sanitizeText(str) {
    return stripMarkdown(stripPrefixes(stripMarkdown(str))).trim();
  }

  function ensurePeriod(s) {
    const trimmed = sanitizeText(s);
    if (!trimmed) return '';
    return /[。！？]$/.test(trimmed) ? trimmed : `${trimmed}。`;
  }

  function formatEntryLine(item, idx, state) {
    const sm = String(item.startMonth || '').trim() || String(state.month || '').trim() || '1';
    const sd = String(item.startDay || '').trim() || 'X';
    let dateStr = `${sm}月${sd}日`;
    if (item.mode === 'range' && String(item.endDay || '').trim()) {
      const em = String(item.endMonth || '').trim() || sm;
      const ed = String(item.endDay).trim();
      dateStr = em === sm ? `${sm}月${sd}日-${ed}日` : `${sm}月${sd}日-${em}月${ed}日`;
    }
    const station = String(state.station || '').trim() || DEFAULT_STATION;
    const subject = String(state.orgSubject || '').trim() || `中乌管道合资公司（ATG）${station}站`;
    const verbPrefix = item.verb === '自定义' ? '' : String(item.verb || '');
    let body = sanitizeText(item.content || '');
    if (verbPrefix && body.startsWith(verbPrefix)) body = body.slice(verbPrefix.length);
    const sentence = ensurePeriod(`${verbPrefix}${body || 'XXX工作'}`);
    return `${idx + 1}、${dateStr}，${subject}${sentence}`;
  }

  function buildDocumentModel(state, fallbackYear = '2026') {
    const st = String(state.station || '').trim() || DEFAULT_STATION;
    const y = String(state.year || '').trim() || fallbackYear;
    const m = String(Number(state.month) || 1);
    const mm = m.padStart(2, '0');
    const prefix = String(state.filePrefix || '').trim();
    const title = `${st} 站 ${m} 月大事记`;
    const filename = `${prefix ? `${prefix} ` : ''}${st}站大事记${y}${mm}.docx`;
    const lines = (state.entries || []).map((item, idx) => formatEntryLine(item, idx, state));
    return { title, filename, y, m, mm, lines };
  }

  function buildPlainText(doc) {
    if (!doc.lines.length) return doc.title;
    return `${doc.title}\n\n${doc.lines.join('\n\n')}`;
  }

  function parseAiChronicleText(rawText, state = {}) {
    const lines = String(rawText || '')
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const parsed = [];
    const defaultMonth = String(state.month || '').trim();
    const station = String(state.station || '').trim() || DEFAULT_STATION;
    const orgSubject = String(state.orgSubject || '').trim() || DEFAULT_ORG_SUBJECT;
    const subjectEsc = orgSubject.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const stationEsc = station.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const subjectRe = new RegExp(
      `^(?:${subjectEsc}|中乌管道合资公司[（(]ATG[）)]\\s*${stationEsc}\\s*站)`
    );

    for (const rawLine of lines) {
      let line = stripPrefixes(stripMarkdown(rawLine));
      line = line.replace(/^\s*(?:\d+[、.．\)\）]|（\d+）|\(\d+\))\s*/, '');
      line = sanitizeText(line);
      if (!line || /^[A-Za-z0-9_-]+\s*站\s*(?:\d{4}\s*年\s*)?\d{1,2}\s*月\s*大事记$/.test(line)) {
        continue;
      }

      let mode = 'single';
      let startMonth = '';
      let startDay = '';
      let endMonth = '';
      let endDay = '';
      let rest = line;

      const rangeMatch = line.match(
        /^(\d{1,2})\s*月\s*(\d{1,2})\s*日\s*(?:-|—|–|至|到)\s*(?:(\d{1,2})\s*月\s*)?(\d{1,2})\s*日[，,]?\s*(.*)$/
      );
      const singleMatch = !rangeMatch && line.match(/^(\d{1,2})\s*月\s*(\d{1,2})\s*日[，,]?\s*(.*)$/);
      if (rangeMatch) {
        mode = 'range';
        startMonth = String(Number(rangeMatch[1]));
        startDay = String(Number(rangeMatch[2]));
        endMonth = rangeMatch[3] ? String(Number(rangeMatch[3])) : '';
        endDay = String(Number(rangeMatch[4]));
        rest = rangeMatch[5].trim();
      } else if (singleMatch) {
        startMonth = String(Number(singleMatch[1]));
        startDay = String(Number(singleMatch[2]));
        rest = singleMatch[3].trim();
      }

      rest = rest.replace(subjectRe, '').trim();
      let verb = '自定义';
      let content = rest;
      for (const v of ['处理完成', '完成', '开展', '配合', '参加']) {
        if (rest.startsWith(v)) {
          verb = v;
          content = rest.slice(v.length).trim();
          break;
        }
      }

      parsed.push({
        mode,
        startMonth,
        startDay,
        endMonth,
        endDay,
        verb,
        content,
      });
    }
    return parsed;
  }

  function sortEntriesByStartDate(entries, defaultMonth = '1') {
    const fallbackM = Number(defaultMonth) || 1;
    return [...entries].sort((a, b) => {
      const am = Number(a.startMonth || fallbackM) || 99;
      const bm = Number(b.startMonth || fallbackM) || 99;
      if (am !== bm) return am - bm;
      const ad = Number(a.startDay) || 99;
      const bd = Number(b.startDay) || 99;
      if (ad !== bd) return ad - bd;
      const aem = Number(a.endMonth || am) || 99;
      const bem = Number(b.endMonth || bm) || 99;
      if (aem !== bem) return aem - bem;
      return (Number(a.endDay) || ad) - (Number(b.endDay) || bd);
    });
  }

  function serializeDraft(state, rawChronicle = '', aiOutputChronicle = '') {
    return JSON.stringify(
      {
        schema: 'wkc3-chronicle-draft-v1',
        savedAt: new Date().toISOString(),
        data: {
          year: String(state.year || ''),
          month: String(state.month || ''),
          station: String(state.station || DEFAULT_STATION),
          filePrefix: String(state.filePrefix || DEFAULT_FILE_PREFIX),
          orgSubject: String(state.orgSubject || DEFAULT_ORG_SUBJECT),
          entries: Array.isArray(state.entries) ? state.entries : [],
          rawChronicle: String(rawChronicle || ''),
          aiOutputChronicle: String(aiOutputChronicle || ''),
        },
      },
      null,
      2
    );
  }

  function parseDraft(jsonText) {
    const parsed = JSON.parse(jsonText);
    if (!parsed || parsed.schema !== 'wkc3-chronicle-draft-v1' || typeof parsed.data !== 'object') {
      throw new Error('草稿格式不匹配，请选择由 WKC3 大事记导出的 JSON 草稿');
    }
    const d = parsed.data;
    return {
      year: String(d.year || ''),
      month: String(d.month || ''),
      station: String(d.station || DEFAULT_STATION),
      filePrefix: String(d.filePrefix ?? DEFAULT_FILE_PREFIX),
      orgSubject: String(d.orgSubject ?? DEFAULT_ORG_SUBJECT),
      entries: Array.isArray(d.entries) ? d.entries : [],
      rawChronicle: String(d.rawChronicle || ''),
      aiOutputChronicle: String(d.aiOutputChronicle || ''),
    };
  }

  const ChronicleLogic = Object.freeze({
    VERBS,
    STORAGE_KEY_PROMPT,
    STORAGE_KEY_PAT,
    GITHUB_API_URL,
    GITHUB_COMMIT_MESSAGE,
    getDefaultPrompt,
    loadLocalPrompt,
    saveLocalPrompt,
    resetLocalPrompt,
    loadGithubPat,
    saveGithubPat,
    clearGithubPat,
    serializePromptsModule,
    utf8ToBase64,
    syncPromptToGithub,
    getBukharaNow,
    ensurePeriod,
    formatEntryLine,
    buildDocumentModel,
    buildPlainText,
    parseAiChronicleText,
    sortEntriesByStartDate,
    serializeDraft,
    parseDraft,
  });

  globalThis.ChronicleLogic = ChronicleLogic;
  if (typeof module !== 'undefined' && module.exports) module.exports = ChronicleLogic;

  function initApp() {
    const el = (id) => document.getElementById(id);
    const esc = (s) =>
      String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

    const initialNow = getBukharaNow();
    const state = {
      year: initialNow.year,
      month: initialNow.month,
      station: DEFAULT_STATION,
      filePrefix: DEFAULT_FILE_PREFIX,
      orgSubject: DEFAULT_ORG_SUBJECT,
      entries: [],
    };

    function showToast(msg) {
      const t = el('toast');
      t.textContent = msg;
      t.classList.add('show');
      clearTimeout(t._timer);
      t._timer = setTimeout(() => t.classList.remove('show'), 2600);
    }

    function copyTextFallback(text) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
      document.body.removeChild(ta);
      return ok;
    }

    async function copyToClipboard(text) {
      let copied = copyTextFallback(text);
      if (!copied && navigator.clipboard && navigator.clipboard.writeText) {
        try {
          await navigator.clipboard.writeText(text);
          copied = true;
        } catch {
          copied = false;
        }
      }
      return copied;
    }

    function refreshPromptUi() {
      const { text, isCustom } = loadLocalPrompt();
      el('promptChronicle').value = text;
      const badge = el('promptStatusBadge');
      badge.textContent = isCustom ? '本机已定制' : '默认模板';
      badge.className = isCustom ? 'status ok' : 'status';
    }

    function refreshPatUi() {
      const hasPat = Boolean(loadGithubPat());
      el('githubPatStatus').textContent = hasPat
        ? '本机已保存 GitHub Token（仅存于 localStorage，不会写入草稿）'
        : '尚未保存 Token（同步目标：slots/wkc3-chronicle/prompts.js @ main）';
    }

    function renderMetaAndPreview() {
      const doc = buildDocumentModel(state, initialNow.year);
      el('topbarTitle').textContent = `${state.station.trim() || DEFAULT_STATION} 站 ${doc.y} 年 ${doc.m} 月大事记`;
      el('heroTitle').textContent = doc.title;
      el('heroFilename').textContent = `导出文件名：${doc.filename}`;
      el('heroPeriod').textContent = `${doc.y}${doc.mm}`;
      el('exportFilename').value = doc.filename;
      el('previewFileHint').textContent = `目标文件：${doc.filename}`;
      el('badge-entries').textContent = `${state.entries.length} 条`;
      el('sidebarCount').textContent = `${state.entries.length} 条`;
      el('progressBar').style.width = state.entries.length ? '100%' : '30%';

      let html = `<div class="wp-title">${esc(doc.title)}</div>`;
      if (doc.lines.length) {
        doc.lines.forEach((l) => {
          html += `<div class="wp-item">${esc(l)}</div>`;
        });
      } else {
        html += '<div class="wp-item wp-empty">暂无大事记条目，请先在「01 大事记条目」中新增或粘贴整理。</div>';
      }
      el('wordPaper').innerHTML = html;
    }

    function renderEntries() {
      const box = el('entryList');
      if (!state.entries.length) {
        box.innerHTML =
          '<div class="empty-state">本月暂无大事记条目，点击右上角「新增一条大事记」或使用上方 AI 整理添加。</div>';
        renderMetaAndPreview();
        return;
      }
      box.innerHTML = state.entries
        .map(
          (item, idx) => `
          <div class="entry-card" data-idx="${idx}">
            <div class="entry-head">
              <div class="entry-idx"><b>${idx + 1}</b>大事记条目</div>
              <div class="quick-actions">
                <button type="button" class="chip-btn ${item.mode === 'single' ? 'active' : ''}" data-mode="single">单日</button>
                <button type="button" class="chip-btn ${item.mode === 'range' ? 'active' : ''}" data-mode="range">连续多日（-）</button>
                <button type="button" class="skip-btn neutral" data-move="-1" ${idx === 0 ? 'disabled' : ''}>上移</button>
                <button type="button" class="skip-btn neutral" data-move="1" ${idx === state.entries.length - 1 ? 'disabled' : ''}>下移</button>
                <button type="button" class="skip-btn" data-del="${idx}">删除</button>
              </div>
            </div>
            <div class="form-grid four">
              <label>开始月（留空＝本月）<input type="number" min="1" max="12" data-field="startMonth" value="${esc(item.startMonth)}" placeholder="${esc(state.month)}" /></label>
              <label>${item.mode === 'range' ? '开始日（号）' : '日期（号）'}<input type="number" min="1" max="31" data-field="startDay" value="${esc(item.startDay)}" /></label>
              <label class="${item.mode === 'range' ? '' : 'field-disabled'}">结束月（同月留空）<input type="number" min="1" max="12" data-field="endMonth" value="${esc(item.endMonth)}" placeholder="同月留空" ${item.mode === 'range' ? '' : 'disabled'} /></label>
              <label class="${item.mode === 'range' ? '' : 'field-disabled'}">结束日（号）<input type="number" min="1" max="31" data-field="endDay" value="${esc(item.endDay)}" ${item.mode === 'range' ? '' : 'disabled'} /></label>
            </div>
            <div class="field-gap">
              <label>进度动词（按原始记录进度准确选用）</label>
              <div class="pill-group">
                ${VERBS.map((v) => `<button type="button" class="pill-opt ${item.verb === v ? 'selected' : ''}" data-verb="${v}">${v}</button>`).join('')}
              </div>
            </div>
            <label class="field-gap">事件内容（保留设备编号、运行小时数及维护保养级别）<input data-field="content" value="${esc(item.content)}" placeholder="如：CC401压缩机组73521h/4K级别维护保养工作。" /></label>
            <div class="sentence-preview"><small>规范成句预览（自动补全句号与顿号编号）</small>${esc(formatEntryLine(item, idx, state))}</div>
          </div>`
        )
        .join('');
      renderMetaAndPreview();
    }

    function syncClock(showMsg) {
      const now = getBukharaNow();
      state.year = now.year;
      state.month = now.month;
      el('reportYear').value = state.year;
      el('reportMonth').value = state.month;
      el('clockDisplay').textContent = `${now.display}（自动带入 ${now.year} 年 ${now.month} 月）`;
      renderEntries();
      if (showMsg) showToast(`已同步布哈拉当前年月：${now.year} 年 ${now.month} 月`);
    }

    // 页面切换
    const pageNames = { basic: '基本信息', entries: '01 大事记条目', preview: '02 成稿预览导出' };
    function switchPage(pageId) {
      document.querySelectorAll('.page').forEach((p) => p.classList.toggle('active', p.id === `page-${pageId}`));
      document.querySelectorAll('.nav-item').forEach((n) => n.classList.toggle('active', n.dataset.page === pageId));
      el('crumb').textContent = pageNames[pageId] || '';
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    document.querySelectorAll('.nav-item').forEach((b) => b.addEventListener('click', () => switchPage(b.dataset.page)));
    document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => switchPage(b.dataset.go)));
    el('jumpPreviewBtn').addEventListener('click', () => switchPage('preview'));

    // 基本信息
    el('refreshClockBtn').addEventListener('click', () => syncClock(true));
    el('reportYear').addEventListener('input', (e) => {
      state.year = e.target.value;
      renderMetaAndPreview();
    });
    el('reportMonth').addEventListener('change', (e) => {
      state.month = e.target.value;
      renderEntries();
    });
    el('stationName').addEventListener('input', (e) => {
      state.station = e.target.value;
      renderEntries();
    });
    el('filePrefix').addEventListener('input', (e) => {
      state.filePrefix = e.target.value;
      renderMetaAndPreview();
    });
    el('orgSubject').addEventListener('input', (e) => {
      state.orgSubject = e.target.value;
      renderEntries();
    });

    // 导入往期 Word (.docx / .doc)
    el('previousChronicleInput').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const buf = await file.arrayBuffer();
        const parsed = await globalThis.ChronicleWord.parsePreviousChronicle(buf, file.name);
        if (parsed.station) {
          state.station = parsed.station;
          el('stationName').value = parsed.station;
        }
        if (parsed.orgSubject) {
          state.orgSubject = parsed.orgSubject;
          el('orgSubject').value = parsed.orgSubject;
        } else if (parsed.station && /^中乌管道合资公司[（(]ATG[）)]\s*[A-Za-z0-9_-]+\s*站$/.test(state.orgSubject.trim())) {
          state.orgSubject = `中乌管道合资公司（ATG）${parsed.station}站`;
          el('orgSubject').value = state.orgSubject;
        }
        if (parsed.filePrefix) {
          state.filePrefix = parsed.filePrefix;
          el('filePrefix').value = parsed.filePrefix;
        }
        const items = parseAiChronicleText(parsed.bodyLines.join('\n'), state);
        state.entries = items;
        renderEntries();
        el('importSource').textContent = `已导入：${file.name}（${parsed.format.toUpperCase()}，共提取 ${items.length} 条大事记）`;
        showToast(`已读取 ${file.name}，共导入 ${items.length} 条大事记`);
      } catch (err) {
        el('importSource').textContent = `导入失败：${err.message}`;
        showToast(`导入失败：${err.message}`);
      }
    });

    // JSON 草稿下载与恢复
    el('draftBtn').addEventListener('click', () => {
      const doc = buildDocumentModel(state, initialNow.year);
      const json = serializeDraft(state, el('rawChronicle').value, el('aiOutputChronicle').value);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${doc.filename.replace(/\.docx$/i, '')}草稿.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('已下载本地 JSON 草稿');
    });

    el('draftFileInput').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        const restored = parseDraft(text);
        state.year = restored.year || initialNow.year;
        state.month = restored.month || initialNow.month;
        state.station = restored.station;
        state.filePrefix = restored.filePrefix;
        state.orgSubject = restored.orgSubject;
        state.entries = restored.entries;

        el('reportYear').value = state.year;
        el('reportMonth').value = state.month;
        el('stationName').value = state.station;
        el('filePrefix').value = state.filePrefix;
        el('orgSubject').value = state.orgSubject;
        el('rawChronicle').value = restored.rawChronicle;
        el('aiOutputChronicle').value = restored.aiOutputChronicle;

        renderEntries();
        showToast(`已恢复草稿：${file.name}`);
      } catch (err) {
        showToast(`恢复草稿失败：${err.message}`);
      }
    });

    // Prompt 编辑与 GitHub 同步
    el('togglePromptEditBtn').addEventListener('click', () => {
      const ta = el('promptChronicle');
      ta.readOnly = !ta.readOnly;
      el('togglePromptEditBtn').textContent = ta.readOnly ? '✎ 解锁编辑' : '✓ 锁定编辑';
      if (!ta.readOnly) ta.focus();
    });

    el('savePromptLocalBtn').addEventListener('click', () => {
      try {
        saveLocalPrompt(el('promptChronicle').value);
        el('promptChronicle').readOnly = true;
        el('togglePromptEditBtn').textContent = '✎ 解锁编辑';
        refreshPromptUi();
        showToast('Prompt 模板已保存到本机');
      } catch (err) {
        showToast(err.message);
      }
    });

    el('resetPromptDefaultBtn').addEventListener('click', () => {
      resetLocalPrompt();
      el('promptChronicle').readOnly = true;
      el('togglePromptEditBtn').textContent = '✎ 解锁编辑';
      refreshPromptUi();
      showToast('已恢复默认 Prompt 模板');
    });

    el('saveGithubPatBtn').addEventListener('click', () => {
      try {
        saveGithubPat(el('githubPatInput').value);
        el('githubPatInput').value = '';
        refreshPatUi();
        showToast('GitHub Token 已保存到本机浏览器');
      } catch (err) {
        showToast(err.message);
      }
    });

    el('clearGithubPatBtn').addEventListener('click', () => {
      clearGithubPat();
      el('githubPatInput').value = '';
      refreshPatUi();
      showToast('已清除本机 GitHub Token');
    });

    el('syncPromptGithubBtn').addEventListener('click', async () => {
      const btn = el('syncPromptGithubBtn');
      const promptText = el('promptChronicle').value;
      btn.disabled = true;
      try {
        const res = await syncPromptToGithub(promptText);
        el('promptChronicle').readOnly = true;
        el('togglePromptEditBtn').textContent = '✎ 解锁编辑';
        refreshPromptUi();
        showToast(res.message);
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
      }
    });

    // AI 二段式整理缓冲
    el('copyPromptBtn').addEventListener('click', async () => {
      const raw = el('rawChronicle').value.trim();
      const promptText = el('promptChronicle').value.trim() || getDefaultPrompt();
      const full = `${promptText}\n\n## 本月原始工作记录\n${raw || '（暂未填写原始记录）'}`;
      const copied = await copyToClipboard(full);
      if (copied) {
        showToast('已复制「完整 Prompt + 原始记录」，请粘贴到外部 AI 整理后贴回下方结果框');
      } else {
        showToast('浏览器拦截了自动复制，请检查剪贴板权限');
      }
    });

    el('pasteAiBtn').addEventListener('click', async () => {
      try {
        if (!navigator.clipboard || !navigator.clipboard.readText) {
          throw new Error('浏览器未开放剪贴板读取');
        }
        const text = await navigator.clipboard.readText();
        if (!text.trim()) throw new Error('剪贴板为空');
        el('aiOutputChronicle').value = text.trim();
        showToast('已粘贴到结果框，核对微调后点「确认应用」即可拆条');
      } catch {
        el('aiOutputChronicle').focus();
        showToast('请直接在下方「整理后输出正文」框中按 ⌘V / Ctrl+V 粘贴');
      }
    });

    el('applyAiBtn').addEventListener('click', () => {
      const text = el('aiOutputChronicle').value.trim();
      if (!text) {
        showToast('请先在「整理后输出正文」框中粘贴内容');
        return;
      }
      const items = sortEntriesByStartDate(parseAiChronicleText(text, state), state.month);
      if (!items.length) {
        showToast('未识别到有效大事记条目，请检查格式');
        return;
      }
      state.entries = items;
      renderEntries();
      showToast(`已成功应用并按开始日期排序 ${items.length} 条到明细列表与预览`);
    });

    el('clearRawBtn').addEventListener('click', () => {
      el('rawChronicle').value = '';
      el('aiOutputChronicle').value = '';
      showToast('已清空原始记录与结果框');
    });

    // 条目明细操作
    el('addEntryBtn').addEventListener('click', () => {
      state.entries.push({
        mode: 'single',
        startMonth: '',
        startDay: '',
        endMonth: '',
        endDay: '',
        verb: '完成',
        content: '',
      });
      renderEntries();
    });

    el('sortByDateBtn').addEventListener('click', () => {
      state.entries = sortEntriesByStartDate(state.entries, state.month);
      renderEntries();
      showToast('已按开始日期先后重新排序');
    });

    el('entryList').addEventListener('click', (e) => {
      const card = e.target.closest('[data-idx]');
      if (!card) return;
      const idx = Number(card.dataset.idx);
      if (e.target.dataset.del !== undefined) {
        state.entries.splice(idx, 1);
        renderEntries();
        return;
      }
      if (e.target.dataset.mode) {
        state.entries[idx].mode = e.target.dataset.mode;
        renderEntries();
        return;
      }
      if (e.target.dataset.verb) {
        state.entries[idx].verb = e.target.dataset.verb;
        renderEntries();
        return;
      }
      if (e.target.dataset.move) {
        const next = idx + Number(e.target.dataset.move);
        if (next >= 0 && next < state.entries.length) {
          [state.entries[idx], state.entries[next]] = [state.entries[next], state.entries[idx]];
          renderEntries();
        }
      }
    });

    el('entryList').addEventListener('input', (e) => {
      const card = e.target.closest('[data-idx]');
      if (!card || !e.target.dataset.field) return;
      const idx = Number(card.dataset.idx);
      state.entries[idx][e.target.dataset.field] = e.target.value;
      card.querySelector('.sentence-preview').innerHTML =
        `<small>规范成句预览（自动补全句号与顿号编号）</small>${esc(formatEntryLine(state.entries[idx], idx, state))}`;
      renderMetaAndPreview();
    });

    // 复制纯文本 & 导出 Word
    el('copyPlainTextBtn').addEventListener('click', async () => {
      const text = buildPlainText(buildDocumentModel(state, initialNow.year));
      const copied = await copyToClipboard(text);
      showToast(copied ? '已复制全篇纯文本（无前置圆点，段间空行），可直接粘贴进 Word' : '复制失败，请检查浏览器剪贴板权限');
    });

    async function handleExportDocx() {
      try {
        const doc = buildDocumentModel(state, initialNow.year);
        const bytes = await globalThis.ChronicleWord.buildDocxBuffer(doc);
        const blob = new Blob([bytes], {
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = doc.filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showToast(`已生成：${doc.filename}`);
      } catch (err) {
        showToast(`生成 Word 失败：${err.message}`);
      }
    }
    el('exportBtn').addEventListener('click', handleExportDocx);
    el('exportBtn2').addEventListener('click', handleExportDocx);

    // 新建下一月大事记
    el('newMonthBtn').addEventListener('click', () => {
      const hasDraftContent =
        state.entries.length > 0 ||
        Boolean(el('rawChronicle').value.trim()) ||
        Boolean(el('aiOutputChronicle').value.trim());
      if (
        hasDraftContent &&
        !window.confirm('新建下一月大事记将清空本月条目、原始记录与待确认结果（保留站场、前缀与单位主语），请先下载草稿。是否继续？')
      ) {
        return;
      }
      let m = Number(state.month) + 1;
      let y = Number(state.year);
      if (m > 12) {
        m = 1;
        y += 1;
      }
      state.month = String(m);
      state.year = String(y);
      state.entries = [];
      el('reportYear').value = state.year;
      el('reportMonth').value = state.month;
      el('rawChronicle').value = '';
      el('aiOutputChronicle').value = '';
      el('importSource').textContent = '尚未选择往期大事记';
      renderEntries();
      showToast(`已切换至 ${y} 年 ${m} 月`);
    });

    window.addEventListener('storage', (e) => {
      if (!e.key || e.key === STORAGE_KEY_PAT) refreshPatUi();
    });
    window.addEventListener('focus', refreshPatUi);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refreshPatUi();
    });

    refreshPromptUi();
    refreshPatUi();
    syncClock(false);
  }

  if (typeof document !== 'undefined' && document.getElementById('nav')) {
    initApp();
  }
})();
