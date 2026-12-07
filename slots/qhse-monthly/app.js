(() => {
  'use strict';

  const HAZARD_TYPES = [
    '高处作业',
    '动火作业',
    '动土作业',
    '吊装作业',
    '危险气体作业',
    '有限空间作业',
    '临时用电作业',
  ];

  const FOUR_DEFENSE_INTRO =
    '人防：恐怖袭击演练，社会安全检查等。物防：安装阻车器、减速水泥墩等。技防：周界报警，视频监控系统维修、升级，故障等。信息防：场站及管道周边社会安全信息等。分包商/临时外来人员到站工作情况（不含 waterson，DIV 等长期分包商）。';

  const DEFAULT_FIRE =
    '消防队每周到站检查消防设施；配合驻站消防队对压缩机厂房前后消防炮进行检查、喷水测试，工作正常；配合消防队对站场各区域消防箱内消防器材进行检查，均正常。';

  const DEFAULT_POLICE =
    '加强日常安保管理，防撞门常开、站场及倒班村大门要及时关闭；加强社会安全管理工作提示，加强外来作业人员、行政维修人员管理和安全防控与检查；加强特殊敏感时段、节假日和日常社会安全管理及可疑人员管理，全员提高警惕，确保站场人员安全、平稳安全输气生产。';

  const STORAGE_KEY_PROMPTS = 'pww:slot2:prompts';
  const STORAGE_KEY_PAT = 'pww:github:pat';
  const GITHUB_API_URL =
    'https://api.github.com/repos/datiancailty/production-weekly-workbench/contents/slots/qhse-monthly/prompts.js';
  const GITHUB_COMMIT_MESSAGE = 'chore(qhse-monthly): sync prompt templates';

  function getDefaultPrompts() {
    if (globalThis.QhsePrompts && typeof globalThis.QhsePrompts.highrisk === 'string') {
      return globalThis.QhsePrompts;
    }
    if (typeof require === 'function') {
      return require('./prompts.js');
    }
    throw new Error('默认 Prompt 模板（prompts.js）未加载');
  }

  const PROMPTS = getDefaultPrompts();

  function safeStorage(storage) {
    if (storage) return storage;
    try {
      return globalThis.localStorage || null;
    } catch {
      return null;
    }
  }

  function loadLocalPrompts(storage) {
    const defaults = getDefaultPrompts();
    const store = safeStorage(storage);
    const customFlags = { highrisk: false, hazard: false, security: false };
    const result = {
      highrisk: defaults.highrisk,
      hazard: defaults.hazard,
      security: defaults.security,
    };
    const raw = store ? store.getItem(STORAGE_KEY_PROMPTS) : null;
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        for (const key of ['highrisk', 'hazard', 'security']) {
          if (typeof parsed?.[key] === 'string' && parsed[key].trim()) {
            result[key] = parsed[key];
            customFlags[key] = parsed[key] !== defaults[key];
          }
        }
      } catch {
        // Ignore corrupted local cache and fall back to defaults.
      }
    }
    return { prompts: result, customFlags };
  }

  function saveLocalPrompts(promptsObj, storage) {
    const defaults = getDefaultPrompts();
    const next = {
      highrisk: String(promptsObj?.highrisk ?? defaults.highrisk),
      hazard: String(promptsObj?.hazard ?? defaults.hazard),
      security: String(promptsObj?.security ?? defaults.security),
    };
    for (const key of ['highrisk', 'hazard', 'security']) {
      if (!next[key].trim()) throw new Error('Prompt 模板不能为空');
    }
    const store = safeStorage(storage);
    if (store) store.setItem(STORAGE_KEY_PROMPTS, JSON.stringify(next));
    return next;
  }

  function resetLocalPrompt(section, storage) {
    const defaults = getDefaultPrompts();
    const { prompts } = loadLocalPrompts(storage);
    if (section && Object.hasOwn(defaults, section)) {
      prompts[section] = defaults[section];
      const allDefault = ['highrisk', 'hazard', 'security'].every((k) => prompts[k] === defaults[k]);
      const store = safeStorage(storage);
      if (store) {
        if (allDefault) store.removeItem(STORAGE_KEY_PROMPTS);
        else store.setItem(STORAGE_KEY_PROMPTS, JSON.stringify(prompts));
      }
      return prompts;
    }
    const store = safeStorage(storage);
    if (store) store.removeItem(STORAGE_KEY_PROMPTS);
    return { highrisk: defaults.highrisk, hazard: defaults.hazard, security: defaults.security };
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

  function serializePromptsModule(promptsObj) {
    const defaults = getDefaultPrompts();
    const payload = {
      highrisk: String(promptsObj?.highrisk ?? defaults.highrisk),
      hazard: String(promptsObj?.hazard ?? defaults.hazard),
      security: String(promptsObj?.security ?? defaults.security),
    };
    return (
      `(() => {\n` +
      `  'use strict';\n\n` +
      `  const PROMPTS = Object.freeze(${JSON.stringify(payload, null, 2)});\n\n` +
      `  globalThis.QhsePrompts = PROMPTS;\n` +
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

  function base64ToUtf8(b64) {
    const binary = atob(String(b64 ?? '').replace(/\s+/g, ''));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8').decode(bytes);
  }

  function parsePromptsModuleSource(source) {
    const match = String(source ?? '').match(/Object\.freeze\s*\(\s*(\{[\s\S]*\})\s*\)\s*;/);
    if (!match) throw new Error('远端 prompts.js 格式无法解析');
    const parsed = JSON.parse(match[1]);
    for (const key of ['highrisk', 'hazard', 'security']) {
      if (typeof parsed?.[key] !== 'string' || !parsed[key].trim()) {
        throw new Error(`远端 prompts.js 缺少有效模板字段：${key}`);
      }
    }
    return {
      highrisk: parsed.highrisk,
      hazard: parsed.hazard,
      security: parsed.security,
    };
  }

  function formatGithubHttpError(status) {
    if (status === 401) return 'Token 无效或已过期（401），请检查 GitHub PAT';
    if (status === 403) return 'Token 权限不足或触发限流（403），请确认具备仓库 Contents 写权限';
    if (status === 404) return '目标仓库或文件未找到（404），请检查路径与 Token 访问权限';
    if (status === 409) return '远端文件存在版本冲突（409），请重试同步以获取最新内容';
    return `同步失败（HTTP ${status}）`;
  }

  async function syncPromptsToGithub(promptsObj, options = {}) {
    const defaults = getDefaultPrompts();
    const payload = {
      highrisk: String(promptsObj?.highrisk ?? defaults.highrisk),
      hazard: String(promptsObj?.hazard ?? defaults.hazard),
      security: String(promptsObj?.security ?? defaults.security),
    };
    for (const key of ['highrisk', 'hazard', 'security']) {
      if (!payload[key].trim()) throw new Error('Prompt 模板不能为空');
    }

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

    const section = options.section;
    let uploadPayload = payload;
    if (section) {
      if (!Object.hasOwn(payload, section)) throw new Error(`无效的模板分节：${section}`);
      if (!meta.content) throw new Error('未能从 GitHub 获取远端 prompts.js 内容');
      const remoteSource = base64ToUtf8(meta.content);
      const remotePrompts = parsePromptsModuleSource(remoteSource);
      uploadPayload = {
        ...remotePrompts,
        [section]: payload[section],
      };
    }

    const moduleSource = serializePromptsModule(uploadPayload);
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

    saveLocalPrompts(payload, storage);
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
    const get = (type) => parts.find((p) => p.type === type)?.value || '';
    return {
      year: get('year'),
      month: String(Number(get('month'))),
      display: `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`,
    };
  }

  function stripPrefixes(str) {
    let s = str;
    let prev;
    do {
      prev = s;
      s = s.replace(/^\s*(?:>\s*|[•·\-*+]\s+)/, '');
      s = s.replace(/^\s*[•·]+\s*/, '');
    } while (s !== prev);
    return s;
  }

  function stripBold(str) {
    return String(str ?? '').replace(/\*\*((?:(?!\*\*)[^\n])+?)\*\*/g, '$1');
  }

  function stripLineMarkdown(line) {
    let s = stripPrefixes(line);
    const numMatch = s.match(/^(\s*\d+[.、．\)\）]\s*)(.*)$/);
    if (numMatch) {
      s = numMatch[1] + stripPrefixes(numMatch[2]);
    }
    return stripBold(s).trimEnd();
  }

  function sanitizePlainLine(text) {
    return String(text ?? '')
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map(stripLineMarkdown)
      .join('\n')
      .replace(/^\n+|\s+$/g, '');
  }

  function formatHighRiskLine(item, month) {
    const m = String(month || '').trim() || 'X';
    const sm = String(item.startMonth || '').trim() || m;
    const em = String(item.endMonth || '').trim() || m;
    const sd = String(item.startDay || '').trim() || 'X';
    const ed = String(item.endDay || '').trim();
    const datePart = item.mode === 'range' && ed ? `${sm}月${sd}日到${em}月${ed}日` : `${sm}月${sd}日`;
    const partner = String(item.partner || '').trim();
    const partnerPart = partner ? `配合${partner.replace(/^配合/, '')}，` : '';
    const rawContent = String(item.content || '').trim();
    const contentPart = rawContent ? `开展${rawContent.replace(/^开展/, '')}` : '开展XXX作业';
    const types = Array.isArray(item.types) ? item.types.filter(Boolean) : [];
    const customType = String(item.customType || '').trim();
    const allTypes = [...types, ...(customType ? [customType] : [])];
    const typePart = allTypes.length ? `，涉及${allTypes.join('、')}` : '';
    return stripBold(`${datePart}，${partnerPart}${contentPart}${typePart}，作业之前已办理危险作业许可，按照规范要求进行作业。`);
  }

  function formatHazardLine(item, month) {
    const m = String(item.month || month || '').trim() || 'X';
    const datePart = `${m}月${String(item.day || '').trim() || 'X'}日`;
    const rawProblem = String(item.problem || '').trim();
    const prob = rawProblem ? `处理${rawProblem.replace(/^处理/, '')}` : '处理XXX问题';
    const act = String(item.action || '')
      .trim()
      .replace(/[，,、；;。]*隐患消除[。.]?$/, '')
      .replace(/[。；，,]+$/, '');
    return stripBold(act ? `${datePart}，${prob}，${act}，隐患消除。` : `${datePart}，${prob}，隐患消除。`);
  }

  function getHazardCounts(hazards, hazardOverride) {
    const autoFound = hazards.length;
    const autoHandled = hazards.length;
    const autoRemain = 0;
    const ov = hazardOverride || { found: '', handled: '', remain: '' };
    return {
      found: ov.found !== '' && ov.found !== null && ov.found !== undefined ? Number(ov.found) : autoFound,
      handled: ov.handled !== '' && ov.handled !== null && ov.handled !== undefined ? Number(ov.handled) : autoHandled,
      remain: ov.remain !== '' && ov.remain !== null && ov.remain !== undefined ? Number(ov.remain) : autoRemain,
      autoFound,
      autoHandled,
      autoRemain,
    };
  }

  function buildDocumentModel(state, fallbackYear = '2026') {
    const st = String(state.station || '').trim() || 'WKC3';
    const y = String(state.year || '').trim() || fallbackYear;
    const m = String(state.month || '').trim() || '1';
    const title = `${st} 站 ${m} 月 QHSE 相关工作总结`;
    const filename = `${st}站${y}年${m}月QHSE相关工作总结.docx`;
    const counts = getHazardCounts(state.hazards || [], state.hazardOverride);
    const highRiskLines = (state.highRisk || []).map((item) => formatHighRiskLine(item, m));
    const hazardLines = (state.hazards || []).map((item) => formatHazardLine(item, m));
    const securityLines = (state.security || []).map((s) => sanitizePlainLine(s)).filter(Boolean);
    const fireBase = stripBold(state.fireText ?? '');
    const drill = stripBold(String(state.fireDrill || '').trim());
    const fireFull =
      fireBase + (drill ? (fireBase.trim() && !/[。！？.!?]$/.test(fireBase.trim()) ? '。' : '') + drill : '');
    const policeFull = stripBold(state.policeText ?? '');
    return {
      title,
      filename,
      counts,
      highRiskLines,
      hazardLines,
      securityLines,
      includeIntro: state.includeIntro !== false,
      fourDefenseIntro: FOUR_DEFENSE_INTRO,
      fireFull,
      policeFull,
    };
  }

  function buildPlainText(doc) {
    const out = [doc.title, '', '一、高风险作业开展情况'];
    if (doc.highRiskLines.length) {
      doc.highRiskLines.forEach((l, i) => out.push(`${i + 1}. ${sanitizePlainLine(l)}`));
    } else {
      out.push('本月无高风险作业。');
    }
    out.push('', '二、隐患治理情况');
    out.push(`本月新发现隐患${doc.counts.found}项，处理隐患（含以前发现的未处理隐患）${doc.counts.handled}项：`);
    out.push(`现存隐患${doc.counts.remain}项及控制措施：`);
    doc.hazardLines.forEach((l, i) => out.push(`${i + 1}. ${sanitizePlainLine(l)}`));
    out.push('', '三、社会安全四防措施以及风险防控主要工作简述');
    if (doc.includeIntro) out.push(doc.fourDefenseIntro || FOUR_DEFENSE_INTRO);
    doc.securityLines.forEach((l, i) => out.push(`${i + 1}. ${sanitizePlainLine(l)}`));
    out.push('', '四、与消防队和警察的沟通及问题和信息反馈情况');
    out.push('1. 与消防队沟通及情况反馈');
    out.push(sanitizePlainLine(doc.fireFull));
    out.push('2. 与警察沟通及情况反馈');
    out.push(sanitizePlainLine(doc.policeFull));
    return out.join('\n');
  }

  function splitAiLines(rawText) {
    return String(rawText || '')
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((line) => line.replace(/\*\*/g, '').replace(/^\s*(?:\d+[.、．\)\）]|（\d+）|\(\d+\)|[•·\-*]+)\s*/, '').trim())
      .filter((line) => line && !/^(?:一|二|三|四)[、.．]/.test(line));
  }

  function parseHighRiskSentence(line) {
    const item = {
      mode: 'single',
      startMonth: '',
      startDay: '',
      endMonth: '',
      endDay: '',
      partner: '',
      content: '',
      types: [],
      customType: '',
    };
    let rest = line;
    const rangeMatch = rest.match(/^(?:(\d{1,2})月)?(\d{1,2})日\s*(?:到|至|-|—|~)\s*(?:(\d{1,2})月)?(\d{1,2})日[，,\s]*/);
    const singleMatch = rest.match(/^(?:(\d{1,2})月)?(\d{1,2})日[，,\s]*/);
    if (rangeMatch) {
      item.mode = 'range';
      item.startMonth = rangeMatch[1] ? String(Number(rangeMatch[1])) : '';
      item.startDay = String(Number(rangeMatch[2]));
      item.endMonth = rangeMatch[3] ? String(Number(rangeMatch[3])) : item.startMonth;
      item.endDay = String(Number(rangeMatch[4]));
      rest = rest.slice(rangeMatch[0].length);
    } else if (singleMatch) {
      item.mode = 'single';
      item.startMonth = singleMatch[1] ? String(Number(singleMatch[1])) : '';
      item.startDay = String(Number(singleMatch[2]));
      rest = rest.slice(singleMatch[0].length);
    }

    const partnerMatch = rest.match(/^配合([^，,]+?)[，,\s]+/);
    if (partnerMatch) {
      item.partner = partnerMatch[1].trim();
      rest = rest.slice(partnerMatch[0].length);
    }

    const typeMatch = rest.match(/[，,\s]*涉及([^，,。]+?)(?:[，,]作业之前.*|[。.]|$)/);
    if (typeMatch) {
      const rawTypes = typeMatch[1]
        .split(/[、，,和及与/]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      const custom = [];
      for (const t of rawTypes) {
        if (HAZARD_TYPES.includes(t)) {
          if (!item.types.includes(t)) item.types.push(t);
        } else {
          custom.push(t);
        }
      }
      item.customType = custom.join('、');
      rest = rest.slice(0, typeMatch.index);
    } else {
      rest = rest.replace(/[，,]作业之前.*$/, '');
    }

    item.content = rest.replace(/^开展/, '').replace(/[，,。]+$/, '').trim();
    return item;
  }

  function parseHazardSentence(line) {
    const item = { month: '', day: '', problem: '', action: '' };
    let rest = line.replace(/[，,、；;。]*隐患消除[。.]?$/, '').trim();
    const dateMatch = rest.match(/^(?:(\d{1,2})月)?(\d{1,2})日[，,\s]*/);
    if (dateMatch) {
      item.month = dateMatch[1] ? String(Number(dateMatch[1])) : '';
      item.day = String(Number(dateMatch[2]));
      rest = rest.slice(dateMatch[0].length);
    }
    const commaIdx = rest.search(/[，,]/);
    if (commaIdx > 0) {
      item.problem = rest.slice(0, commaIdx).replace(/^处理/, '').trim();
      item.action = rest.slice(commaIdx + 1).replace(/[。；，,]+$/, '').trim();
    } else {
      item.problem = rest.replace(/^处理/, '').replace(/[。]+$/, '').trim();
      item.action = '';
    }
    return item;
  }

  function parseAiOutput(section, rawText) {
    const lines = splitAiLines(rawText);
    if (section === 'highrisk') return lines.map(parseHighRiskSentence);
    if (section === 'hazard') return lines.map(parseHazardSentence);
    if (section === 'security') return lines.map((l) => sanitizePlainLine(l)).filter(Boolean);
    return [];
  }

  function serializeDraft(state, rawNotes = {}, aiOutputs = {}) {
    return JSON.stringify(
      {
        schema: 'qhse-monthly-draft-v1',
        savedAt: new Date().toISOString(),
        data: {
          year: String(state.year || ''),
          month: String(state.month || ''),
          station: String(state.station || 'WKC3'),
          highRisk: state.highRisk || [],
          hazardOverride: state.hazardOverride || { found: '', handled: '', remain: '' },
          hazards: state.hazards || [],
          includeIntro: state.includeIntro !== false,
          security: state.security || [],
          fireText: String(state.fireText ?? DEFAULT_FIRE),
          fireDrill: String(state.fireDrill || ''),
          policeText: String(state.policeText ?? DEFAULT_POLICE),
          rawNotes: {
            highrisk: String(rawNotes.highrisk || ''),
            hazard: String(rawNotes.hazard || ''),
            security: String(rawNotes.security || ''),
          },
          aiOutputs: {
            highrisk: String(aiOutputs.highrisk || ''),
            hazard: String(aiOutputs.hazard || ''),
            security: String(aiOutputs.security || ''),
          },
        },
      },
      null,
      2
    );
  }

  function parseDraft(jsonText) {
    const parsed = JSON.parse(jsonText);
    if (!parsed || parsed.schema !== 'qhse-monthly-draft-v1' || typeof parsed.data !== 'object') {
      throw new Error('草稿格式不匹配，请选择由 QHSE 月报导出的 JSON 草稿');
    }
    const d = parsed.data;
    return {
      year: String(d.year || ''),
      month: String(d.month || ''),
      station: String(d.station || 'WKC3'),
      highRisk: Array.isArray(d.highRisk) ? d.highRisk : [],
      hazardOverride: {
        found: d.hazardOverride?.found ?? '',
        handled: d.hazardOverride?.handled ?? '',
        remain: d.hazardOverride?.remain ?? '',
      },
      hazards: Array.isArray(d.hazards) ? d.hazards : [],
      includeIntro: d.includeIntro !== false,
      security: Array.isArray(d.security) ? d.security : [],
      fireText: typeof d.fireText === 'string' ? d.fireText : DEFAULT_FIRE,
      fireDrill: typeof d.fireDrill === 'string' ? d.fireDrill : '',
      policeText: typeof d.policeText === 'string' ? d.policeText : DEFAULT_POLICE,
      rawNotes: {
        highrisk: String(d.rawNotes?.highrisk || ''),
        hazard: String(d.rawNotes?.hazard || ''),
        security: String(d.rawNotes?.security || ''),
      },
      aiOutputs: {
        highrisk: String(d.aiOutputs?.highrisk || ''),
        hazard: String(d.aiOutputs?.hazard || ''),
        security: String(d.aiOutputs?.security || ''),
      },
    };
  }

  const QhseLogic = Object.freeze({
    HAZARD_TYPES,
    FOUR_DEFENSE_INTRO,
    DEFAULT_FIRE,
    DEFAULT_POLICE,
    PROMPTS,
    STORAGE_KEY_PROMPTS,
    STORAGE_KEY_PAT,
    GITHUB_API_URL,
    GITHUB_COMMIT_MESSAGE,
    getDefaultPrompts,
    loadLocalPrompts,
    saveLocalPrompts,
    resetLocalPrompt,
    loadGithubPat,
    saveGithubPat,
    clearGithubPat,
    serializePromptsModule,
    parsePromptsModuleSource,
    utf8ToBase64,
    base64ToUtf8,
    syncPromptsToGithub,
    getBukharaNow,
    formatHighRiskLine,
    formatHazardLine,
    getHazardCounts,
    buildDocumentModel,
    buildPlainText,
    parseAiOutput,
    serializeDraft,
    parseDraft,
  });

  globalThis.QhseLogic = QhseLogic;
  if (typeof module !== 'undefined' && module.exports) module.exports = QhseLogic;

  function initApp() {
    const el = (id) => document.getElementById(id);
    const esc = (s) =>
      String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

    const initialNow = getBukharaNow();
    const state = {
      year: initialNow.year,
      month: initialNow.month,
      station: 'WKC3',
      highRisk: [],
      hazardOverride: { found: '', handled: '', remain: '' },
      hazards: [],
      includeIntro: true,
      security: [],
      fireText: DEFAULT_FIRE,
      fireDrill: '',
      policeText: DEFAULT_POLICE,
    };

    let lastImportRef = null;

    function showToast(msg) {
      const t = el('toast');
      t.textContent = msg;
      t.classList.add('show');
      clearTimeout(t._timer);
      t._timer = setTimeout(() => t.classList.remove('show'), 2400);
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

    function updateProgress(doc) {
      let score = 0;
      if (String(state.year).trim() && String(state.month).trim() && String(state.station).trim()) score += 20;
      if (state.highRisk.length > 0) score += 20;
      if (state.hazards.length > 0 || state.hazardOverride.found !== '' || state.hazardOverride.handled !== '') score += 20;
      if (doc.securityLines.length > 0) score += 20;
      if (doc.fireFull && doc.policeFull) score += 20;
      el('progressText').textContent = `${score}%`;
      el('progressBar').style.width = `${score}%`;
    }

    function renderMetaAndPreview() {
      const doc = buildDocumentModel(state, initialNow.year);
      el('topbarTitle').textContent = `${state.station.trim() || 'WKC3'} 站 ${state.year} 年 ${state.month} 月 QHSE 月报`;
      el('heroTitle').textContent = doc.title;
      el('heroFilename').textContent = `导出文件名：${doc.filename}`;
      el('heroPeriod').textContent = `${state.year}.${String(state.month).padStart(2, '0')}`;
      el('exportFilename').value = doc.filename;
      el('previewFileHint').textContent = `目标文件：${doc.filename}`;

      el('badge-highrisk').textContent = `${state.highRisk.length} 条`;
      el('badge-hazard').textContent = `${state.hazards.length} 条`;
      el('badge-security').textContent = `${doc.securityLines.length} 条`;
      updateProgress(doc);

      const c = doc.counts;
      let anyOverride = false;
      [
        ['statFound', 'found', c.autoFound],
        ['statHandled', 'handled', c.autoHandled],
        ['statRemain', 'remain', c.autoRemain],
      ].forEach(([id, key, autoVal]) => {
        const inp = el(id);
        const isOv = state.hazardOverride[key] !== '';
        if (isOv) anyOverride = true;
        if (document.activeElement !== inp) inp.value = isOv ? state.hazardOverride[key] : autoVal;
        inp.className = isOv ? 'override-active' : 'calc-input';
      });
      el('hazardStatMode').textContent = anyOverride ? '当前：含手动覆写' : '当前：自动统计';
      el('hazardStatMode').className = anyOverride ? 'status' : 'status ok';

      let html = `<div class="wp-title">${esc(doc.title)}</div>`;
      html += '<div class="wp-h1">一、高风险作业开展情况</div>';
      if (doc.highRiskLines.length) {
        doc.highRiskLines.forEach((l, i) => {
          html += `<div class="wp-list-flush">${i + 1}. ${esc(l)}</div>`;
        });
      } else {
        html += '<div class="wp-flush">本月无高风险作业。</div>';
      }

      html += '<div class="wp-h1">二、隐患治理情况</div>';
      html += `<div class="wp-flush">本月新发现隐患${c.found}项，处理隐患（含以前发现的未处理隐患）${c.handled}项：</div>`;
      html += `<div class="wp-flush">现存隐患${c.remain}项及控制措施：</div>`;
      doc.hazardLines.forEach((l, i) => {
        html += `<div class="wp-list-nested">${i + 1}. ${esc(l)}</div>`;
      });

      html += '<div class="wp-h1">三、社会安全四防措施以及风险防控主要工作简述</div>';
      if (doc.includeIntro) html += `<div class="wp-flush">${esc(FOUR_DEFENSE_INTRO)}</div>`;
      doc.securityLines.forEach((l, i) => {
        html += `<div class="wp-list-nested">${i + 1}. ${esc(l)}</div>`;
      });

      html += '<div class="wp-h1">四、与消防队和警察的沟通及问题和信息反馈情况</div>';
      html += '<div class="wp-sub-title">1. 与消防队沟通及情况反馈</div>';
      html += `<div class="wp-sub-body">${esc(doc.fireFull)}</div>`;
      html += '<div class="wp-sub-title">2. 与警察沟通及情况反馈</div>';
      html += `<div class="wp-sub-body">${esc(doc.policeFull)}</div>`;

      el('wordPaper').innerHTML = html;

      document.querySelectorAll('#presetBar .preset-btn').forEach((btn) => {
        btn.classList.toggle('active', state.security.some((s) => s.trim() === btn.dataset.preset));
      });
    }

    function renderHighRiskList() {
      const box = el('highRiskList');
      if (!state.highRisk.length) {
        box.innerHTML = '<div class="empty-state">本月暂无高风险作业，点击右上角「新增一条作业」或使用上方 AI 整理添加。</div>';
        renderMetaAndPreview();
        return;
      }
      box.innerHTML = state.highRisk
        .map(
          (item, idx) => `
          <div class="entry-card" data-hr-idx="${idx}">
            <div class="entry-head">
              <div class="entry-idx"><b>${idx + 1}</b>高风险作业条目</div>
              <div class="quick-actions">
                <button type="button" class="chip-btn ${item.mode === 'single' ? 'active' : ''}" data-hr-mode="single">单日</button>
                <button type="button" class="chip-btn ${item.mode === 'range' ? 'active' : ''}" data-hr-mode="range">多日（到）</button>
                <button type="button" class="skip-btn" data-hr-del="${idx}">删除</button>
              </div>
            </div>
            <div class="form-grid four">
              <label>${item.mode === 'range' ? '开始日（号）' : '作业日（号）'}<input type="number" min="1" max="31" data-hr-field="startDay" value="${esc(item.startDay)}" /></label>
              <label class="${item.mode === 'range' ? '' : 'field-disabled'}">结束日（号）<input type="number" min="1" max="31" data-hr-field="endDay" value="${esc(item.endDay)}" ${item.mode === 'range' ? '' : 'disabled'} /></label>
              <label>配合单位（选填）<input data-hr-field="partner" value="${esc(item.partner)}" placeholder="如：RMC / 外委单位" /></label>
              <label>补充作业类型（选填）<input data-hr-field="customType" value="${esc(item.customType)}" placeholder="其他特殊作业" /></label>
            </div>
            <label class="field-gap">作业内容（保留设备名称、编号及数量）<input data-hr-field="content" value="${esc(item.content)}" /></label>
            <div class="field-gap">
              <label>涉及危险作业类型（可多选）</label>
              <div class="pill-group">
                ${HAZARD_TYPES.map((t) => `<button type="button" class="pill-opt ${item.types.includes(t) ? 'selected' : ''}" data-hr-type="${t}">${t}</button>`).join('')}
              </div>
            </div>
            <div class="sentence-preview"><small>规范成句预览</small>${idx + 1}. ${esc(formatHighRiskLine(item, state.month))}</div>
          </div>`
        )
        .join('');
      renderMetaAndPreview();
    }

    function renderHazardList() {
      const box = el('hazardList');
      if (!state.hazards.length) {
        box.innerHTML = '<div class="empty-state">本月暂无隐患记录，点击右上角「新增一条隐患」或使用上方 AI 整理添加。</div>';
        renderMetaAndPreview();
        return;
      }
      box.innerHTML = state.hazards
        .map(
          (item, idx) => `
          <div class="entry-card" data-hz-idx="${idx}">
            <div class="entry-head">
              <div class="entry-idx"><b>${idx + 1}</b>隐患治理条目<span class="status ok">默认：隐患消除</span></div>
              <button type="button" class="skip-btn" data-hz-del="${idx}">删除</button>
            </div>
            <div class="form-grid two">
              <label>处理日（号）<input type="number" min="1" max="31" data-hz-field="day" value="${esc(item.day)}" /></label>
              <label>问题描述（设备编号及故障现象）<input data-hz-field="problem" value="${esc(item.problem)}" /></label>
            </div>
            <label class="field-gap">整改措施与测试结果（句末自动追加「，隐患消除。」）<input data-hz-field="action" value="${esc(item.action)}" /></label>
            <div class="sentence-preview"><small>规范成句预览</small>${idx + 1}. ${esc(formatHazardLine(item, state.month))}</div>
          </div>`
        )
        .join('');
      renderMetaAndPreview();
    }

    function renderSecurityList() {
      const box = el('securityList');
      if (!state.security.length) {
        box.innerHTML = '<div class="empty-state">暂无工作条目，可点击上方高频项快捷添加或手动新增。</div>';
        renderMetaAndPreview();
        return;
      }
      box.innerHTML = state.security
        .map(
          (text, idx) => `
          <div class="entry-card" data-sec-idx="${idx}">
            <div class="entry-head">
              <div class="entry-idx"><b>${idx + 1}</b>四防与风险防控条目</div>
              <button type="button" class="skip-btn" data-sec-del="${idx}">删除</button>
            </div>
            <textarea data-sec-text="${idx}" rows="2" placeholder="省略日期，不写已完成/未完成...">${esc(text)}</textarea>
          </div>`
        )
        .join('');
      renderMetaAndPreview();
    }

    function renderImportRefPanel(parsed) {
      const panel = el('importRefPanel');
      const body = el('importRefBody');
      const totalRefs =
        parsed.highRiskRefs.length + parsed.hazardRefs.length + parsed.securityRefs.length;
      if (!totalRefs) {
        panel.hidden = true;
        body.innerHTML = '';
        return;
      }
      const groups = [];
      if (parsed.highRiskRefs.length) {
        groups.push(`
          <div class="import-ref-group">
            <div class="import-ref-head">
              <strong>上月第 1 节：高风险作业（${parsed.highRiskRefs.length} 条）</strong>
              <button type="button" class="skip-btn neutral" data-import-ref="highrisk">作为参考带入 01</button>
            </div>
            <ol class="import-ref-list">${parsed.highRiskRefs.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
          </div>`);
      }
      if (parsed.hazardRefs.length) {
        groups.push(`
          <div class="import-ref-group">
            <div class="import-ref-head">
              <strong>上月第 2 节：隐患治理（${parsed.hazardRefs.length} 条）</strong>
              <button type="button" class="skip-btn neutral" data-import-ref="hazard">作为参考带入 02</button>
            </div>
            <ol class="import-ref-list">${parsed.hazardRefs.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
          </div>`);
      }
      if (parsed.securityRefs.length) {
        groups.push(`
          <div class="import-ref-group">
            <div class="import-ref-head">
              <strong>上月第 3 节：四防与风险防控（${parsed.securityRefs.length} 条）</strong>
              <button type="button" class="skip-btn neutral" data-import-ref="security">带入 03 列表</button>
            </div>
            <ol class="import-ref-list">${parsed.securityRefs.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
          </div>`);
      }
      el('importRefSummary').textContent = `查看上月提取的可选参考条目（共 ${totalRefs} 条）`;
      body.innerHTML = groups.join('');
      panel.hidden = false;
    }

    function syncClockToForm(showMsg) {
      const now = getBukharaNow();
      state.year = now.year;
      state.month = now.month;
      el('reportYear').value = state.year;
      el('reportMonth').value = state.month;
      el('clockDisplay').textContent = `${now.display}（自动带入 ${now.year} 年 ${now.month} 月）`;
      renderHighRiskList();
      renderHazardList();
      if (showMsg) showToast(`已同步布哈拉当前年月：${now.year} 年 ${now.month} 月`);
    }

    el('fireText').value = state.fireText;
    el('policeText').value = state.policeText;

    // AI Prompt 板块交互（01–03：本地编辑、GitHub 模板同步与二段式结果缓冲）
    const aiMap = {
      highrisk: {
        raw: 'rawHighRisk',
        prompt: 'promptHighRisk',
        output: 'aiOutputHighRisk',
        status: 'promptStatus-highrisk',
      },
      hazard: {
        raw: 'rawHazard',
        prompt: 'promptHazard',
        output: 'aiOutputHazard',
        status: 'promptStatus-hazard',
      },
      security: {
        raw: 'rawSecurity',
        prompt: 'promptSecurity',
        output: 'aiOutputSecurity',
        status: 'promptStatus-security',
      },
    };

    function refreshPromptUi(sec) {
      const { prompts, customFlags } = loadLocalPrompts();
      el(aiMap[sec].prompt).value = prompts[sec];
      const badge = el(aiMap[sec].status);
      if (badge) {
        badge.textContent = customFlags[sec] ? '本机已定制' : '默认模板';
        badge.className = customFlags[sec] ? 'status ok' : 'status';
      }
    }

    function refreshAllPromptsUi() {
      for (const sec of ['highrisk', 'hazard', 'security']) {
        refreshPromptUi(sec);
      }
    }

    function refreshAllPatUi() {
      const hasPat = Boolean(loadGithubPat());
      const msg = hasPat
        ? '本机已保存 GitHub Token（仅存于 localStorage，不会写入草稿）'
        : '尚未保存 Token（同步目标：slots/qhse-monthly/prompts.js @ main）';
      document.querySelectorAll('[data-pat-status]').forEach((node) => {
        node.textContent = msg;
      });
    }

    function buildScopedPromptsPayload(sec) {
      const persisted = loadLocalPrompts().prompts;
      return {
        ...persisted,
        [sec]: el(aiMap[sec].prompt).value,
      };
    }

    refreshAllPromptsUi();
    refreshAllPatUi();

    // 页面切换
    const pageNames = {
      basic: '基本信息',
      highrisk: '01 高风险作业',
      hazard: '02 隐患治理',
      security: '03 四防与风险防控',
      preview: '04 消防警察与预览',
    };
    function switchPage(pageId) {
      document.querySelectorAll('.page').forEach((p) => p.classList.toggle('active', p.id === `page-${pageId}`));
      document.querySelectorAll('.nav-item').forEach((n) => n.classList.toggle('active', n.dataset.page === pageId));
      el('crumb').textContent = pageNames[pageId] || '';
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    document.querySelectorAll('.nav-item').forEach((b) => b.addEventListener('click', () => switchPage(b.dataset.page)));
    document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => switchPage(b.dataset.go)));
    el('jumpPreviewBtn').addEventListener('click', () => {
      switchPage('preview');
      setTimeout(() => el('wordPreviewCard').scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    });

    // 基本信息与时钟
    el('refreshClockBtn').addEventListener('click', () => syncClockToForm(true));
    el('reportYear').addEventListener('input', (e) => {
      state.year = e.target.value;
      renderMetaAndPreview();
    });
    el('reportMonth').addEventListener('change', (e) => {
      state.month = e.target.value;
      renderHighRiskList();
      renderHazardList();
    });
    el('stationName').addEventListener('input', (e) => {
      state.station = e.target.value;
      renderMetaAndPreview();
    });

    // 导入上月 Word (.docx / .doc)
    el('previousReportInput').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const buf = await file.arrayBuffer();
        const parsed = await globalThis.QhseWord.parsePreviousReport(buf, file.name);
        lastImportRef = parsed;
        state.fireText = parsed.fireText;
        el('fireText').value = parsed.fireText;
        state.policeText = parsed.policeText;
        el('policeText').value = parsed.policeText;
        const updatedSec4 = (parsed.fireText ? 1 : 0) + (parsed.policeText ? 1 : 0);
        if (parsed.station) {
          state.station = parsed.station;
          el('stationName').value = parsed.station;
        }
        renderImportRefPanel(parsed);
        renderMetaAndPreview();
        el('importSource').textContent = `已导入：${file.name}（${parsed.format.toUpperCase()}，已提取第 4 节 ${updatedSec4}/2 项）`;
        showToast(`已读取 ${file.name}，第 4 节正文已同步`);
      } catch (err) {
        el('importSource').textContent = `导入失败：${err.message}`;
        showToast(`导入失败：${err.message}`);
      }
    });

    el('importRefBody').addEventListener('click', (e) => {
      const target = e.target.dataset.importRef;
      if (!target || !lastImportRef) return;
      if (target === 'highrisk' && lastImportRef.highRiskRefs.length) {
        state.highRisk = lastImportRef.highRiskRefs.map(parseHighRiskSentence);
        renderHighRiskList();
        showToast(`已将上月 ${state.highRisk.length} 条高风险作业带入 01 作为参考`);
      } else if (target === 'hazard' && lastImportRef.hazardRefs.length) {
        state.hazards = lastImportRef.hazardRefs.map(parseHazardSentence);
        renderHazardList();
        showToast(`已将上月 ${state.hazards.length} 条隐患治理带入 02 作为参考`);
      } else if (target === 'security' && lastImportRef.securityRefs.length) {
        state.security = [...lastImportRef.securityRefs];
        renderSecurityList();
        showToast(`已将上月 ${state.security.length} 条四防工作带入 03`);
      }
    });

    // JSON 草稿下载与恢复
    el('draftBtn').addEventListener('click', () => {
      const json = serializeDraft(
        state,
        {
          highrisk: el('rawHighRisk').value,
          hazard: el('rawHazard').value,
          security: el('rawSecurity').value,
        },
        {
          highrisk: el('aiOutputHighRisk').value,
          hazard: el('aiOutputHazard').value,
          security: el('aiOutputSecurity').value,
        }
      );
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${state.station.trim() || 'WKC3'}站${state.year}年${state.month}月QHSE月报草稿.json`;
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
        state.highRisk = restored.highRisk;
        state.hazardOverride = restored.hazardOverride;
        state.hazards = restored.hazards;
        state.includeIntro = restored.includeIntro;
        state.security = restored.security;
        state.fireText = restored.fireText;
        state.fireDrill = restored.fireDrill;
        state.policeText = restored.policeText;

        el('reportYear').value = state.year;
        el('reportMonth').value = state.month;
        el('stationName').value = state.station;
        el('includeFourDefenseIntro').checked = state.includeIntro;
        el('fireText').value = state.fireText;
        el('fireDrill').value = state.fireDrill;
        el('policeText').value = state.policeText;
        el('rawHighRisk').value = restored.rawNotes.highrisk;
        el('rawHazard').value = restored.rawNotes.hazard;
        el('rawSecurity').value = restored.rawNotes.security;
        el('aiOutputHighRisk').value = restored.aiOutputs.highrisk;
        el('aiOutputHazard').value = restored.aiOutputs.hazard;
        el('aiOutputSecurity').value = restored.aiOutputs.security;

        renderHighRiskList();
        renderHazardList();
        renderSecurityList();
        showToast(`已恢复草稿：${file.name}`);
      } catch (err) {
        showToast(`恢复草稿失败：${err.message}`);
      }
    });

    function applyParsedAi(sec, text) {
      const items = parseAiOutput(sec, text);
      if (!items.length) {
        showToast('未识别到有效条目，请确认结果框中包含整理后的正文');
        return false;
      }
      if (sec === 'highrisk') {
        state.highRisk = items;
        renderHighRiskList();
      } else if (sec === 'hazard') {
        state.hazards = items;
        renderHazardList();
      } else if (sec === 'security') {
        state.security = items;
        renderSecurityList();
      }
      showToast(`已确认应用并拆条填入 ${items.length} 条，请人工复核`);
      return true;
    }

    document.querySelectorAll('[data-prompt-unlock]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sec = btn.dataset.promptUnlock;
        const ta = el(aiMap[sec].prompt);
        ta.readOnly = !ta.readOnly;
        btn.textContent = ta.readOnly ? '✎ 解锁编辑' : '✓ 锁定编辑';
        if (!ta.readOnly) ta.focus();
      });
    });

    document.querySelectorAll('[data-prompt-save]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sec = btn.dataset.promptSave;
        try {
          saveLocalPrompts(buildScopedPromptsPayload(sec));
          const ta = el(aiMap[sec].prompt);
          ta.readOnly = true;
          const unlockBtn = document.querySelector(`[data-prompt-unlock="${sec}"]`);
          if (unlockBtn) unlockBtn.textContent = '✎ 解锁编辑';
          refreshPromptUi(sec);
          showToast('Prompt 模板已保存到本机');
        } catch (err) {
          showToast(err.message);
        }
      });
    });

    document.querySelectorAll('[data-prompt-reset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sec = btn.dataset.promptReset;
        resetLocalPrompt(sec);
        const ta = el(aiMap[sec].prompt);
        ta.readOnly = true;
        const unlockBtn = document.querySelector(`[data-prompt-unlock="${sec}"]`);
        if (unlockBtn) unlockBtn.textContent = '✎ 解锁编辑';
        refreshPromptUi(sec);
        showToast('已恢复该节默认 Prompt 模板');
      });
    });

    document.querySelectorAll('[data-prompt-sync]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const sec = btn.dataset.promptSync;
        btn.disabled = true;
        try {
          const res = await syncPromptsToGithub(buildScopedPromptsPayload(sec), { section: sec });
          const ta = el(aiMap[sec].prompt);
          ta.readOnly = true;
          const unlockBtn = document.querySelector(`[data-prompt-unlock="${sec}"]`);
          if (unlockBtn) unlockBtn.textContent = '✎ 解锁编辑';
          refreshPromptUi(sec);
          showToast(res.message);
        } catch (err) {
          showToast(err.message);
        } finally {
          btn.disabled = false;
        }
      });
    });

    document.querySelectorAll('[data-pat-save]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sec = btn.dataset.patSave;
        const inp = document.querySelector(`[data-pat-input="${sec}"]`);
        try {
          saveGithubPat(inp ? inp.value : '');
          document.querySelectorAll('[data-pat-input]').forEach((elInput) => {
            elInput.value = '';
          });
          refreshAllPatUi();
          showToast('GitHub Token 已保存到本机浏览器');
        } catch (err) {
          showToast(err.message);
        }
      });
    });

    document.querySelectorAll('[data-pat-clear]').forEach((btn) => {
      btn.addEventListener('click', () => {
        clearGithubPat();
        document.querySelectorAll('[data-pat-input]').forEach((elInput) => {
          elInput.value = '';
        });
        refreshAllPatUi();
        showToast('已清除本机 GitHub Token');
      });
    });

    document.querySelectorAll('[data-copy-prompt]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const sec = btn.dataset.copyPrompt;
        const raw = el(aiMap[sec].raw).value.trim();
        if (!raw) {
          showToast('请先把杂乱记录粘贴到“原始杂乱记录”');
          return;
        }
        if (
          !window.confirm(
            '外部免费网页版需要你手动粘贴并发送。请确认原始记录允许对外发送，是否复制完整 Prompt 与原始记录并打开网页版？'
          )
        ) {
          return;
        }
        const activePrompt = el(aiMap[sec].prompt).value.trim() || PROMPTS[sec];
        const payload = `${activePrompt}\n\n以下是待筛选整理的原始记录：\n${raw}`;
        let copied = copyTextFallback(payload);
        if (!copied && navigator.clipboard && navigator.clipboard.writeText) {
          try {
            await navigator.clipboard.writeText(payload);
            copied = true;
          } catch {
            copied = false;
          }
        }
        if (copied) {
          window.open('https://chatgpt.com/', '_blank', 'noopener,noreferrer');
          showToast('Prompt＋原始记录已复制，请在免费网页版直接粘贴发送');
        } else {
          showToast('自动复制被浏览器拦截，请检查剪贴板权限或手动复制 Prompt 与原始记录');
        }
      });
    });

    document.querySelectorAll('[data-paste-ai]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const sec = btn.dataset.pasteAi;
        const outputTa = el(aiMap[sec].output);
        try {
          if (!navigator.clipboard || !navigator.clipboard.readText) {
            throw new Error('浏览器未开放剪贴板读取');
          }
          const text = await navigator.clipboard.readText();
          if (!text.trim()) throw new Error('剪贴板没有文字');
          outputTa.value = text.trim();
          outputTa.focus();
          showToast('已粘贴到整理结果框，核对微调后点「确认应用」即可拆条');
        } catch {
          outputTa.focus();
          showToast('无法直接读取剪贴板，请在下方「整理后输出正文」框中按 ⌘V / Ctrl+V 粘贴');
        }
      });
    });

    document.querySelectorAll('[data-apply-ai]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sec = btn.dataset.applyAi;
        const ta = el(aiMap[sec].output);
        if (!ta.value.trim()) {
          showToast('请先在「整理后输出正文」框中粘贴或输入整理结果');
          return;
        }
        applyParsedAi(sec, ta.value);
      });
    });

    document.querySelectorAll('[data-clear-raw]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sec = btn.dataset.clearRaw;
        el(aiMap[sec].raw).value = '';
        el(aiMap[sec].output).value = '';
        showToast('已清空原始记录与结果框');
      });
    });

    // 01 高风险作业
    el('addHighRiskBtn').addEventListener('click', () => {
      state.highRisk.push({
        mode: 'single',
        startMonth: '',
        startDay: '',
        endMonth: '',
        endDay: '',
        partner: '',
        content: '',
        types: [],
        customType: '',
      });
      renderHighRiskList();
    });
    el('highRiskList').addEventListener('click', (e) => {
      const card = e.target.closest('[data-hr-idx]');
      if (!card) return;
      const idx = Number(card.dataset.hrIdx);
      if (e.target.dataset.hrDel !== undefined) {
        state.highRisk.splice(idx, 1);
        renderHighRiskList();
        return;
      }
      if (e.target.dataset.hrMode) {
        state.highRisk[idx].mode = e.target.dataset.hrMode;
        renderHighRiskList();
        return;
      }
      if (e.target.dataset.hrType) {
        const t = e.target.dataset.hrType;
        const arr = state.highRisk[idx].types;
        const pos = arr.indexOf(t);
        if (pos >= 0) arr.splice(pos, 1);
        else arr.push(t);
        renderHighRiskList();
      }
    });
    el('highRiskList').addEventListener('input', (e) => {
      const card = e.target.closest('[data-hr-idx]');
      if (!card || !e.target.dataset.hrField) return;
      const idx = Number(card.dataset.hrIdx);
      state.highRisk[idx][e.target.dataset.hrField] = e.target.value;
      card.querySelector('.sentence-preview').innerHTML = `<small>规范成句预览</small>${idx + 1}. ${esc(formatHighRiskLine(state.highRisk[idx], state.month))}`;
      renderMetaAndPreview();
    });

    // 02 隐患治理
    ['Found', 'Handled', 'Remain'].forEach((k) => {
      const inp = el(`stat${k}`);
      const key = k.toLowerCase();
      inp.addEventListener('input', (e) => {
        const val = e.target.value;
        state.hazardOverride[key] = val;
        renderMetaAndPreview();
        if (val === '') {
          const counts = getHazardCounts(state.hazards, state.hazardOverride);
          const autoVal = counts[`auto${k}`];
          inp.value = String(autoVal);
          inp.select();
        }
      });
      inp.addEventListener('blur', () => renderMetaAndPreview());
    });
    el('resetHazardStatsBtn').addEventListener('click', () => {
      state.hazardOverride = { found: '', handled: '', remain: '' };
      renderMetaAndPreview();
      showToast('已恢复自动统计');
    });
    el('addHazardBtn').addEventListener('click', () => {
      state.hazards.push({ day: '', problem: '', action: '' });
      renderHazardList();
    });
    el('hazardList').addEventListener('click', (e) => {
      const card = e.target.closest('[data-hz-idx]');
      if (!card) return;
      if (e.target.dataset.hzDel !== undefined) {
        state.hazards.splice(Number(card.dataset.hzIdx), 1);
        renderHazardList();
      }
    });
    el('hazardList').addEventListener('input', (e) => {
      const card = e.target.closest('[data-hz-idx]');
      if (!card || !e.target.dataset.hzField) return;
      const idx = Number(card.dataset.hzIdx);
      state.hazards[idx][e.target.dataset.hzField] = e.target.value;
      card.querySelector('.sentence-preview').innerHTML = `<small>规范成句预览</small>${idx + 1}. ${esc(formatHazardLine(state.hazards[idx], state.month))}`;
      renderMetaAndPreview();
    });

    // 03 四防与风险防控
    el('includeFourDefenseIntro').addEventListener('change', (e) => {
      state.includeIntro = e.target.checked;
      renderMetaAndPreview();
    });
    el('presetBar').addEventListener('click', (e) => {
      const btn = e.target.closest('.preset-btn');
      if (!btn) return;
      const text = btn.dataset.preset;
      const idx = state.security.findIndex((s) => s.trim() === text);
      if (idx >= 0) state.security.splice(idx, 1);
      else state.security.push(text);
      renderSecurityList();
    });
    el('addSecurityBtn').addEventListener('click', () => {
      state.security.push('');
      renderSecurityList();
    });
    el('securityList').addEventListener('click', (e) => {
      if (e.target.dataset.secDel !== undefined) {
        state.security.splice(Number(e.target.dataset.secDel), 1);
        renderSecurityList();
      }
    });
    el('securityList').addEventListener('input', (e) => {
      if (e.target.dataset.secText !== undefined) {
        state.security[Number(e.target.dataset.secText)] = e.target.value;
        renderMetaAndPreview();
      }
    });

    // 04 第 4 节
    el('toggleFireEditBtn').addEventListener('click', () => {
      const ta = el('fireText');
      ta.readOnly = !ta.readOnly;
      el('toggleFireEditBtn').textContent = ta.readOnly ? '✎ 解锁编辑默认正文' : '✓ 锁定正文';
      if (!ta.readOnly) ta.focus();
    });
    el('resetFireBtn').addEventListener('click', () => {
      state.fireText = DEFAULT_FIRE;
      el('fireText').value = DEFAULT_FIRE;
      renderMetaAndPreview();
      showToast('已恢复消防沟通默认正文');
    });
    el('fireText').addEventListener('input', (e) => {
      state.fireText = e.target.value;
      renderMetaAndPreview();
    });
    el('fireDrill').addEventListener('input', (e) => {
      state.fireDrill = e.target.value;
      renderMetaAndPreview();
    });

    el('togglePoliceEditBtn').addEventListener('click', () => {
      const ta = el('policeText');
      ta.readOnly = !ta.readOnly;
      el('togglePoliceEditBtn').textContent = ta.readOnly ? '✎ 解锁编辑默认正文' : '✓ 锁定正文';
      if (!ta.readOnly) ta.focus();
    });
    el('resetPoliceBtn').addEventListener('click', () => {
      state.policeText = DEFAULT_POLICE;
      el('policeText').value = DEFAULT_POLICE;
      renderMetaAndPreview();
      showToast('已恢复警察沟通默认正文');
    });
    el('policeText').addEventListener('input', (e) => {
      state.policeText = e.target.value;
      renderMetaAndPreview();
    });

    // 复制纯文本 & 导出高保真 Word
    el('copyPlainTextBtn').addEventListener('click', async () => {
      const text = buildPlainText(buildDocumentModel(state, initialNow.year));
      let copied = copyTextFallback(text);
      if (!copied && navigator.clipboard && navigator.clipboard.writeText) {
        try {
          await navigator.clipboard.writeText(text);
          copied = true;
        } catch {
          copied = false;
        }
      }
      showToast(copied ? '已复制全篇纯文本（无前置圆点），可直接粘贴进 Word' : '复制失败，请检查浏览器剪贴板权限');
    });

    async function handleExportDocx() {
      try {
        const doc = buildDocumentModel(state, initialNow.year);
        const bytes = await globalThis.QhseWord.buildDocxBuffer(doc);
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

    // 新建下一月报告
    el('newMonthBtn').addEventListener('click', () => {
      const hasContent =
        state.highRisk.length > 0 ||
        state.hazards.length > 0 ||
        state.security.length > 0 ||
        Boolean(state.fireDrill.trim()) ||
        Boolean(el('rawHighRisk').value.trim()) ||
        Boolean(el('rawHazard').value.trim()) ||
        Boolean(el('rawSecurity').value.trim()) ||
        Boolean(el('aiOutputHighRisk').value.trim()) ||
        Boolean(el('aiOutputHazard').value.trim()) ||
        Boolean(el('aiOutputSecurity').value.trim());
      if (
        hasContent &&
        !window.confirm('新建下一月报告将清空本月填写的 01–03 条目、原始记录、待确认结果与消防演练补充（保留站场名与第 4 节默认正文），请先下载草稿。是否继续？')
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
      state.highRisk = [];
      state.hazards = [];
      state.hazardOverride = { found: '', handled: '', remain: '' };
      state.security = [];
      state.fireDrill = '';
      lastImportRef = null;
      el('importRefPanel').hidden = true;
      el('importRefBody').innerHTML = '';
      el('importSource').textContent = '尚未选择上月 QHSE 月报';
      el('reportYear').value = state.year;
      el('reportMonth').value = state.month;
      el('fireDrill').value = '';
      el('rawHighRisk').value = '';
      el('rawHazard').value = '';
      el('rawSecurity').value = '';
      el('aiOutputHighRisk').value = '';
      el('aiOutputHazard').value = '';
      el('aiOutputSecurity').value = '';
      renderHighRiskList();
      renderHazardList();
      renderSecurityList();
      showToast(`已切换至 ${y} 年 ${m} 月`);
    });

    window.addEventListener('storage', (e) => {
      if (!e.key || e.key === STORAGE_KEY_PAT) refreshAllPatUi();
    });
    window.addEventListener('focus', refreshAllPatUi);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refreshAllPatUi();
    });

    syncClockToForm(false);
    renderSecurityList();
  }

  if (typeof document !== 'undefined' && document.getElementById('nav')) {
    initApp();
  }
})();
