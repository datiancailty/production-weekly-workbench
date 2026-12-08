'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const JSZip = require('../vendor/jszip.min.js');
const ChronicleLegacyDoc = require('../legacy.js');
const ChroniclePrompts = require('../prompts.js');
const ChronicleWord = require('../word.js');
const ChronicleLogic = require('../app.js');

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
  };
}

function buildSyntheticLegacyDoc(paragraphs) {
  const SECTOR = 512;
  const END = 0xfffffffe;
  const FREE = 0xffffffff;

  const text = `${paragraphs.join('\r')}\r`;
  const textUnits = text.length;
  const textBytes = Buffer.from(text, 'utf16le');

  const docHeaderSize = 512;
  const wordDocLen = Math.max(4096, docHeaderSize + textBytes.length);
  const wordDoc = Buffer.alloc(wordDocLen, 0);
  wordDoc.writeUInt16LE(0xa5ec, 0);
  wordDoc.writeUInt16LE(0x00c1, 2);
  wordDoc.writeUInt16LE(0x0000, 10);
  wordDoc.writeUInt16LE(14, 32);
  const lw = 34 + 14 * 2;
  wordDoc.writeUInt16LE(22, lw);
  wordDoc.writeUInt32LE(textUnits, lw + 14);
  const pairs = lw + 2 + 22 * 4;
  wordDoc.writeUInt16LE(40, pairs);

  const clx = Buffer.alloc(1 + 4 + 16, 0);
  clx.writeUInt8(2, 0);
  clx.writeUInt32LE(16, 1);
  clx.writeUInt32LE(0, 5);
  clx.writeUInt32LE(textUnits, 9);
  clx.writeUInt32LE(docHeaderSize, 13 + 2);

  wordDoc.writeUInt32LE(0, pairs + 2 + 33 * 8);
  wordDoc.writeUInt32LE(clx.length, pairs + 6 + 33 * 8);
  textBytes.copy(wordDoc, docHeaderSize);

  const tableLen = 4096;
  const tableStream = Buffer.alloc(tableLen, 0);
  clx.copy(tableStream, 0);

  const wordDocSectors = Math.ceil(wordDoc.length / SECTOR);
  const tableSectors = Math.ceil(tableStream.length / SECTOR);
  const wordDocStart = 2;
  const tableStart = wordDocStart + wordDocSectors;
  const totalSectors = tableStart + tableSectors;

  const out = Buffer.alloc((totalSectors + 1) * SECTOR, 0);

  Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]).copy(out, 0);
  out.writeUInt16LE(0x003e, 24);
  out.writeUInt16LE(3, 26);
  out.writeUInt16LE(0xfffe, 28);
  out.writeUInt16LE(9, 30);
  out.writeUInt16LE(6, 32);
  out.writeUInt32LE(1, 44);
  out.writeUInt32LE(1, 48);
  out.writeUInt32LE(4096, 56);
  out.writeUInt32LE(END, 60);
  out.writeUInt32LE(0, 64);
  out.writeUInt32LE(END, 68);
  out.writeUInt32LE(0, 72);
  for (let i = 0; i < 109; i += 1) out.writeUInt32LE(i === 0 ? 0 : FREE, 76 + i * 4);

  const fatOffset = SECTOR;
  for (let i = 0; i < SECTOR / 4; i += 1) out.writeUInt32LE(FREE, fatOffset + i * 4);
  out.writeUInt32LE(0xfffffffd, fatOffset + 0 * 4);
  out.writeUInt32LE(END, fatOffset + 1 * 4);
  for (let i = 0; i < wordDocSectors; i += 1) {
    const next = i + 1 < wordDocSectors ? wordDocStart + i + 1 : END;
    out.writeUInt32LE(next, fatOffset + (wordDocStart + i) * 4);
  }
  for (let i = 0; i < tableSectors; i += 1) {
    const next = i + 1 < tableSectors ? tableStart + i + 1 : END;
    out.writeUInt32LE(next, fatOffset + (tableStart + i) * 4);
  }

  const dirOffset = 2 * SECTOR;
  function writeDirEntry(idx, name, type, left, right, child, startSec, size) {
    const base = dirOffset + idx * 128;
    const nameBuf = Buffer.from(`${name}\0`, 'utf16le');
    nameBuf.copy(out, base);
    out.writeUInt16LE(nameBuf.length, base + 64);
    out.writeUInt8(type, base + 66);
    out.writeUInt8(1, base + 67);
    out.writeUInt32LE(left, base + 68);
    out.writeUInt32LE(right, base + 72);
    out.writeUInt32LE(child, base + 76);
    out.writeUInt32LE(startSec, base + 116);
    out.writeUInt32LE(size, base + 120);
  }
  writeDirEntry(0, 'Root Entry', 5, FREE, FREE, 1, END, 0);
  writeDirEntry(1, 'WordDocument', 2, FREE, 2, FREE, wordDocStart, wordDoc.length);
  writeDirEntry(2, '0Table', 2, FREE, FREE, FREE, tableStart, tableStream.length);

  wordDoc.copy(out, (wordDocStart + 1) * SECTOR);
  tableStream.copy(out, (tableStart + 1) * SECTOR);

  return new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
}

