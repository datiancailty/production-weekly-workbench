(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const core = globalThis.WeishuoCore;
  const word = globalThis.WeishuoWord;
  const fieldIds = {
    startMonth: 'startMonth', startDay: 'startDay', orgName: 'orgName', topic: 'topicInput',
    detail: 'detailInput', authorName: 'authorName', bylineMode: 'bylineMode', photoAuthor: 'photoAuthor',
  };
  const endings = [...$('endingGroup').querySelectorAll('[data-ending]')];
  const photos = [];
  const promptKey = 'pww:slot4:prompt';
  const patKey = 'pww:github:pat';
  let manual = false;
  let toastTimer;
  let renderedBase;

  function notify(message) {
    const t = $('toast');
    t.textContent = message;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 3500);
  }

  function node(tag, cls, text) {
    const element = document.createElement(tag);
    if (cls) element.className = cls;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function fields() {
    const values = Object.fromEntries(Object.entries(fieldIds).map(([key, id]) => [key, $(id).value]));
    values.ending = endings.find(button => button.classList.contains('selected'))?.dataset.ending ?? '';
    return values;
  }

  function selectEnding(ending) {
    endings.forEach(b => {
      b.classList.toggle('selected', b.dataset.ending === ending);
      b.setAttribute('aria-pressed', String(b.dataset.ending === ending));
    });
  }

  function photoList(base) {
    const files = photos.map(p => p.file);
    const names = core.photoNames(base, files);
    return files.map((file, i) => ({ file, name: names[i] }));
  }

  function renderMedia(base) {
    renderedBase = base;
    const list = photoList(base);
    const grid = $('photoGrid');
    grid.replaceChildren();
    if (!list.length) grid.append(node('p', 'photo-empty', '暂未选择照片，可点击或拖入 JPG、PNG、WebP。'));
    const tree = [node('span', 't-folder', `📁 ${base}/`)];
    list.forEach(({ file, name }, index) => {
      const card = node('div', 'photo-item');
      const thumb = node('div', 'photo-thumb');
      const img = node('img');
      img.alt = `现场照片 ${index + 1}`;
      img.src = photos[index].url;
      thumb.append(img);
      const meta = node('div', 'photo-meta');
      const foot = node('div', 'photo-foot');
      const del = node('button', 'skip-btn', '删除');
      del.type = 'button';
      del.dataset.delPhoto = String(index);
      del.setAttribute('aria-label', `删除照片 ${index + 1}`);
      foot.append(node('span', '', `原文件：${file.name}（${(file.size / 1048576).toFixed(2)} MB）`), del);
      meta.append(node('code', '', name), foot);
      card.append(thumb, meta);
      grid.append(card);
      tree.push('\n  ├── ', node('span', 't-img', `🖼️ ${name}`));
    });
    tree.push('\n  ├── ', node('span', 't-doc', `📄 ${base}.docx`), '\n  └── ', node('span', 't-zip', `📦 ${base}.zip`),
      node('span', 't-note', `（${list.length} 张原图 + Word）`));
    $('folderTree').replaceChildren(...tree);
    $('bundleProgress').value = list.length ? 1 : 0;
    $('badge-media').textContent = `${list.length} 张`;
    $('badge-export').textContent = `${list.length + 2} 项文件`;
    $('sidebarFiles').textContent = `${list.length + 2} 项`;
    $('bundleCountBadge').textContent = `共 ${list.length + 2} 项文件`;
  }

  function render() {
    const f = fields();
    const base = core.baseName(f);
    if (!manual) $('finalBody').value = core.composeBody(f);
    $('photoAuthorWrap').hidden = f.bylineMode !== 'split';
    $('exportPathHint').textContent = `目标文件夹：${base}/`;
    $('heroBaseName').textContent = base;
    $('wordPaper').replaceChildren(...$('finalBody').value.split('\n').map(line => node('p', 'doc-body', line)),
      node('p', 'doc-blank'), node('p', 'doc-byline', core.byline(f)));
    if (renderedBase !== base) renderMedia(base);
  }

  const pages = { compose: '稿件编写', media: '现场配图与打包', export: '预览与一键导出' };
  function switchPage(key) {
    document.querySelectorAll('.page').forEach(page => { page.hidden = page.id !== `page-${key}`; });
    document.querySelectorAll('[data-page]').forEach(btn => {
      btn.classList.toggle('selected', btn.dataset.page === key);
      if (btn.dataset.page === key) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
    $('crumb').textContent = pages[key];
    window.scrollTo(0, 0);
  }
  document.querySelectorAll('[data-page], [data-go]').forEach(btn => {
    btn.addEventListener('click', () => switchPage(btn.dataset.page || btn.dataset.go));
  });
  $('jumpExportBtn').addEventListener('click', () => switchPage('export'));

  function setToday() {
    const { startMonth, startDay } = core.today();
    $('startMonth').value = startMonth;
    $('startDay').value = startDay;
  }
  $('syncTodayBtn').addEventListener('click', () => {
    setToday(); render(); notify(`布哈拉今日：${$('startMonth').value}月${$('startDay').value}日`);
  });
  Object.values(fieldIds).forEach(id => $(id).addEventListener(id === 'bylineMode' ? 'change' : 'input', render));
  endings.forEach(b => b.addEventListener('click', () => {
    selectEnding(b.classList.contains('selected') ? '' : b.dataset.ending);
    render();
  }));
  $('finalBody').addEventListener('input', () => { manual = true; render(); });
  $('regenBodyBtn').addEventListener('click', () => { manual = false; render(); notify('已按字段重新生成正文'); });

  async function copy(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      notify(`已复制${label}`);
    } catch {
      const ta = node('textarea');
      ta.value = text;
      document.body.append(ta);
      ta.select();
      try { notify(document.execCommand('copy') ? `已复制${label}` : '浏览器未允许复制，请检查剪贴板权限'); }
      catch (error) { notify(`无法复制：${error.message}`); }
      finally { ta.remove(); }
    }
  }
  $('copyTextBtn').addEventListener('click', () => copy(`${$('finalBody').value}\n\n${core.byline(fields())}`, '正文与署名'));
  $('copyPromptBtn').addEventListener('click', () => copy(`${$('promptWeishuo').value}\n\n原始工作记录：\n${$('rawWorkInput').value}`, '完整 Prompt 与原始记录'));
  $('pasteAiBtn').addEventListener('click', async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) $('aiOutputBox').value = text;
      notify(text.trim() ? '已粘贴，核对后请确认应用' : '剪贴板没有文字');
    } catch { $('aiOutputBox').focus(); notify('无法读取剪贴板，请在整理结果框手动粘贴'); }
  });
  $('clearAiBtn').addEventListener('click', () => {
    $('rawWorkInput').value = ''; $('aiOutputBox').value = ''; notify('已清空两个缓冲框，成稿未改动');
  });
  $('applyAiBtn').addEventListener('click', () => {
    const input = $('aiOutputBox').value.trim();
    if (!input) return notify('请先粘贴整理结果');
    const result = core.parseAI(input, $('orgName').value);
    if (!result.topic && !result.body) return notify('未读到标题或正文，请检查整理结果');
    if (result.topic) $('topicInput').value = result.topic;
    if (result.startMonth && result.startDay) {
      $('startMonth').value = result.startMonth;
      $('startDay').value = result.startDay;
    }
    if (result.body) { manual = true; $('finalBody').value = result.body; }
    render(); notify('已应用整理结果，并更新预览');
  });

  function lockPrompt(lock) {
    $('promptWeishuo').readOnly = lock;
    $('togglePromptEditBtn').textContent = lock ? '✎ 解锁编辑' : '✓ 锁定编辑';
    if (!lock) $('promptWeishuo').focus();
  }
  function promptStatus(text, saved) {
    $('promptStatusBadge').textContent = text;
    $('promptStatusBadge').classList.toggle('ok', saved);
  }
  function tokenStatus() {
    $('githubPatStatus').textContent = (localStorage.getItem(patKey) ? '本机已保存 Token' : '尚未保存 Token') + '（同步目标：slots/guomai-weishuo/prompts.js @ main）';
  }
  function storageAction(action) {
    try { action(); }
    catch (error) { notify(`无法访问本机存储：${error.message}`); }
  }
  $('promptWeishuo').value = globalThis.WeishuoPrompts.weishuo;
  storageAction(() => {
    const saved = localStorage.getItem(promptKey);
    if (saved) { $('promptWeishuo').value = saved; promptStatus('已存本机', true); }
    tokenStatus();
  });
  $('promptWeishuo').addEventListener('input', () => promptStatus('未保存', false));
  $('togglePromptEditBtn').addEventListener('click', () => lockPrompt(!$('promptWeishuo').readOnly));
  $('savePromptLocalBtn').addEventListener('click', () => storageAction(() => {
    const text = $('promptWeishuo').value;
    if (!text.trim()) return notify('Prompt 模板不能为空');
    localStorage.setItem(promptKey, text); lockPrompt(true); promptStatus('已存本机', true); notify('已保存本机模板');
  }));
  $('resetPromptDefaultBtn').addEventListener('click', () => storageAction(() => {
    localStorage.removeItem(promptKey); $('promptWeishuo').value = globalThis.WeishuoPrompts.weishuo;
    lockPrompt(true); promptStatus('默认模板', false); notify('已恢复默认模板');
  }));
  $('saveGithubPatBtn').addEventListener('click', () => storageAction(() => {
    const token = $('githubPatInput').value.trim();
    if (!token) return notify('请先输入 Token');
    localStorage.setItem(patKey, token); $('githubPatInput').value = ''; tokenStatus(); notify('Token 已保存到本机');
  }));
  $('clearGithubPatBtn').addEventListener('click', () => storageAction(() => {
    localStorage.removeItem(patKey); $('githubPatInput').value = ''; tokenStatus(); notify('已清除本机 Token');
  }));
  $('syncPromptGithubBtn').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await core.syncPrompt($('promptWeishuo').value, localStorage.getItem(patKey) || '');
      notify('国脉微说模板已同步到 GitHub');
    } catch (error) { notify(`未能同步模板：${error.message}`); }
    finally { button.disabled = false; }
  });

  function releasePhotos() {
    photos.forEach(photo => URL.revokeObjectURL(photo.url));
    photos.length = 0;
    renderedBase = undefined;
  }
  function addFiles(files) {
    const accepted = Array.from(files).filter(core.acceptsPhoto);
    accepted.forEach(file => photos.push({ file, url: URL.createObjectURL(file) }));
    renderMedia(core.baseName(fields()));
    notify(accepted.length ? `已添加 ${accepted.length} 张照片${accepted.length < files.length ? '，已跳过不支持的文件' : ''}` : '请选择 JPG、PNG 或 WebP 照片');
  }
  $('photoInput').addEventListener('change', e => { addFiles(e.target.files); e.target.value = ''; });
  const zone = $('photoDropZone');
  let dragDepth = 0;
  zone.addEventListener('dragenter', e => { e.preventDefault(); dragDepth++; zone.classList.add('drag-over'); });
  zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('drag-over'); });
  zone.addEventListener('dragleave', e => { e.preventDefault(); if (--dragDepth <= 0) { dragDepth = 0; zone.classList.remove('drag-over'); } });
  zone.addEventListener('drop', e => {
    e.preventDefault(); dragDepth = 0; zone.classList.remove('drag-over'); addFiles(e.dataTransfer.files);
  });
  for (const type of ['dragover', 'drop']) window.addEventListener(type, e => e.preventDefault());
  $('photoGrid').addEventListener('click', e => {
    const del = e.target.closest('[data-del-photo]');
    if (!del) return;
    const [removed] = photos.splice(Number(del.dataset.delPhoto), 1);
    URL.revokeObjectURL(removed.url); renderMedia(core.baseName(fields()));
  });
  $('clearPhotosBtn').addEventListener('click', () => { releasePhotos(); renderMedia(core.baseName(fields())); notify('已清空全部照片'); });

  function download(name, data, type) {
    const url = URL.createObjectURL(new Blob([data], { type }));
    const a = node('a'); a.href = url; a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  $('draftBtn').addEventListener('click', () => {
    const f = fields();
    const draft = { type: 'pww:slot4:draft', version: 1, fields: f, bodyManual: manual,
      finalBody: $('finalBody').value, rawWorkInput: $('rawWorkInput').value, aiOutputBox: $('aiOutputBox').value };
    download(`${core.baseName(f)}.json`, JSON.stringify(draft, null, 2), 'application/json');
    notify('已下载文字草稿（不含照片）');
  });
  $('importDraftBtn').addEventListener('click', () => $('draftInput').click());
  $('draftInput').addEventListener('change', async e => {
    const [file] = e.target.files;
    e.target.value = '';
    if (!file) return;
    try {
      const draft = JSON.parse(await file.text());
      if (draft?.type !== 'pww:slot4:draft' || draft.version !== 1) throw new Error('不是受支持的国脉微说草稿');
      const f = draft.fields;
      if (!f || Object.keys(fieldIds).some(k => typeof f[k] !== 'string') || !['same', 'split'].includes(f.bylineMode) ||
          (f.ending !== '' && !endings.some(b => b.dataset.ending === f.ending)) || typeof draft.bodyManual !== 'boolean' ||
          ['finalBody', 'rawWorkInput', 'aiOutputBox'].some(k => typeof draft[k] !== 'string')) throw new Error('文字字段或正文状态不完整');
      Object.entries(fieldIds).forEach(([k, id]) => { $(id).value = f[k]; });
      selectEnding(f.ending); manual = draft.bodyManual;
      for (const id of ['finalBody', 'rawWorkInput', 'aiOutputBox']) $(id).value = draft[id];
      releasePhotos(); render(); switchPage('compose'); notify('已恢复文字草稿，现场照片请重新选择');
    } catch (error) { notify(`无法导入草稿：${error.message}`); }
  });
  $('newPostBtn').addEventListener('click', () => {
    for (const id of Object.values(fieldIds)) $(id).value = $(id).defaultValue || '';
    $('bylineMode').value = 'same'; $('rawWorkInput').value = ''; $('aiOutputBox').value = '';
    setToday(); selectEnding(''); manual = false; releasePhotos(); render(); switchPage('compose');
    notify('已新建稿件');
  });

  const exportButtons = ['topExportFolderBtn', 'exportFolderBtn', 'exportZipOnlyBtn', 'exportDocxOnlyBtn'];
  async function exportFiles(mode) {
    const f = fields();
    if (!core.cleanTopic(f.topic, f.orgName)) return notify('请先填写事件主题，避免导出 XXX作业 占位文件名');
    const base = core.baseName(f);
    const body = $('finalBody').value;
    const byline = core.byline(f);
    const list = photoList(base);
    if (!body.trim()) return notify('请先填写最终 Word 正文');
    if (!manual && (!['startMonth', 'startDay'].every(id => $(id).validity.valid) ||
        (f.startMonth && f.startDay && Number(f.startDay) > new Date(2000, Number(f.startMonth), 0).getDate()))) return notify('月份或日期无效，请在稿件编写页更正');
    exportButtons.forEach(id => { $(id).disabled = true; });
    try {
      if (mode === 'docx') {
        const bytes = await word.buildDocx(body, byline);
        download(`${base}.docx`, bytes, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      } else {
        // 文件夹选择必须保留点击带来的用户激活，先打开选择器，再异步打包。
        const parent = mode === 'folder' && typeof window.showDirectoryPicker === 'function'
          ? await window.showDirectoryPicker({ id: 'guomai-weishuo-export', mode: 'readwrite' }) : null;
        const bundle = await word.buildBundle(base, list, body, byline);
        if (parent) { await word.writeFolder(parent, base, bundle); notify(`已写入完整文件夹：${base}/`); return; }
        download(`${base}.zip`, mode === 'folder' ? await word.buildOuterZip(base, bundle) : bundle.innerZip, 'application/zip');
      }
      notify(mode === 'folder' ? '已下载完整文件夹 ZIP，解压即可使用' : '已生成下载文件');
    } catch (error) { notify(error.name === 'AbortError' ? '已取消导出' : `导出失败：${error.message}`); }
    finally { exportButtons.forEach(id => { $(id).disabled = false; }); }
  }
  $('exportFolderBtn').addEventListener('click', () => exportFiles('folder'));
  $('topExportFolderBtn').addEventListener('click', () => exportFiles('folder'));
  $('exportZipOnlyBtn').addEventListener('click', () => exportFiles('zip'));
  $('exportDocxOnlyBtn').addEventListener('click', () => exportFiles('docx'));

  setToday(); selectEnding(''); switchPage('compose'); render();
})();
