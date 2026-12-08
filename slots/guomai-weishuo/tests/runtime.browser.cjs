// 本地开发检查：无头 Chromium；GitHub 只接收测试拦截器生成的响应。
'use strict';
const assert = require('node:assert/strict');
const { test, before, after } = require('node:test');
const { createServer } = require('node:http');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const Zip = require('../vendor/jszip.min.js');

const root = path.resolve(__dirname, '../../..');
const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
  if (!file.startsWith(root + path.sep)) return res.writeHead(404).end();
  try {
    const bytes = await readFile(file);
    const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(file)];
    res.writeHead(200, { 'Content-Type': mime || 'application/octet-stream' }).end(bytes);
  } catch { res.writeHead(404).end(); }
});
const api = 'https://api.github.com/repos/datiancailty/production-weekly-workbench/contents/slots/guomai-weishuo/prompts.js';
const keys = ['weekly-report', 'qhse-monthly', 'wkc3-chronicle', 'guomai-weishuo'];
let origin, browser;
before(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  if (server.listening) await new Promise(resolve => server.close(resolve));
});

function browserCase(name, fn) {
  test(name, async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const errors = [], requests = [];
    let allowSync = false;
    await ctx.route(/^https?:/, async route => {
      const req = route.request();
      if (new URL(req.url()).origin === origin) return route.continue();
      if (allowSync && ((req.method() === 'GET' && req.url() === api + '?ref=main') ||
          (req.method() === 'PUT' && req.url() === api))) {
        requests.push({ method: req.method(), data: req.postDataJSON(), auth: req.headers().authorization });
        return route.fulfill({ json: req.method() === 'GET' ? { sha: 'mock-file-version' } : { content: {} } });
      }
      errors.push(`意外外部请求：${req.method()} ${req.url()}`); return route.abort();
    });
    try {
      const page = await ctx.newPage();
      page.setDefaultTimeout(6000);
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
      page.on('response', r => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
      await page.goto(origin + '/#guomai-weishuo?v=0.4.0');
      const frame = page.frame({ url: /slots\/guomai-weishuo\// });
      assert.ok(frame);
      await fn({ page, frame, ctx, requests, allowSync: () => { allowSync = true; } });
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
}

async function download(page, button) {
  const ready = page.waitForEvent('download');
  await button.click();
  const file = await ready;
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) };
}

browserCase('四槽常驻、文字草稿往返与 AI 缓冲区隔离', async ({ page, frame }) => {
  assert.match(await page.title(), /国脉微说/);
  const residents = await page.evaluateHandle(() => [...document.querySelectorAll('iframe[data-slot-frame]')]
    .map(frame => ({ frame, doc: frame.contentDocument, src: frame.src })));
  assert.deepEqual(await residents.evaluate(rows => rows.map(r => r.frame.dataset.slotFrame)), keys);
  async function checkResidents(active) {
    assert.equal(await page.locator('iframe:visible').getAttribute('data-slot-frame'), active);
    assert.ok(await residents.evaluate(rows => rows.every(({ frame, doc, src }) =>
      frame.isConnected && frame.contentDocument === doc && frame.src === src)));
  }
  for (const key of keys) {
    await page.locator(`[data-slot="${key}"]`).click();
    await checkResidents(key);
    const f = page.frame({ url: new RegExp('slots/' + key + '/') });
    await f.locator(key === keys[3] ? '#orgName' : '#stationName').fill('合成单位' + key);
  }
  for (const key of keys) {
    await page.locator(`[data-slot="${key}"]`).click();
    await checkResidents(key);
    assert.equal(await page.frame({ url: new RegExp('slots/' + key + '/') })
      .locator(key === keys[3] ? '#orgName' : '#stationName').inputValue(), '合成单位' + key);
  }
  await residents.dispose();
  const f = id => frame.locator('#' + id);
  await f('topicInput').fill('合成验证工作');
  await f('bylineMode').selectOption('split'); await f('authorName').fill('甲'); await f('photoAuthor').fill('乙');
  await f('rawWorkInput').fill('原始合成备忘');
  const original = await f('finalBody').inputValue();
  const manual = '仅供开发的合成正文<&>。';
  await f('aiOutputBox').fill(`**Word 文档名称：**国脉微说--合成单位guomai-weishuo开展整理作业.docx\n**正文：**${manual}`);
  assert.equal(await f('finalBody').inputValue(), original);
  assert.doesNotMatch(await f('wordPaper').innerText(), /合成备忘/);
  await f('applyAiBtn').click();
  assert.equal(await f('topicInput').inputValue(), '整理作业');
  assert.equal(await f('finalBody').inputValue(), manual);
  await f('detailInput').fill('合成措施');
  assert.equal(await f('finalBody').inputValue(), manual);
  await f('clearAiBtn').click();
  assert.equal(await f('aiOutputBox').inputValue(), ''); assert.equal(await f('rawWorkInput').inputValue(), '');
  assert.equal(await f('finalBody').inputValue(), manual);
  await frame.evaluate(() => localStorage.setItem('pww:github:pat', 'SYNTHETIC-TEST-ONLY'));
  const draft = await download(page, f('draftBtn'));
  const text = draft.bytes.toString('utf8');
  assert.doesNotMatch(text, /SYNTHETIC-TEST-ONLY|blob:|data:image|promptWeishuo/);
  assert.equal(JSON.parse(text).bodyManual, true);
  await f('newPostBtn').click();
  assert.notEqual(await f('finalBody').inputValue(), manual);
  await f('draftInput').setInputFiles({ name: 'draft.json', mimeType: 'application/json', buffer: draft.bytes });
  await frame.waitForFunction(expected => document.getElementById('finalBody').value === expected, manual);
  await f('jumpExportBtn').click();
  assert.deepEqual(await f('wordPaper').locator('p').allTextContents(), [manual, '', '文/甲 图/乙']);
  await frame.locator('[data-page="compose"]').click();
  await f('regenBodyBtn').click(); assert.match(await f('finalBody').inputValue(), /合成措施/);
});

browserCase('规范结语初始及新建未选、互斥与取消，草稿往返恢复原选择和正文', async ({ page, frame }) => {
  const f = id => frame.locator('#' + id);
  const group = frame.getByRole('group', { name: '规范结语（选填，点击选中/再次点击取消）', exact: true });
  const buttons = group.getByRole('button');
  const endings = ['确保机组安全平稳运行。', '确保站场设备安全平稳运行。'];
  async function checkSelection(index) {
    assert.deepEqual(await buttons.evaluateAll(bs => bs.map(b => [b.classList.contains('selected'), b.getAttribute('aria-pressed')])),
      endings.map((_, i) => [i === index, String(i === index)]));
  }
  await checkSelection(-1);
  await f('topicInput').fill('清理工作');
  const stem = `${await f('startMonth').inputValue()}月${await f('startDay').inputValue()}日，中乌管道公司WKC3站顺利开展清理工作`;
  assert.equal(await f('finalBody').inputValue(), stem + '。');
  for (const [index, selected] of [[0, 0], [1, 1], [1, -1]]) {
    await buttons.nth(index).click();
    await checkSelection(selected);
    const ending = endings[selected] ?? '';
    const body = stem + (ending ? '，' + ending : '。');
    assert.equal(await f('finalBody').inputValue(), body);
    const draft = await download(page, f('draftBtn'));
    const saved = JSON.parse(draft.bytes);
    assert.equal(saved.fields.ending, ending);
    await buttons.nth(0).click(); // 改变当前选择，确保断言检查的是草稿恢复后的状态。
    await f('draftInput').setInputFiles({ name: 'draft.json', mimeType: 'application/json', buffer: draft.bytes });
    await frame.waitForFunction(() => document.getElementById('toast').textContent.includes('已恢复文字草稿'));
    await checkSelection(selected);
    assert.equal(await f('finalBody').inputValue(), body);
    if (!ending) {
      saved.fields.ending = '非规范结语。';
      await f('draftInput').setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(saved)) });
      await frame.waitForFunction(() => document.getElementById('toast').textContent.startsWith('无法导入草稿'));
      await checkSelection(-1);
      assert.equal(await f('finalBody').inputValue(), body);
    }
  }
  await buttons.nth(0).click();
  await f('newPostBtn').click();
  await checkSelection(-1);
  assert.match(await f('finalBody').inputValue(), /开展XXX作业。$/);
});

