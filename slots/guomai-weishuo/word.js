/* 浏览器先加载本槽 vendor/jszip.min.js；Node 直接加载本文件。 */
(() => {
  'use strict';

  const commonJS = typeof module !== 'undefined' && module.exports;
  const Zip = commonJS ? require('./vendor/jszip.min.js') : globalThis.JSZip;
  const xmlHead = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const schemas = 'http://schemas.openxmlformats.org/';
  const runProps = '<w:rPr><w:rFonts w:hint="eastAsia" w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="宋体" w:cs="Times New Roman"/>' +
    '<w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr>';

  function escapeText(text) {
    return text.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }

  function paragraph(text, alignment) {
    const ind = alignment === 'both' ? '<w:ind w:firstLine="560" w:firstLineChars="200"/>' : '<w:ind w:firstLine="0"/>';
    const pPr = `<w:pPr><w:spacing w:before="0" w:after="0"/>${ind}<w:jc w:val="${alignment}"/>${runProps}</w:pPr>`;
    const content = text.split('\t').map(s => `<w:t xml:space="preserve">${escapeText(s)}</w:t>`).join('<w:tab/>');
    return `<w:p>${pPr}${text ? `<w:r>${runProps}${content}</w:r>` : ''}</w:p>`;
  }

  async function buildDocx(body, byline) {
    if (!Zip) throw new Error('本槽的 JSZip 未加载，无法导出。');
    const lines = s => s.split(/\r\n|\n|\r/);
    const document = xmlHead + `<w:document xmlns:w="${schemas}wordprocessingml/2006/main"><w:body>` +
      lines(body).map(s => paragraph(s, 'both')).join('') + paragraph('', 'left') +
      lines(byline).map(s => paragraph(s, 'right')).join('') +
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>' +
      '<w:pgMar w:top="1440" w:right="1800" w:bottom="1440" w:left="1800" w:header="851" w:footer="992" w:gutter="0"/>' +
      '<w:cols w:space="425" w:num="1"/><w:docGrid w:type="lines" w:linePitch="312" w:charSpace="0"/>' +
      '</w:sectPr></w:body></w:document>';

    const zip = new Zip();
    zip.file('[Content_Types].xml', xmlHead + `<Types xmlns="${schemas}package/2006/content-types">` +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
    zip.file('_rels/.rels', xmlHead + `<Relationships xmlns="${schemas}package/2006/relationships">` +
      `<Relationship Id="rId1" Type="${schemas}officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
    zip.file('word/document.xml', document);
    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  }

  function checkNames(base, names) {
    for (const name of [base, ...names]) {
      if (typeof name !== 'string' || !name || name === '.' || name === '..' || /[\\/\x00-\x1f]/.test(name)) {
        throw new Error(`导出名称必须是单个文件名：${name}`);
      }
    }
    const seen = new Set();
    for (const name of names) {
      const key = name.normalize('NFC').toLowerCase();
      if (seen.has(key)) throw new Error(`导出文件重名：${name}`);
      seen.add(key);
    }
  }

  async function buildBundle(base, photos, body, byline) {
    const docName = `${base}.docx`;
    checkNames(base, [...photos.map(p => p.name), docName, `${base}.zip`]);
    const entries = [];
    for (const { name, file } of photos) {
      entries.push({ name, bytes: new Uint8Array(await file.arrayBuffer()) });
    }
    entries.push({ name: docName, bytes: await buildDocx(body, byline) });
    const zip = new Zip();
    for (const { name, bytes } of entries) zip.file(name, bytes);
    const innerZip = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
    return { entries, innerZip };
  }

  function folderFiles(base, { entries, innerZip }) {
    const files = [...entries, { name: `${base}.zip`, bytes: innerZip }];
    checkNames(base, files.map(f => f.name));
    return files;
  }

  async function buildOuterZip(base, bundle) {
    const files = folderFiles(base, bundle);
    const zip = new Zip();
    const folder = zip.folder(base);
    for (const { name, bytes } of files) folder.file(name, bytes);
    return zip.generateAsync({ type: 'uint8array' });
  }

  async function writeFolder(parentHandle, base, bundle) {
    const files = folderFiles(base, bundle);
    // create:true 会复用已有目录；先只读探测，仅在明确不存在时创建。
    let exists = true;
    try {
      await parentHandle.getDirectoryHandle(base, { create: false });
    } catch (error) {
      if (error.name === 'TypeMismatchError') throw new Error(`目标位置已有同名文件「${base}」，无法创建文件夹。`, { cause: error });
      if (error.name !== 'NotFoundError') throw error;
      exists = false;
    }
    if (exists) throw new Error(`目标文件夹「${base}」已存在，未写入。请更换名称或选择其他位置。`);
    const dir = await parentHandle.getDirectoryHandle(base, { create: true });
    for (const { name, bytes } of files) {
      const file = await dir.getFileHandle(name, { create: true });
      const stream = await file.createWritable();
      try {
        await stream.write(bytes);
      } catch (error) {
        if (stream.abort) {
          try { await stream.abort(); }
          catch (abortError) { throw new AggregateError([error, abortError], `写入并中止「${name}」失败`, { cause: error }); }
        }
        throw error;
      }
      await stream.close();
    }
  }

  globalThis.WeishuoWord = Object.freeze({ buildDocx, buildBundle, buildOuterZip, writeFolder });
  if (commonJS) module.exports = globalThis.WeishuoWord;
})();