test('slot3 prompt edit/save/reset, mock GitHub GET/PUT UTF-8 Base64, errors, and PAT exclusion from draft', async () => {
  const storage = createMemoryStorage();
  assert.equal(ChronicleLogic.getDefaultPrompt(), ChroniclePrompts.chronicle);

  const customPrompt = `${ChroniclePrompts.chronicle}\n## 补充约定\n保留 \`2*3*4\` 及 \${字段} 原样。`;
  ChronicleLogic.saveLocalPrompt(customPrompt, storage);
  assert.equal(storage.getItem('pww:slot3:prompt'), customPrompt);
  assert.deepEqual(ChronicleLogic.loadLocalPrompt(storage), { text: customPrompt, isCustom: true });

  ChronicleLogic.resetLocalPrompt(storage);
  assert.deepEqual(ChronicleLogic.loadLocalPrompt(storage), {
    text: ChroniclePrompts.chronicle,
    isCustom: false,
  });

  // PAT saved only in pww:github:pat, never in draft
  ChronicleLogic.saveGithubPat('ghp_mock_slot3_secret_token', storage);
  assert.equal(storage.getItem('pww:github:pat'), 'ghp_mock_slot3_secret_token');

  const draftJson = ChronicleLogic.serializeDraft(
    {
      year: '2026',
      month: '12',
      station: 'SYNTH',
      filePrefix: '08065',
      orgSubject: '中乌管道合资公司（ATG）SYNTH站',
      entries: [{ mode: 'single', startMonth: '', startDay: '5', endMonth: '', endDay: '', verb: '完成', content: '测试巡检工作' }],
    },
    '原始合成记录A',
    '1、12月5日，中乌管道合资公司（ATG）SYNTH站完成测试巡检工作。'
  );
  assert.ok(!draftJson.includes('ghp_mock_slot3_secret_token'), 'PAT must never enter JSON draft');
  const restored = ChronicleLogic.parseDraft(draftJson);
  assert.equal(restored.year, '2026');
  assert.equal(restored.rawChronicle, '原始合成记录A');
  assert.equal(restored.entries.length, 1);

  // Mock GET + PUT
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, init });
    if (init.method === 'GET') {
      return { ok: true, status: 200, json: async () => ({ sha: 'sha-slot3-999' }) };
    }
    return { ok: true, status: 200, json: async () => ({ content: { sha: 'sha-slot3-1000' } }) };
  };

  const syncRes = await ChronicleLogic.syncPromptToGithub(customPrompt, { fetchFn: mockFetch, storage });
  assert.equal(syncRes.ok, true);
  assert.equal(syncRes.message, '已同步至 GitHub main，约 1 分钟后全网生效');
  assert.equal(storage.getItem('pww:slot3:prompt'), customPrompt, 'successful sync also persists locally');
  assert.equal(calls.length, 2);
  assert.equal(
    calls[0].url,
    'https://api.github.com/repos/datiancailty/production-weekly-workbench/contents/slots/wkc3-chronicle/prompts.js?ref=main'
  );
  assert.equal(calls[0].init.redirect, 'manual');
  assert.equal(
    calls[1].url,
    'https://api.github.com/repos/datiancailty/production-weekly-workbench/contents/slots/wkc3-chronicle/prompts.js'
  );
  assert.equal(calls[1].init.method, 'PUT');
  assert.equal(calls[1].init.redirect, 'manual');

  const putBody = JSON.parse(calls[1].init.body);
  assert.equal(putBody.branch, 'main');
  assert.equal(putBody.sha, 'sha-slot3-999');
  assert.equal(putBody.message, 'chore(wkc3-chronicle): sync prompt template');

  const decoded = Buffer.from(putBody.content, 'base64').toString('utf8');
  assert.ok(!decoded.includes('原始合成记录A'), 'sync payload must never contain raw records');
  assert.ok(!decoded.includes('ghp_mock_slot3_secret_token'), 'sync payload must never contain PAT');

  const sandbox = { module: { exports: {} }, globalThis: {} };
  vm.runInNewContext(decoded, sandbox);
  assert.equal(sandbox.module.exports.chronicle, customPrompt);

  // Error paths
  for (const [status, code] of [
    [401, '401'],
    [403, '403'],
    [404, '404'],
    [409, '409'],
  ]) {
    await assert.rejects(
      () =>
        ChronicleLogic.syncPromptToGithub(customPrompt, {
          storage,
          fetchFn: async () => ({ ok: false, status }),
        }),
      (err) => err.message.includes(code)
    );
  }

  await assert.rejects(
    () =>
      ChronicleLogic.syncPromptToGithub(customPrompt, {
        storage,
        fetchFn: async () => {
          throw new TypeError('network down');
        },
      }),
    /网络连接失败/
  );

  await assert.rejects(
    () =>
      ChronicleLogic.syncPromptToGithub(customPrompt, {
        storage,
        fetchFn: async () => ({ ok: false, status: 0, type: 'opaqueredirect' }),
      }),
    /重定向/
  );

  await assert.rejects(
    () =>
      ChronicleLogic.syncPromptToGithub(customPrompt, {
        storage,
        fetchFn: async () => ({ ok: false, status: 302, type: 'basic' }),
      }),
    /重定向/
  );

  ChronicleLogic.clearGithubPat(storage);
  await assert.rejects(
    () => ChronicleLogic.syncPromptToGithub(customPrompt, { storage, fetchFn: mockFetch }),
    /Personal Access Token/
  );
});