browserCase('粘贴纯正文不改成稿，确认后回填主题、基名和具体月日', async ({ frame }) => {
  const f = id => frame.locator('#' + id);
  const org = '中乌管道公司WKC3站';
  const topic = '全站户外仪表、电动阀、接线箱积雪清理工作';
  for (const verb of ['顺利进行', '顺利开展', '顺利完成']) {
    await f('newPostBtn').click();
    await f('startMonth').fill('1'); await f('startDay').fill('2');
    const original = await f('finalBody').inputValue();
    const body = `12月14日，${org}${verb}${topic}，为站场长期安全平稳运行筑牢了基础。`;
    await f('aiOutputBox').fill(body);
    assert.equal(await f('finalBody').inputValue(), original);
    assert.equal(await f('topicInput').inputValue(), '');
    assert.equal(await f('startMonth').inputValue(), '1'); assert.equal(await f('startDay').inputValue(), '2');
    await f('applyAiBtn').click();
    assert.equal(await f('topicInput').inputValue(), topic);
    assert.equal(await f('heroBaseName').textContent(), `国脉微说--${org}开展${topic}`);
    assert.equal(await f('startMonth').inputValue(), '12'); assert.equal(await f('startDay').inputValue(), '14');
    assert.equal(await f('finalBody').inputValue(), body);
  }
  await f('aiOutputBox').fill('正文：XX月XX日，演示工作。'); await f('applyAiBtn').click();
  assert.equal(await f('startMonth').inputValue(), '12'); assert.equal(await f('startDay').inputValue(), '14');
});

