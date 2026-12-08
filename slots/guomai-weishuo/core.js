(() => {
  'use strict';

  const DEFAULT_ORG = '中乌管道公司WKC3站';
  const PREFIX = '国脉微说--';
  const ENDINGS = ['确保机组安全平稳运行。', '确保站场设备安全平稳运行。'];
  const CONTENTS_URL =
    'https://api.github.com/repos/datiancailty/production-weekly-workbench/contents/slots/guomai-weishuo/prompts.js';
  const localDate = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tashkent', month: 'numeric', day: 'numeric',
  });

  function today(date = new Date()) {
    const parts = localDate.formatToParts(date);
    return {
      startMonth: parts.find(p => p.type === 'month').value,
      startDay: parts.find(p => p.type === 'day').value,
    };
  }

  const dateStamp = /(?:(?:\d{4}年\s*)?(\d{1,2}|X{1,2})月\s*(\d{1,2}|X{1,2})日(?:\s*[-—–~～至到]\s*(?:(?:\d{1,2}|X{1,2})月)?(?:\d{1,2}|X{1,2})日)?|\d{4}[-/.](\d{1,2})[-/.](\d{1,2})(?!\d))/i;
  const leadingDate = new RegExp(`^${dateStamp.source}[\\s，,、：:]*`, 'i');
  const titleTail = /(?:[。，、；：！？.,;:!?\s]|[（(]已发[）)]|_副本|\.docx?)+$/i;
  const fileSafe = text => text.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_');

  function cleanTopic(raw = '', org = '') {
    let text = raw.trim().replace(titleTail, '');
    const unit = org.trim() || DEFAULT_ORG;
    const prefixes = [PREFIX, unit, fileSafe(unit), DEFAULT_ORG, '顺利', '开展'];
    while (text) {
      const prefix = prefixes.find(s => text.startsWith(s));
      const rest = prefix ? text.slice(prefix.length) : text.replace(leadingDate, '');
      if (rest === text) break;
      text = rest.trimStart();
    }
    return text;
  }

  function orgAndTopic({ orgName = '', topic = '' }) {
    const org = orgName.trim() || DEFAULT_ORG;
    return [org, cleanTopic(topic, org) || 'XXX作业'];
  }

  function baseName(fields = {}) {
    const [org, topic] = orgAndTopic(fields);
    return fileSafe(`${PREFIX}${org}开展${topic}`);
  }

  function composeBody(fields = {}) {
    const [org, topic] = orgAndTopic(fields);
    const month = fields.startMonth?.trim() || 'X';
    const day = fields.startDay?.trim() || 'X';
    const detail = (fields.detail || '').trim().replace(/[。，、；：！？.,;:!?\s]+$/, '');
    const ending = ENDINGS.includes(fields.ending) ? `，${fields.ending}` : '。';
    return `${month}月${day}日，${org}顺利开展${topic}${detail ? `，${detail}` : ''}${ending}`;
  }

  function byline(fields = {}) {
    const writer = fields.authorName?.trim() || 'XXX';
    return fields.bylineMode === 'split'
      ? `文/${writer} 图/${fields.photoAuthor?.trim() || 'XXX'}`
      : `文/图/${writer}`;
  }

  function parseAI(text = '', org = '') {
    const plain = text.replace(/\r\n?/g, '\n')
      .replace(/\*\*([^\n]+?)\*\*|__([^\n]+?)__/g, (_, a, b) => a ?? b).trim();
    const sections = { folder: [], word: [], body: [] };
    let section = '';
    for (const line of plain.split('\n')) {
      const label = line.match(/^\s*(?:\d+[.、)）]|[-*•]|#+)?\s*(文件夹名称|Word\s*文档名称|正文)\s*[:：]\s*(.*)$/i);
      if (label) {
        section = label[1] === '正文' ? 'body' : label[1] === '文件夹名称' ? 'folder' : 'word';
        sections[section].push(label[2]);
      } else if (section) {
        sections[section].push(line);
      }
    }
    const firstTitle = lines => cleanTopic(lines.find(line => line.trim()) || '', org);
    const body = section ? sections.body.join('\n').trim() : plain;
    const firstSentence = body.split(/[。；]/, 1)[0];
    const date = firstSentence.match(dateStamp);
    const month = Number(date?.[1] ?? date?.[3]);
    const day = Number(date?.[2] ?? date?.[4]);
    const dated = month >= 1 && month <= 12 && day >= 1 && day <= new Date(2000, month, 0).getDate();
    let topic = firstTitle(sections.folder) || firstTitle(sections.word);
    if (!topic) {
      const clause = firstSentence.replace(leadingDate, '').split('，', 1)[0];
      const unit = [org.trim(), DEFAULT_ORG].sort((a, b) => b.length - a.length).find(s => clause.startsWith(s));
      topic = clause.slice(unit?.length ?? 0).trim().replace(/^(?:(?:顺利|独立|开展|进行了?|完成了?)\s*)+/, '');
    }
    return {
      topic, body, startMonth: dated ? String(month) : '', startDay: dated ? String(day) : '',
    };
  }

  function photoExtension(file) {
    return /\.(jpe?g|png|webp)$/i.exec(file?.name)?.[1];
  }

  function acceptsPhoto(file) {
    return Boolean(photoExtension(file));
  }

  function photoNames(base, files) {
    const extensions = Array.from(files, photoExtension).filter(Boolean);
    return extensions.map((ext, i) => `${base}${extensions.length > 1 ? `(${i + 1})` : ''}.${ext}`);
  }

  function httpFailure(status) {
    const reason = {
      401: 'PAT 无效或已过期',
      403: '请检查仓库 Contents 写权限或请求限额',
      404: '仓库或分支不存在，或 PAT 无权访问',
      409: '远端版本冲突，请重新同步',
      422: '写入未通过校验，请检查分支权限或重新读取远端版本',
    }[status] || 'GitHub 请求未成功';
    return new Error(`同步失败（HTTP ${status}）：${reason}`);
  }

  async function syncPrompt(prompt, pat, fetchFn = fetch) {
    if (typeof prompt !== 'string' || !prompt.trim()) throw new Error('Prompt 模板必须为非空字符串');
    if (typeof pat !== 'string' || !pat.trim()) throw new Error('请先填写 GitHub PAT');
    const headers = { Accept: 'application/vnd.github+json', Authorization: `Bearer ${pat.trim()}` };
    async function request(url, options) {
      let response;
      try {
        response = await fetchFn(url, {
          redirect: 'manual', credentials: 'omit', referrerPolicy: 'no-referrer', ...options,
        });
      } catch {
        throw new Error(`同步失败（${options.method}）：无法连接 GitHub，请检查网络`);
      }
      if (response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400)) {
        throw new Error('GitHub 请求被重定向，已中止同步');
      }
      return response;
    }

    const meta = await request(`${CONTENTS_URL}?ref=main`, { method: 'GET', headers });
    let sha;
    if (meta.status !== 404) {
      if (!meta.ok) throw httpFailure(meta.status);
      try {
        sha = (await meta.json())?.sha;
      } catch {
        throw new Error('无法解析 GitHub 文件元数据（JSON）');
      }
      if (typeof sha !== 'string' || !sha.trim()) throw new Error('GitHub 未返回有效的文件 SHA');
    }

    const source = `globalThis.WeishuoPrompts = Object.freeze({ weishuo: ${JSON.stringify(prompt)} });\n`
      + 'if (typeof module !== "undefined" && module.exports) module.exports = globalThis.WeishuoPrompts;\n';
    let binary = '';
    for (const byte of new TextEncoder().encode(source)) binary += String.fromCharCode(byte);
    // JSON.stringify 在首次创建时省略 undefined 的 sha；已有文件必须携带 GET 的版本。
    const body = JSON.stringify({
      message: 'chore(guomai-weishuo): sync prompt template', branch: 'main', sha, content: btoa(binary),
    });
    const write = await request(CONTENTS_URL, {
      method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' }, body,
    });
    if (!write.ok) throw httpFailure(write.status);
    return { ok: true, message: 'Prompt 已同步至 GitHub main' };
  }

  const core = Object.freeze({
    today, cleanTopic, baseName, composeBody, byline, parseAI, acceptsPhoto, photoNames, syncPrompt,
  });
  globalThis.WeishuoCore = core;
  if (typeof module !== 'undefined' && module.exports) module.exports = core;
})();