test('slot3 buffer parsing, cross-month ranges, date sorting, period completion, and inline * preservation', () => {
  const state = {
    year: '2026',
    month: '11',
    station: 'WKC3',
    filePrefix: '08065',
    orgSubject: '中乌管道合资公司（ATG）WKC3站',
  };

  const bufferText = [
    '### WKC3 站 11 月大事记',
    '• 1、11月14日-17日，中乌管道合资公司（ATG）WKC3站开展**合成空冷器 2*3*4 规格**维护保养作业',
    '2. 10月28日-11月2日，中乌管道合资公司（ATG）WKC3站完成合成跨月专项检查工作。',
    '**3、11月8日，中乌管道合资公司（ATG）WKC3站处理完成*合成接线箱* `MTL-01` 故障 2*3 问题**',
  ].join('\n');

  const parsed = ChronicleLogic.parseAiChronicleText(bufferText, state);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].mode, 'range');
  assert.equal(parsed[0].startMonth, '11');
  assert.equal(parsed[0].startDay, '14');
  assert.equal(parsed[0].endMonth, '');
  assert.equal(parsed[0].endDay, '17');
  assert.equal(parsed[0].verb, '开展');
  assert.equal(parsed[0].content, '合成空冷器 2*3*4 规格维护保养作业');

  assert.equal(parsed[1].mode, 'range');
  assert.equal(parsed[1].startMonth, '10');
  assert.equal(parsed[1].startDay, '28');
  assert.equal(parsed[1].endMonth, '11');
  assert.equal(parsed[1].endDay, '2');
  assert.equal(parsed[1].verb, '完成');

  assert.equal(parsed[2].mode, 'single');
  assert.equal(parsed[2].startMonth, '11');
  assert.equal(parsed[2].startDay, '8');
  assert.equal(parsed[2].verb, '处理完成');
  assert.equal(parsed[2].content, '合成接线箱 MTL-01 故障 2*3 问题');

  const sorted = ChronicleLogic.sortEntriesByStartDate(parsed, state.month);
  assert.equal(sorted[0].startMonth, '10');
  assert.equal(sorted[1].startDay, '8');
  assert.equal(sorted[2].startDay, '14');

  const doc = ChronicleLogic.buildDocumentModel({ ...state, entries: sorted });
  assert.equal(doc.title, 'WKC3 站 11 月大事记');
  assert.equal(doc.filename, '08065 WKC3站大事记202611.docx');
  assert.deepEqual(doc.lines, [
    '1、10月28日-11月2日，中乌管道合资公司（ATG）WKC3站完成合成跨月专项检查工作。',
    '2、11月8日，中乌管道合资公司（ATG）WKC3站处理完成合成接线箱 MTL-01 故障 2*3 问题。',
    '3、11月14日-17日，中乌管道合资公司（ATG）WKC3站开展合成空冷器 2*3*4 规格维护保养作业。',
  ]);

  const plain = ChronicleLogic.buildPlainText(doc);
  assert.equal(plain, `${doc.title}\n\n${doc.lines.join('\n\n')}`);
  assert.ok(!plain.includes('•') && !plain.includes('**') && !plain.includes('`') && !plain.includes('###'));
  assert.ok(plain.includes('2*3*4') && plain.includes('2*3'));
  assert.ok(!plain.includes('*合成接线箱*'));
});