browserCase('主题为空或清洗后为空，Word、ZIP 和文件夹均在导出前提示', async ({ page, frame }) => {
  const f = id => frame.locator('#' + id);
  const downloads = [];
  page.on('download', d => downloads.push(d.suggestedFilename()));
  await frame.evaluate(() => {
    window.showDirectoryPicker = () => { throw new Error('空主题不应打开目录选择器'); };
  });
  for (const topic of ['', '国脉微说--中乌管道公司WKC3站开展。']) {
    for (const id of ['exportDocxOnlyBtn', 'exportZipOnlyBtn', 'exportFolderBtn']) {
      await frame.locator('[data-page="compose"]').click();
      await f('topicInput').fill(topic);
      await f('regenBodyBtn').click();
      if (topic) await f('finalBody').fill('手改的正文。');
      await f('jumpExportBtn').click();
      await f(id).click();
      await frame.waitForFunction(() => !document.getElementById('exportDocxOnlyBtn').disabled);
      assert.equal(await f('toast').textContent(), '请先填写事件主题，避免导出 XXX作业 占位文件名');
    }
  }
  assert.deepEqual(downloads, []);
});

browserCase('模板与剪贴板、手动同步的请求边界', async ({ page, frame, ctx, requests, allowSync }) => {
  const f = id => frame.locator('#' + id);
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  await frame.locator('.prompt-panel > summary').click();
  const original = await f('promptWeishuo').inputValue();
  assert.equal(await f('promptWeishuo').getAttribute('readonly'), '');
  const custom = '合成模板🌱\n行二';
  await f('togglePromptEditBtn').click(); await f('promptWeishuo').fill(custom); await f('savePromptLocalBtn').click();
  await frame.locator('.github-sync-panel > summary').click();
  await f('githubPatInput').fill('MOCK-PAT'); await f('saveGithubPatBtn').click();
  assert.equal(await f('githubPatInput').inputValue(), '');
  await page.reload();
  const g = page.frame({ url: /slots\/guomai-weishuo\// });
  const e = id => g.locator('#' + id);
  assert.equal(await e('promptWeishuo').inputValue(), custom);
  await e('rawWorkInput').fill('测试记录-不出站'); await e('copyPromptBtn').click();
  assert.equal(await g.evaluate(() => navigator.clipboard.readText()), custom + '\n\n原始工作记录：\n测试记录-不出站');
  await g.evaluate(() => navigator.clipboard.writeText('测试整理结果'));
  await e('pasteAiBtn').click();
  await g.waitForFunction(() => document.getElementById('aiOutputBox').value === '测试整理结果');
  assert.doesNotMatch(await e('finalBody').inputValue(), /测试整理结果/);
  await g.locator('.prompt-panel > summary').click();
  assert.deepEqual(requests, []); allowSync(); await e('syncPromptGithubBtn').click();
  await g.waitForFunction(() => document.getElementById('toast').textContent.includes('已同步到 GitHub'));
  assert.deepEqual(requests.map(r => r.method), ['GET','PUT']);
  const put = requests[1]; assert.equal(put.auth, 'Bearer MOCK-PAT');
  assert.equal(put.data.sha, 'mock-file-version'); assert.equal(put.data.branch, 'main');
  const source = Buffer.from(put.data.content, 'base64').toString('utf8');
  assert.ok(source.includes(JSON.stringify(custom))); assert.doesNotMatch(source, /MOCK-PAT|不出站|测试整理结果/);
  await e('resetPromptDefaultBtn').click(); assert.equal(await e('promptWeishuo').inputValue(), original);
  await g.locator('.github-sync-panel > summary').click(); await e('clearGithubPatBtn').click();
  assert.deepEqual(await g.evaluate(() => ['pww:github:pat','pww:slot4:prompt'].map(k => localStorage.getItem(k))), [null,null]);
});

browserCase('合成照片多选与拖放、A4 版心、下载与文件夹写入/取消', async ({ page, frame, ctx }) => {
  const f = id => frame.locator('#' + id);
  await f('orgName').fill('合成单位'); await f('topicInput').fill('图文演示工作'); await f('authorName').fill('丙');
  const body = '合成正文第一段。\n合成正文第二段。'; await f('finalBody').fill(body);
  const base = '国脉微说--合成单位开展图文演示工作';
  await frame.locator('[data-page="media"]').click();
  // 用浏览器现场合成 1px 位图，测试原始字节，无现场素材。
  const images = await frame.evaluate(() => {
    const c = document.createElement('canvas'); c.width = c.height = 1;
    return ['image/png','image/webp','image/jpeg'].map(m => c.toDataURL(m).split(',')[1]);
  });
  await f('photoInput').setInputFiles([
    { name: '甲.PNG', mimeType: 'image/png', buffer: Buffer.from(images[0], 'base64') },
    { name: '丙.JpEg', mimeType: 'image/jpeg', buffer: Buffer.from(images[2], 'base64') },
  ]);
  assert.deepEqual(await frame.locator('#photoGrid code').allTextContents(), [base+'(1).PNG',base+'(2).JpEg']);
  await frame.locator('[data-del-photo="1"]').click();
  assert.equal(await frame.locator('#photoGrid code').textContent(), base + '.PNG');
  assert.deepEqual(await frame.evaluate(b64 => {
    const zone = document.getElementById('photoDropZone');
    const dt = new DataTransfer(); dt.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], '乙.webp', {type:'image/webp'}));
    const send = (to, type) => !to.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:dt}));
    send(zone,'dragenter'); send(zone,'dragover'); const hover = zone.classList.contains('drag-over');
    send(zone,'dragleave'); const left = !zone.classList.contains('drag-over'); send(zone,'dragenter'); send(zone,'drop');
    return [hover,left,!zone.classList.contains('drag-over'),send(document.body,'dragover'),send(document.body,'drop')];
  }, images[1]), [true,true,true,true,true]);
  const names = [`${base}(1).PNG`,`${base}(2).webp`,`${base}.docx`];
  assert.deepEqual(await frame.locator('#photoGrid code').allTextContents(), names.slice(0,2));
  assert.match(await f('folderTree').textContent(), /2 张原图/);
  await f('jumpExportBtn').click();
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  await f('copyTextBtn').click(); assert.equal(await frame.evaluate(() => navigator.clipboard.readText()), body + '\n\n文/图/丙');
  assert.deepEqual(await f('wordPaper').locator(':scope > p').allTextContents(), [...body.split('\n'), '', '文/图/丙']);
  const px = pt => pt * 96 / 72;
  function closePx(actual, expected, label) {
    assert.ok(Math.abs(actual - expected) < 0.1, `${label}：${actual}px，应为 ${expected}px`);
  }
  for (const width of [1440,390]) {
    await page.setViewportSize({ width, height: 900 });
    const layout = await f('wordPaper').evaluate(paper => {
      const css = getComputedStyle(paper);
      const body = getComputedStyle(paper.querySelector('.doc-body'));
      const byline = getComputedStyle(paper.querySelector('.doc-byline'));
      return {
        contentWidth: paper.getBoundingClientRect().width - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight),
        fits: innerWidth >= document.documentElement.scrollWidth,
        fonts: body.fontFamily.split(',').map(name => name.trim().replace(/^"|"$/g, '')),
        size: parseFloat(body.fontSize), line: parseFloat(body.lineHeight),
        align: [body.textAlign, byline.textAlign], indent: [parseFloat(body.textIndent), parseFloat(byline.textIndent)],
        roles: [...paper.children].map(p => p.className),
        blankHeight: paper.querySelector('.doc-blank').getBoundingClientRect().height,
      };
    });
    assert.ok(layout.fits, `视口溢出 ${width}`);
    closePx(layout.contentWidth, px((11906 - 3600) / 20), '正文宽');
    assert.deepEqual(layout.fonts, ['Calibri', 'Songti SC', 'SimSun', '宋体', 'serif']);
    closePx(layout.size, px(14), '字号'); closePx(layout.line, px(31.2), '行高');
    assert.deepEqual(layout.align, ['justify', 'right']);
    closePx(layout.indent[0], px(28), '正文首行缩进'); assert.equal(layout.indent[1], 0);
    assert.deepEqual(layout.roles, ['doc-body', 'doc-body', 'doc-blank', 'doc-byline']);
    closePx(layout.blankHeight, px(31.2), '署名前空段高度');
  }
  await page.setViewportSize({width:1440,height:900});
  const doc = await download(page, f('exportDocxOnlyBtn')); assert.equal(doc.name, `${base}.docx`);
  const xml = await (await Zip.loadAsync(doc.bytes)).file('word/document.xml').async('string');
  for (const text of [...body.split('\n'),'文/图/丙']) assert.ok(xml.includes(text));
  const inside = await download(page, f('exportZipOnlyBtn')); assert.equal(inside.name, `${base}.zip`);
  async function checkInner(bytes) {
    const zip = await Zip.loadAsync(bytes, { checkCRC32:true });
    assert.deepEqual(Object.keys(zip.files).sort(), names.slice().sort());
    for (let i=0;i<2;i++) assert.deepEqual(await zip.file(names[i]).async('nodebuffer'), Buffer.from(images[i],'base64'));
  }
  await checkInner(inside.bytes);
  await frame.evaluate(() => { window.showDirectoryPicker = () => { throw new DOMException('测试取消','AbortError'); }; });
  await f('exportFolderBtn').click(); assert.equal(await f('toast').textContent(),'已取消导出');
  // 选择器在无头环境中不可交互，改返回浏览器真实 OPFS 根句柄，检查写入结果。
  await frame.evaluate(() => {
    window.showDirectoryPicker = options => {
      window.exportPickerOptions = options;
      return navigator.storage.getDirectory();
    };
  });
  await f('topExportFolderBtn').click();
  await frame.waitForFunction(() => document.getElementById('toast').textContent.includes('已写入完整文件夹'));
  assert.deepEqual(await frame.evaluate(() => window.exportPickerOptions), { id: 'guomai-weishuo-export', mode: 'readwrite' });
  const files = await frame.evaluate(async base => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(base);
    const names = []; for await (const name of dir.keys()) names.push(name);
    const bytes = await (await (await dir.getFileHandle(base + '.zip')).getFile()).arrayBuffer();
    return { names, bytes: Array.from(new Uint8Array(bytes)) };
  },base);
  assert.deepEqual(files.names.sort(), [...names,`${base}.zip`].sort()); await checkInner(Buffer.from(files.bytes));
  await frame.evaluate(() => { window.showDirectoryPicker = undefined; });
  const outer = await download(page, f('exportFolderBtn')); assert.equal(outer.name, `${base}.zip`);
  const archive = await Zip.loadAsync(outer.bytes, {checkCRC32:true});
  const prefix = base + '/';
  assert.deepEqual(Object.keys(archive.files).sort(), [prefix,...files.names.map(name => prefix+name)].sort());
  await checkInner(await archive.file(prefix+base+'.zip').async('nodebuffer'));
  await frame.locator('[data-page="media"]').click();
  const urls = await frame.locator('#photoGrid img').evaluateAll(imgs => {
    const revoke = URL.revokeObjectURL.bind(URL); window.revokedPhotos = [];
    URL.revokeObjectURL = url => { window.revokedPhotos.push(url); revoke(url); };
    return imgs.map(img => img.src);
  });
  await frame.locator('[data-del-photo="0"]').click(); assert.equal(await frame.locator('#photoGrid code').textContent(), base+'.webp');
  await f('clearPhotosBtn').click(); assert.deepEqual(await frame.evaluate(() => window.revokedPhotos),urls);
});