test('slot3 OOXML .docx export (DengXian, 2.15x spacing, standard margins) and .docx/.doc import round-trip', async () => {
  const state = {
    year: '2027',
    month: '3',
    station: 'SYNTH',
    filePrefix: '08065',
    orgSubject: '中乌管道合资公司（ATG）SYNTH站',
    entries: [
      { mode: 'single', startMonth: '', startDay: '3', endMonth: '', endDay: '', verb: '处理完成', content: '合成传感器 2*4 校准问题' },
      { mode: 'range', startMonth: '', startDay: '10', endMonth: '', endDay: '12', verb: '开展', content: '合成阀门维护保养作业' },
    ],
  };

  const doc = ChronicleLogic.buildDocumentModel(state);
  assert.equal(doc.filename, '08065 SYNTH站大事记202703.docx');

  const docxBytes = await ChronicleWord.buildDocxBuffer(doc, JSZip);
  assert.ok(docxBytes instanceof Uint8Array && docxBytes.length > 400);

  const zip = await JSZip.loadAsync(docxBytes);
  const docXml = await zip.file('word/document.xml').async('string');
  const stylesXml = await zip.file('word/styles.xml').async('string');

  assert.ok(docXml.includes('w:eastAsia="DengXian"') && stylesXml.includes('w:eastAsia="DengXian"'));
  assert.ok(docXml.includes('<w:b/><w:bCs/>') && docXml.includes('<w:jc w:val="center"/>'));
  assert.ok(docXml.includes('<w:jc w:val="left"/>') && docXml.includes('<w:ind w:left="0" w:firstLine="0"/>'));
  assert.ok(docXml.includes('w:line="516"') && docXml.includes('w:after="330"'));
  assert.ok(docXml.includes('w:top="1440" w:right="1800" w:bottom="1440" w:left="1800"'));
  assert.ok(docXml.includes('2*4'));

  // Strict OOXML w:pPr child order
  const pprOrder = ['pStyle', 'spacing', 'ind', 'jc', 'outlineLvl'];
  for (const xml of [docXml, stylesXml]) {
    const pprs = xml.match(/<w:pPr>[\s\S]*?<\/w:pPr>/g) || [];
    assert.ok(pprs.length > 0);
    for (const ppr of pprs) {
      const tags = [...ppr.matchAll(/<w:([a-zA-Z0-9]+)\b/g)].map((m) => m[1]).filter((t) => t !== 'pPr');
      const indices = tags.map((t) => pprOrder.indexOf(t));
      assert.ok(indices.every((idx) => idx >= 0));
      for (let i = 1; i < indices.length; i += 1) {
        assert.ok(indices[i] > indices[i - 1], `invalid pPr order: ${tags.join(' -> ')}`);
      }
    }
  }

  // .docx round-trip import
  const importedDocx = await ChronicleWord.parsePreviousChronicle(docxBytes, doc.filename, {
    JSZip,
    ChronicleLegacyDoc,
  });
  assert.equal(importedDocx.format, 'docx');
  assert.equal(importedDocx.filePrefix, '08065');
  assert.equal(importedDocx.station, 'SYNTH');
  assert.equal(importedDocx.year, '2027');
  assert.equal(importedDocx.month, '3');
  assert.equal(importedDocx.bodyLines.length, 2);

  // .doc binary OLE import from an earlier month (2026-10) into active report month 12 preserves event months & LAB subject
  const legacyBytes = buildSyntheticLegacyDoc([
    'LAB 站 10 月大事记',
    '1、10月3日，中乌管道合资公司（ATG）LAB站处理完成合成传感器故障问题。',
    '2、10月5日-9日，中乌管道合资公司（ATG）LAB站开展合成阀门保养作业。',
    '3、10月28日-11月2日，中乌管道合资公司（ATG）LAB站参加合成ZIP甲 3*4。',
  ]);
  const importedDoc = await ChronicleWord.parsePreviousChronicle(legacyBytes, '09124 LAB站大事记202610.doc', {
    JSZip,
    ChronicleLegacyDoc,
  });
  assert.equal(importedDoc.format, 'doc');
  assert.equal(importedDoc.station, 'LAB');
  assert.equal(importedDoc.orgSubject, '中乌管道合资公司（ATG）LAB站');
  assert.equal(importedDoc.bodyLines.length, 3);

  const activeDecState = {
    year: '2026',
    month: '12',
    station: importedDoc.station,
    filePrefix: importedDoc.filePrefix,
    orgSubject: importedDoc.orgSubject,
  };
  const parsedFromDoc = ChronicleLogic.parseAiChronicleText(importedDoc.bodyLines.join('\n'), activeDecState);
  const decDoc = ChronicleLogic.buildDocumentModel({ ...activeDecState, entries: parsedFromDoc });
  assert.deepEqual(decDoc.lines, [
    '1、10月3日，中乌管道合资公司（ATG）LAB站处理完成合成传感器故障问题。',
    '2、10月5日-9日，中乌管道合资公司（ATG）LAB站开展合成阀门保养作业。',
    '3、10月28日-11月2日，中乌管道合资公司（ATG）LAB站参加合成ZIP甲 3*4。',
  ]);

  // Verify A4 preview CSS metrics align with OOXML export (794x1123, 96px/120px margins, 14pt/12pt)
  const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
  assert.ok(css.includes('min-height: 1123px') && css.includes('padding: 96px 120px'));
  assert.ok(css.includes('font-size: 14pt') && css.includes('font-size: 12pt'));
});

test('workbench shell CSP, 4-slot iframe keep-alive, v0.4.0 shell assets and v0.4.1 slot 4 iframe', () => {
  const rootDir = path.join(__dirname, '..', '..', '..');
  const rootHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const shellJs = fs.readFileSync(path.join(rootDir, 'shell', 'shell.js'), 'utf8');
  const slot3Html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

  assert.ok(rootHtml.includes("connect-src 'none'"), 'root index.html must keep connect-src none');
  assert.ok(rootHtml.includes('href="./shell/shell.css?v=0.4.0"') && rootHtml.includes('src="./shell/shell.js?v=0.4.0"'));
  assert.ok(rootHtml.includes('id="slotFrame-weekly-report"'));
  assert.ok(rootHtml.includes('id="slotFrame-qhse-monthly"'));
  assert.ok(rootHtml.includes('id="slotFrame-wkc3-chronicle"'));
  assert.ok(!rootHtml.includes('WKC3 大事记<span class="wb-tag">规划中</span>'));
  assert.ok(!rootHtml.includes('待定插槽<span class="wb-tag">规划中</span>'));
  assert.match(rootHtml, /<button\b[^>]*data-slot="guomai-weishuo"[^>]*>\s*<span\b[^>]*class="wb-live-dot"[^>]*><\/span>\s*国脉微说\s*<\/button>/);
  assert.match(rootHtml, /<iframe\b[^>]*id="slotFrame-guomai-weishuo"[^>]*src="\.\/slots\/guomai-weishuo\/index\.html\?v=0\.4\.1"[^>]*>/);
  assert.match(shellJs, /'guomai-weishuo':\s*\{[^}]*\bactive:\s*true\b/);
  assert.ok(shellJs.includes("'wkc3-chronicle'") && shellJs.includes('active: true'));

  assert.ok(slot3Html.includes('connect-src https://api.github.com'));
  assert.ok(!/id="reportYear"[^>]*max=/.test(slot3Html), 'slot3 reportYear must allow arbitrary years');
});

test('slot3 explicit months from same-period parse or .doc/.docx import persist across report month changes', async () => {
  // 1. Parsing explicit month that matches current report month (12) still stores startMonth='12'
  const decState = {
    year: '2026',
    month: '12',
    station: 'WKC3',
    filePrefix: '08065',
    orgSubject: '中乌管道合资公司（ATG）WKC3站',
  };
  const parsedSameMonth = ChronicleLogic.parseAiChronicleText(
    [
      '1、12月5日，中乌管道合资公司（ATG）WKC3站完成合成单日工作。',
      '2、12月10日-12日，中乌管道合资公司（ATG）WKC3站开展合成多日作业。',
      '3、11月29日-12月2日，中乌管道合资公司（ATG）WKC3站完成合成跨月作业。',
    ].join('\n'),
    decState
  );
  assert.equal(parsedSameMonth[0].startMonth, '12');
  assert.equal(parsedSameMonth[1].startMonth, '12');
  assert.equal(parsedSameMonth[2].startMonth, '11');
  assert.equal(parsedSameMonth[2].endMonth, '12');

  // Switching report period to 2027-01 must keep historical 12月 / 11月 months intact
  const switchedDoc = ChronicleLogic.buildDocumentModel({
    ...decState,
    year: '2027',
    month: '1',
    entries: parsedSameMonth,
  });
  assert.deepEqual(switchedDoc.lines, [
    '1、12月5日，中乌管道合资公司（ATG）WKC3站完成合成单日工作。',
    '2、12月10日-12日，中乌管道合资公司（ATG）WKC3站开展合成多日作业。',
    '3、11月29日-12月2日，中乌管道合资公司（ATG）WKC3站完成合成跨月作业。',
  ]);

  // 2. Importing same-period .doc/.docx (2026-12) into active 2026-12, then switching to 2027-01 preserves 12月
  const decDocModel = ChronicleLogic.buildDocumentModel({ ...decState, entries: parsedSameMonth });
  const docxBytes = await ChronicleWord.buildDocxBuffer(decDocModel, JSZip);
  const importedDocx = await ChronicleWord.parsePreviousChronicle(docxBytes, decDocModel.filename, {
    JSZip,
    ChronicleLegacyDoc,
  });
  const importedEntries = ChronicleLogic.parseAiChronicleText(importedDocx.bodyLines.join('\n'), decState);
  assert.equal(importedEntries[0].startMonth, '12');
  assert.equal(importedEntries[1].startMonth, '12');

  const afterPeriodSwitch = ChronicleLogic.buildDocumentModel({
    ...decState,
    year: '2027',
    month: '2',
    entries: importedEntries,
  });
  assert.equal(afterPeriodSwitch.lines[0], '1、12月5日，中乌管道合资公司（ATG）WKC3站完成合成单日工作。');
  assert.equal(afterPeriodSwitch.lines[1], '2、12月10日-12日，中乌管道合资公司（ATG）WKC3站开展合成多日作业。');

  // 3. Explicit same-month endMonth (10月5日-10月8日) is preserved in parsed entry and JSON draft;
  // omitted endMonth (10月5日-8日) stays ''
  const explicitEndParsed = ChronicleLogic.parseAiChronicleText(
    [
      '1、10月5日-10月8日，中乌管道合资公司（ATG）WKC3站完成合成显式结束月作业。',
      '2、10月5日-8日，中乌管道合资公司（ATG）WKC3站开展合成省略结束月作业。',
    ].join('\n'),
    decState
  );
  assert.equal(explicitEndParsed[0].startMonth, '10');
  assert.equal(explicitEndParsed[0].endMonth, '10');
  assert.equal(explicitEndParsed[1].startMonth, '10');
  assert.equal(explicitEndParsed[1].endMonth, '');

  const draftJson = ChronicleLogic.serializeDraft({ ...decState, entries: explicitEndParsed });
  const draftRestored = ChronicleLogic.parseDraft(draftJson);
  assert.equal(draftRestored.entries[0].startMonth, '10');
  assert.equal(draftRestored.entries[0].endMonth, '10');
  assert.equal(draftRestored.entries[1].endMonth, '');
});
