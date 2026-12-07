'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const JSZip = require('../vendor/jszip.min.js');
const QhseLegacyDoc = require('../legacy.js');
const QhseWord = require('../word.js');
const QhseLogic = require('../app.js');

/**
 * Build a valid minimal Word 97–2003 binary .doc (MS-CFB + MS-DOC UTF-16LE piece table)
 * from synthetic paragraphs so legacy .doc import is verified against real binary format.
 */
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

test('high-risk and hazard sentence formatting preserves explicit months without fabrication', () => {
  const single = QhseLogic.formatHighRiskLine(
    {
      mode: 'single',
      startDay: '3',
      endDay: '',
      partner: '合成外委队',
      content: '测试阀门检修作业',
      types: ['高处作业', '动火作业'],
      customType: '吊篮配合',
    },
    '11'
  );
  assert.equal(
    single,
    '11月3日，配合合成外委队，开展测试阀门检修作业，涉及高处作业、动火作业、吊篮配合，作业之前已办理危险作业许可，按照规范要求进行作业。'
  );

  // Cross-month range preserves explicit startMonth/endMonth even when report month is 4
  const crossMonthParsed = QhseLogic.parseAiOutput(
    'highrisk',
    '1. 3月31日到4月2日，开展合成跨月检修作业，作业之前已办理危险作业许可，按照规范要求进行作业。'
  );
  assert.equal(crossMonthParsed.length, 1);
  assert.equal(crossMonthParsed[0].startMonth, '3');
  assert.equal(crossMonthParsed[0].startDay, '31');
  assert.equal(crossMonthParsed[0].endMonth, '4');
  assert.equal(crossMonthParsed[0].endDay, '2');
  assert.deepEqual(crossMonthParsed[0].types, [], 'must not fabricate 高处作业 when no type is present');
  assert.equal(
    QhseLogic.formatHighRiskLine(crossMonthParsed[0], '4'),
    '3月31日到4月2日，开展合成跨月检修作业，作业之前已办理危险作业许可，按照规范要求进行作业。'
  );

  // Explicit month on hazard & no fabricated action conclusion when empty
  const hzParsed = QhseLogic.parseAiOutput('hazard', '1. 3月30日，处理合成仪表读数漂移问题，隐患消除。');
  assert.equal(hzParsed[0].month, '3');
  assert.equal(hzParsed[0].day, '30');
  assert.equal(hzParsed[0].action, '');
  assert.equal(
    QhseLogic.formatHazardLine(hzParsed[0], '4'),
    '3月30日，处理合成仪表读数漂移问题，隐患消除。'
  );

  // Deduplicate trailing 隐患消除
  const hzDedup = QhseLogic.formatHazardLine(
    {
      day: '15',
      problem: '处理测试照明灯损坏问题',
      action: '更换灯具后测试正常，隐患消除。',
    },
    '11'
  );
  assert.equal(hzDedup, '11月15日，处理测试照明灯损坏问题，更换灯具后测试正常，隐患消除。');
});

test('hazard stats auto-count, manual override, and clearing reset', () => {
  const hazards = [
    { day: '4', problem: '测试A', action: '已处理' },
    { day: '7', problem: '测试B', action: '已处理' },
  ];
  const auto = QhseLogic.getHazardCounts(hazards, { found: '', handled: '', remain: '' });
  assert.deepEqual(auto, { found: 2, handled: 2, remain: 0, autoFound: 2, autoHandled: 2, autoRemain: 0 });

  const overridden = QhseLogic.getHazardCounts(hazards, { found: '3', handled: '4', remain: '1' });
  assert.equal(overridden.found, 3);
  assert.equal(overridden.handled, 4);
  assert.equal(overridden.remain, 1);

  const partialReset = QhseLogic.getHazardCounts(hazards, { found: '', handled: '4', remain: '' });
  assert.equal(partialReset.found, 2);
  assert.equal(partialReset.handled, 4);
  assert.equal(partialReset.remain, 0);
});

test('plain text strips leading bullets/markdown per line and year input allows 2100', () => {
  const baseState = {
    year: '2100',
    month: '12',
    station: 'TEST1',
    highRisk: [],
    hazardOverride: { found: '', handled: '', remain: '' },
    hazards: [{ day: '5', problem: '测试阀门松动问题', action: '紧固后复测正常' }],
    includeIntro: true,
    security: [
      '复算 2*3*4 = 24',
      '**交接确认**',
      '**复算 2*3*4 = 24**',
      '原始代号 `P-1`；_原文_；~~原文~~',
    ],
    fireText:
      '7) > + 交接复核\n1. > + - * • · 泵组检查\n> + - * • · 行首检查\n  7) > + 缩进的交接复核\n6、> + 泵组重核\n复核 2 * 3 + 4 - 1 = 9',
    fireDrill: '开展了合成区消防实战演练。',
    policeText: QhseLogic.DEFAULT_POLICE,
  };

  const doc = QhseLogic.buildDocumentModel(baseState);
  assert.equal(doc.filename, 'TEST1站2100年12月QHSE相关工作总结.docx');
  assert.deepEqual(doc.securityLines, [
    '复算 2*3*4 = 24',
    '交接确认',
    '复算 2*3*4 = 24',
    '原始代号 `P-1`；_原文_；~~原文~~',
  ]);

  const plain = QhseLogic.buildPlainText(doc);
  assert.ok(!plain.includes('•'), 'plain text must not contain • on any line');
  assert.ok(!plain.includes('**'), 'plain text must strip paired bold markers');
  assert.ok(plain.includes('3. 复算 2*3*4 = 24'), 'bold wrapping 2*3*4 = 24 stripped cleanly');
  assert.ok(plain.includes('4. 原始代号 `P-1`；_原文_；~~原文~~'), 'backticks, underscores, double tildes preserved');
  assert.ok(
    plain.includes(
      '7) 交接复核\n1. 泵组检查\n行首检查\n  7) 缩进的交接复核\n6、泵组重核\n复核 2 * 3 + 4 - 1 = 9。开展了合成区消防实战演练。'
    )
  );

  // Verify HTML year input does not restrict to 2099
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(!/id="reportYear"[^>]*max="2099"/.test(html), 'reportYear must not cap at 2099');

  const draftJson = QhseLogic.serializeDraft(baseState, { highrisk: 'raw-1', hazard: '', security: '' });
  const restored = QhseLogic.parseDraft(draftJson);
  assert.equal(restored.year, '2100');
  assert.equal(restored.rawNotes.highrisk, 'raw-1');
});

test('DOCX export declares SimHei/SimSun, heading hierarchy, w:ind alignment and round-trips', async () => {
  const state = {
    year: '2026',
    month: '10',
    station: 'SYNTH',
    highRisk: [
      {
        mode: 'range',
        startMonth: '9',
        startDay: '30',
        endMonth: '10',
        endDay: '2',
        partner: '',
        content: '合成设备例行保养作业',
        types: ['高处作业'],
        customType: '',
      },
    ],
    hazardOverride: { found: '2', handled: '2', remain: '0' },
    hazards: [{ day: '6', problem: '合成开关松动问题', action: '紧固后测试正常' }],
    includeIntro: true,
    security: ['对站内配备的卫星电话进行充电和测试，工作正常。'],
    fireText: '合成消防沟通记录：第一行。\n第二行补充。',
    fireDrill: '',
    policeText: '合成警察沟通记录：加强日常安保管理与外来人员登记。',
  };

  const doc = QhseLogic.buildDocumentModel(state);
  const docxBytes = await QhseWord.buildDocxBuffer(doc, JSZip);
  assert.ok(docxBytes instanceof Uint8Array && docxBytes.length > 500);

  const zip = await JSZip.loadAsync(docxBytes);
  assert.ok(zip.file('[Content_Types].xml'));
  assert.ok(zip.file('_rels/.rels'));
  assert.ok(zip.file('word/_rels/document.xml.rels'));
  assert.ok(zip.file('word/styles.xml'));
  const docXml = await zip.file('word/document.xml').async('string');
  const stylesXml = await zip.file('word/styles.xml').async('string');

  assert.ok(docXml.includes('w:w="11906" w:h="16838"'), 'A4 page size expected');
  assert.ok(docXml.includes('w:top="1080" w:right="1260" w:bottom="1080" w:left="1260"'), 'A4 margins aligned');
  assert.ok(docXml.includes('<w:pStyle w:val="Title"/>'), 'Title style');
  assert.ok(docXml.includes('<w:pStyle w:val="Heading1"/>'), 'Heading1 style');
  assert.ok(docXml.includes('<w:pStyle w:val="Heading2"/>'), 'Heading2 style');
  assert.ok(docXml.includes('w:eastAsia="SimHei"') && stylesXml.includes('w:eastAsia="SimHei"'), 'SimHei declared');
  assert.ok(docXml.includes('w:eastAsia="SimSun"') && stylesXml.includes('w:eastAsia="SimSun"'), 'SimSun declared');
  assert.ok(docXml.includes('w:sz w:val="35"') && docXml.includes('w:after="510"'), 'Title 23px & 34px after');
  assert.ok(docXml.includes('w:sz w:val="23"') && docXml.includes('w:line="468"'), 'Body 15.5px & 1.95 line-height');
  assert.ok(docXml.includes('w:left="315" w:firstLine="0"'), 'H1 21px left indent');
  assert.ok(docXml.includes('w:left="0" w:firstLine="0"'), 'flush intro/stats indent');
  assert.ok(docXml.includes('w:left="372" w:hanging="372"'), '01 flush hanging & 04 sub-title indent');
  assert.ok(docXml.includes('w:left="651" w:hanging="372"'), '02/03 nested hanging indent');
  assert.ok(docXml.includes('w:left="372" w:firstLine="0"'), '04 sub-body aligned to sub-title first char');
  assert.ok(docXml.includes('9月30日到10月2日'), 'cross-month date preserved in DOCX');

  // Verify strict OOXML CT_PPr child order: pStyle < spacing < ind < jc < outlineLvl
  const pprOrder = ['pStyle', 'spacing', 'ind', 'jc', 'outlineLvl'];
  for (const xml of [docXml, stylesXml]) {
    const pprs = xml.match(/<w:pPr>[\s\S]*?<\/w:pPr>/g) || [];
    assert.ok(pprs.length > 0);
    for (const ppr of pprs) {
      const tags = [...ppr.matchAll(/<w:([a-zA-Z0-9]+)\b/g)].map((m) => m[1]).filter((t) => t !== 'pPr');
      const indices = tags.map((t) => pprOrder.indexOf(t));
      assert.ok(indices.every((idx) => idx >= 0), `unexpected pPr tag in ${tags.join(',')}`);
      for (let i = 1; i < indices.length; i += 1) {
        assert.ok(indices[i] > indices[i - 1], `w:pPr child order invalid: ${tags.join(' -> ')}`);
      }
    }
  }

  const imported = await QhseWord.parsePreviousReport(docxBytes, doc.filename, { JSZip, QhseLegacyDoc });
  assert.equal(imported.format, 'docx');
  assert.equal(imported.station, 'SYNTH');
  assert.equal(imported.fireText, '合成消防沟通记录：第一行。\n第二行补充。');
  assert.equal(imported.policeText, '合成警察沟通记录：加强日常安保管理与外来人员登记。');
});

test('DOCX with native Word w:numPr auto-numbering (no literal numbers) extracts Section 4 cleanly', async () => {
  const autoNumDocXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
    '<w:p><w:r><w:t>SYNTH 站 8 月 QHSE 相关工作总结</w:t></w:r></w:p>' +
    '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>高风险作业开展情况</w:t></w:r></w:p>' +
    '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr></w:pPr><w:r><w:t>8月2日，开展合成例检作业。</w:t></w:r></w:p>' +
    '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>与消防队和警察的沟通及问题和信息反馈情况</w:t></w:r></w:p>' +
    '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="3"/></w:numPr></w:pPr><w:r><w:t>与消防队沟通及情况反馈</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>自动编号合成消防正文。</w:t></w:r></w:p>' +
    '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="3"/></w:numPr></w:pPr><w:r><w:t>与警察沟通及情况反馈</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>自动编号合成警务正文。</w:t></w:r></w:p>' +
    '</w:body></w:document>';

  const zip = new JSZip();
  zip.file('word/document.xml', autoNumDocXml);
  const bytes = await zip.generateAsync({ type: 'uint8array' });

  const imported = await QhseWord.parsePreviousReport(bytes, '自动编号合成输入.docx', { JSZip, QhseLegacyDoc });
  assert.equal(imported.format, 'docx');
  assert.equal(imported.fireText, '自动编号合成消防正文。');
  assert.equal(imported.policeText, '自动编号合成警务正文。');
  assert.deepEqual(imported.highRiskRefs, ['8月2日，开展合成例检作业。']);

  // Missing police section must remain empty (no fabrication)
  const partialXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
    '<w:p><w:r><w:t>与消防队沟通及情况反馈</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>仅有消防沟通内容。</w:t></w:r></w:p>' +
    '</w:body></w:document>';
  const partialZip = new JSZip();
  partialZip.file('word/document.xml', partialXml);
  const partialBytes = await partialZip.generateAsync({ type: 'uint8array' });
  const partialImported = await QhseWord.parsePreviousReport(partialBytes, 'partial.docx', { JSZip, QhseLegacyDoc });
  assert.equal(partialImported.fireText, '仅有消防沟通内容。');
  assert.equal(partialImported.policeText, '');
});

test('real binary OLE legacy .doc import extracts Section 4 without literal numbering', async () => {
  const syntheticParagraphs = [
    'SYNTH 站 9 月 QHSE 相关工作总结',
    '高风险作业开展情况',
    '1. 9月5日，开展合成阀门保养作业，涉及高处作业，作业之前已办理危险作业许可，按照规范要求进行作业。',
    '隐患治理情况',
    '本月新发现隐患1项，处理隐患（含以前发现的未处理隐患）1项：',
    '现存隐患0项及控制措施：',
    '1. 9月8日，处理合成仪表渗漏问题，更换密封圈后测试正常，隐患消除。',
    '社会安全四防措施以及风险防控主要工作简述',
    QhseLogic.FOUR_DEFENSE_INTRO,
    '1. 配合外委单位开展站场视频监控例行检查和维护。',
    '与消防队和警察的沟通及问题和信息反馈情况',
    '与消防队沟通及情况反馈',
    '旧版DOC消防沟通正文：消防炮喷水测试正常。',
    '与警察沟通及情况反馈',
    '旧版DOC警察沟通正文：加强站场出入登记与日常安保巡查。',
  ];

  const docBytes = buildSyntheticLegacyDoc(syntheticParagraphs);
  const imported = await QhseWord.parsePreviousReport(docBytes, 'SYNTH站2026年9月QHSE相关工作总结.doc', {
    JSZip,
    QhseLegacyDoc,
  });

  assert.equal(imported.format, 'doc');
  assert.equal(imported.station, 'SYNTH');
  assert.equal(imported.fireText, '旧版DOC消防沟通正文：消防炮喷水测试正常。');
  assert.equal(imported.policeText, '旧版DOC警察沟通正文：加强站场出入登记与日常安保巡查。');
  assert.equal(imported.highRiskRefs.length, 1);
  assert.equal(imported.hazardRefs.length, 1);
  assert.equal(imported.securityRefs.length, 1);
});

test('Section 4 import enforces boundaries, preserves spacing/blank lines, and avoids false matches', async () => {
  // 1. boundary.docx & boundary.doc: narrative sentence starting with 与消防队沟通 & Section 5 cutoff
  const boundaryParas = [
    '四、与消防队和警察的沟通及问题和信息反馈情况',
    '1. 与消防队沟通及情况反馈',
    '与消防队沟通后，保留原始回执',
    '2. 与警察沟通及情况反馈',
    'P末：已收',
    '五、下月安排',
    'OUT：第五节专属',
  ];
  const boundaryDoc = buildSyntheticLegacyDoc(boundaryParas);
  const boundaryRes = await QhseWord.parsePreviousReport(boundaryDoc, 'boundary.doc', { JSZip, QhseLegacyDoc });
  assert.equal(boundaryRes.fireText, '与消防队沟通后，保留原始回执');
  assert.equal(boundaryRes.policeText, 'P末：已收');

  // 2. no-four.docx: Section 3 narrative starting with 与警察沟通 must NOT trigger Section 4
  const noFourXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
    '<w:p><w:r><w:t>三、社会安全四防措施以及风险防控主要工作简述</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>与警察沟通后将在第三节登记</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>OUT：仍属第三节</w:t></w:r></w:p>' +
    '</w:body></w:document>';
  const zNoFour = new JSZip();
  zNoFour.file('word/document.xml', noFourXml);
  const noFourRes = await QhseWord.parsePreviousReport(
    await zNoFour.generateAsync({ type: 'uint8array' }),
    'no-four.docx',
    { JSZip, QhseLegacyDoc }
  );
  assert.equal(noFourRes.fireText, '');
  assert.equal(noFourRes.policeText, '');

  // 3. spacing.docx: preserve empty paragraph and leading/trailing spaces
  const spacingXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
    '<w:p><w:r><w:t>四、与消防队和警察的沟通及问题和信息反馈情况</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>1. 与消防队沟通及情况反馈</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t xml:space="preserve">  F首保留前空格</w:t></w:r></w:p>' +
    '<w:p/>' +
    '<w:p><w:r><w:t xml:space="preserve">F尾保留后空格  </w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>2. 与警察沟通及情况反馈</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>P对照</w:t></w:r></w:p>' +
    '</w:body></w:document>';
  const zSpacing = new JSZip();
  zSpacing.file('word/document.xml', spacingXml);
  const spacingRes = await QhseWord.parsePreviousReport(
    await zSpacing.generateAsync({ type: 'uint8array' }),
    'spacing.docx',
    { JSZip, QhseLegacyDoc }
  );
  assert.equal(spacingRes.fireText, '  F首保留前空格\n\nF尾保留后空格  ');
  assert.equal(spacingRes.policeText, 'P对照');

  // 4. Only raw-line ^[五六七八九十]+、 terminates Section 4 (not Heading1/numPr/indented "  五、")
  const nonCutoffXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
    '<w:p><w:pPr><w:pStyle w:val="Heading1"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="10"/></w:numPr></w:pPr><w:r><w:t>与消防队和警察的沟通及问题和信息反馈情况</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>1. 与消防队沟通及情况反馈</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>消防正文正常。</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>2. 与警察沟通及情况反馈</w:t></w:r></w:p>' +
    '<w:p><w:pPr><w:pStyle w:val="Heading1"/><w:outlineLvl w:val="0"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="10"/></w:numPr></w:pPr><w:r><w:t>普通样式标题行保留</w:t></w:r></w:p>' +
    '<w:p><w:pPr><w:pStyle w:val="Heading1"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="10"/></w:numPr></w:pPr><w:r><w:t xml:space="preserve">  隐患治理情况保留</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t xml:space="preserve">  五、带前导空格行不截断</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>五、真正第五章</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>OUT：第五节专属</w:t></w:r></w:p>' +
    '</w:body></w:document>';
  const zNonCutoff = new JSZip();
  zNonCutoff.file('word/document.xml', nonCutoffXml);
  const nonCutoffRes = await QhseWord.parsePreviousReport(
    await zNonCutoff.generateAsync({ type: 'uint8array' }),
    'non-cutoff.docx',
    { JSZip, QhseLegacyDoc }
  );
  assert.equal(nonCutoffRes.fireText, '消防正文正常。');
  assert.equal(nonCutoffRes.policeText, '普通样式标题行保留\n  隐患治理情况保留\n  五、带前导空格行不截断');

  // 5. narrative.docx: plain body paragraph starting with 与消防队和警察核对后 must NOT be swallowed
  const narrativeXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
    '<w:p><w:r><w:t>四、与消防队和警察的沟通及问题和信息反馈情况</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>1. 与消防队沟通及情况反馈</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>与消防队和警察核对后，保留原始回执</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>2. 与警察沟通及情况反馈</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>P末：已收</w:t></w:r></w:p>' +
    '</w:body></w:document>';
  const zNarrative = new JSZip();
  zNarrative.file('word/document.xml', narrativeXml);
  const narrativeRes = await QhseWord.parsePreviousReport(
    await zNarrative.generateAsync({ type: 'uint8array' }),
    'narrative.docx',
    { JSZip, QhseLegacyDoc }
  );
  assert.equal(narrativeRes.fireText, '与消防队和警察核对后，保留原始回执');
  assert.equal(narrativeRes.policeText, 'P末：已收');

  // 6. Arabic numbered body lines (e.g. 5.核对了泵组回执) stay in Section 4; only ^[五六七八九十]+、 ends Section 4
  const trickyParas = [
    '四、与消防队和警察的沟通及问题和信息反馈情况',
    '1. 与消防队沟通及情况反馈',
    '与消防队和警察沟通后核对了泵组回执',
    '隐患治理记录已交消防队。',
    '2. 与警察沟通及情况反馈',
    '5.核对了泵组回执',
    '随后警察正文保留。',
    '五、下月安排',
    'OUT：第五节专属',
  ];
  const trickyRes = await QhseWord.parsePreviousReport(buildSyntheticLegacyDoc(trickyParas), 'tricky.doc', {
    JSZip,
    QhseLegacyDoc,
  });
  assert.equal(trickyRes.fireText, '与消防队和警察沟通后核对了泵组回执\n隐患治理记录已交消防队。');
  assert.equal(trickyRes.policeText, '5.核对了泵组回执\n随后警察正文保留。');

  // 6b. Title skipping is scoped strictly before Chapter 1 even when station cannot be recognized:
  // body "已核对QHSE相关工作总结。" is preserved; "五、QHSE相关工作总结报送安排" terminates Section 4 immediately.
  const titleScopeParas = [
    '未知站场月度QHSE相关工作总结',
    '一、高风险作业开展情况',
    '本月无高风险作业。',
    '四、与消防队和警察的沟通及问题和信息反馈情况',
    '1. 与消防队沟通及情况反馈',
    '已核对QHSE相关工作总结。',
    '2. 与警察沟通及情况反馈',
    '5.核对了泵组回执',
    '已核对QHSE相关工作总结。',
    '五、QHSE相关工作总结报送安排',
    'OUT：第五节后文不应进入第四节',
  ];
  const titleScopeRes = await QhseWord.parsePreviousReport(
    buildSyntheticLegacyDoc(titleScopeParas),
    'unrecognized.doc',
    { JSZip, QhseLegacyDoc }
  );
  assert.equal(titleScopeRes.station, '');
  assert.equal(titleScopeRes.fireText, '已核对QHSE相关工作总结。');
  assert.equal(titleScopeRes.policeText, '5.核对了泵组回执\n已核对QHSE相关工作总结。');

  // 6c. DOCX <w:cr/> behaves like <w:br/> line break so raw-line ^[五六七八九十]+、 terminates Section 4
  const crXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
    '<w:p><w:r><w:t>四、与消防队和警察的沟通及问题和信息反馈情况</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>1. 与消防队沟通及情况反馈</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>消防正文正常。</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>2. 与警察沟通及情况反馈</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>5.核对了泵组回执</w:t><w:cr/><w:t xml:space="preserve">  缩进延续行</w:t><w:cr/><w:t>五、QHSE相关工作总结报送安排</w:t><w:cr/><w:t>OUT：第五节后文</w:t></w:r></w:p>' +
    '</w:body></w:document>';
  const zCr = new JSZip();
  zCr.file('word/document.xml', crXml);
  const crRes = await QhseWord.parsePreviousReport(
    await zCr.generateAsync({ type: 'uint8array' }),
    'word-carriage-return.docx',
    { JSZip, QhseLegacyDoc }
  );
  assert.equal(crRes.fireText, '消防正文正常。');
  assert.equal(crRes.policeText, '5.核对了泵组回执\n  缩进延续行');

  // 6d. Self-closing <w:t/> immediately followed by <w:cr/> must not swallow XML tags or leak Chapter 5
  const emptyTCrXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
    '<w:p><w:r><w:t>四、与消防队和警察的沟通及问题和信息反馈情况</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>1. 与消防队沟通及情况反馈</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>消防正文。</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>2. 与警察沟通及情况反馈</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>后续警察正文。</w:t><w:t/><w:cr/><w:t>五、下月安排</w:t><w:cr/><w:t>OUT：第五节</w:t></w:r></w:p>' +
    '</w:body></w:document>';
  const zEmptyT = new JSZip();
  zEmptyT.file('word/document.xml', emptyTCrXml);
  const emptyTRes = await QhseWord.parsePreviousReport(
    await zEmptyT.generateAsync({ type: 'uint8array' }),
    'empty-text-cr.docx',
    { JSZip, QhseLegacyDoc }
  );
  assert.equal(emptyTRes.fireText, '消防正文。');
  assert.equal(emptyTRes.policeText, '后续警察正文。');

  // 7. **复算 2*3*4 = 24** strips outer ** across 01/02/03/04 in preview, clipboard, and exported DOCX
  const mathDoc = QhseLogic.buildDocumentModel({
    year: '2026',
    month: '10',
    station: 'SYNTH',
    highRisk: [{ mode: 'single', startDay: '3', endDay: '', partner: '', content: '**复算 2*3*4 = 24**作业', types: ['高处作业'], customType: '' }],
    hazardOverride: { found: '', handled: '', remain: '' },
    hazards: [{ day: '5', problem: '测试偏差', action: '**复算 2*3*4 = 24**正常' }],
    includeIntro: true,
    security: ['**复算 2*3*4 = 24**', '原始代号 `P-1`；_原文_；~~原文~~'],
    fireText: '**复算 2*3*4 = 24**',
    fireDrill: '',
    policeText: 'P正常',
  });
  assert.ok(mathDoc.highRiskLines[0].includes('复算 2*3*4 = 24作业') && !mathDoc.highRiskLines[0].includes('**'));
  assert.ok(mathDoc.hazardLines[0].includes('复算 2*3*4 = 24正常') && !mathDoc.hazardLines[0].includes('**'));
  assert.equal(mathDoc.securityLines[0], '复算 2*3*4 = 24');
  assert.equal(mathDoc.securityLines[1], '原始代号 `P-1`；_原文_；~~原文~~');
  assert.equal(mathDoc.fireFull, '复算 2*3*4 = 24');
  const mathPlain = QhseLogic.buildPlainText(mathDoc);
  assert.ok(mathPlain.includes('1. 复算 2*3*4 = 24') && !mathPlain.includes('**'));
  const mathZip = await JSZip.loadAsync(await QhseWord.buildDocxBuffer(mathDoc, JSZip));
  const mathXml = await mathZip.file('word/document.xml').async('string');
  assert.ok(mathXml.includes('复算 2*3*4 = 24作业') && mathXml.includes('复算 2*3*4 = 24正常') && !mathXml.includes('**'), 'exported DOCX strips outer ** across 01/02/03/04');
  assert.ok(mathXml.includes('原始代号 `P-1`；_原文_；~~原文~~'), 'exported DOCX preserves backticks/underscores/tildes');
});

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

test('slot2 prompts.js local edit/save/reset, PAT isolation, and mock GitHub GET/PUT sync', async () => {
  const vm = require('node:vm');
  const storage = createMemoryStorage();
  const defaults = QhseLogic.getDefaultPrompts();
  assert.ok(defaults.highrisk.includes('高风险作业'));
  assert.ok(defaults.hazard.includes('隐患治理'));
  assert.ok(defaults.security.includes('四防'));

  // Local save & reload
  const edited = {
    highrisk: `${defaults.highrisk}\n补充规则：支持 \`反引号\` 与 \${变量} 与中文标点。`,
    hazard: defaults.hazard,
    security: defaults.security,
  };
  QhseLogic.saveLocalPrompts(edited, storage);
  const loaded = QhseLogic.loadLocalPrompts(storage);
  assert.equal(loaded.prompts.highrisk, edited.highrisk);
  assert.equal(loaded.customFlags.highrisk, true);
  assert.equal(loaded.customFlags.hazard, false);

  // Reset single section
  QhseLogic.resetLocalPrompt('highrisk', storage);
  assert.equal(QhseLogic.loadLocalPrompts(storage).customFlags.highrisk, false);

  // PAT saved only in pww:github:pat, never in JSON draft
  QhseLogic.saveGithubPat('ghp_mock_slot2_only_local', storage);
  assert.equal(storage.getItem('pww:github:pat'), 'ghp_mock_slot2_only_local');
  const draft = QhseLogic.serializeDraft(
    { year: '2026', month: '12', station: 'SYNTH' },
    { highrisk: '原始测试记录' },
    { highrisk: '1. 未确认缓冲甲', hazard: '', security: '' }
  );
  assert.ok(!draft.includes('ghp_mock_slot2_only_local'), 'PAT must never enter JSON draft');
  const restoredWithBuf = QhseLogic.parseDraft(draft);
  assert.equal(restoredWithBuf.aiOutputs.highrisk, '1. 未确认缓冲甲');
  const legacyDraft = JSON.stringify({ schema: 'qhse-monthly-draft-v1', data: { year: '2026', month: '11', station: 'B' } });
  assert.equal(QhseLogic.parseDraft(legacyDraft).aiOutputs.highrisk, '', 'missing aiOutputs clears stale buffer');

  // Mock GitHub GET + PUT with UTF-8 Chinese Base64 & data-safe serialization
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, init });
    if (init.method === 'GET') {
      return { ok: true, status: 200, json: async () => ({ sha: 'sha-slot2-abc123' }) };
    }
    return { ok: true, status: 200, json: async () => ({ content: { sha: 'sha-slot2-new' } }) };
  };

  const res = await QhseLogic.syncPromptsToGithub(edited, { fetchFn: mockFetch, storage });
  assert.equal(res.ok, true);
  assert.equal(res.message, '已同步至 GitHub main，约 1 分钟后全网生效');
  assert.equal(calls.length, 2);
  assert.equal(
    calls[0].url,
    'https://api.github.com/repos/datiancailty/production-weekly-workbench/contents/slots/qhse-monthly/prompts.js?ref=main'
  );
  assert.equal(calls[0].init.redirect, 'manual');
  assert.equal(
    calls[1].url,
    'https://api.github.com/repos/datiancailty/production-weekly-workbench/contents/slots/qhse-monthly/prompts.js'
  );
  assert.equal(calls[1].init.method, 'PUT');
  assert.equal(calls[1].init.redirect, 'manual');

  const putBody = JSON.parse(calls[1].init.body);
  assert.equal(putBody.branch, 'main');
  assert.equal(putBody.sha, 'sha-slot2-abc123');
  assert.equal(putBody.message, 'chore(qhse-monthly): sync prompt templates');

  const decodedSource = Buffer.from(putBody.content, 'base64').toString('utf8');
  assert.ok(!decodedSource.includes('原始测试记录'), 'sync payload must never contain raw records');
  assert.ok(!decodedSource.includes('ghp_mock_slot2_only_local'), 'sync payload must never contain PAT');

  const sandbox = { module: { exports: {} }, globalThis: {} };
  vm.runInNewContext(decodedSource, sandbox);
  assert.equal(sandbox.module.exports.highrisk, edited.highrisk);

  // Error paths: 401, 403, 404, 409, network failure, redirect blocked
  for (const [status, expected] of [
    [401, '401'],
    [403, '403'],
    [404, '404'],
    [409, '409'],
  ]) {
    await assert.rejects(
      () =>
        QhseLogic.syncPromptsToGithub(edited, {
          storage,
          fetchFn: async () => ({ ok: false, status }),
        }),
      (err) => err.message.includes(expected)
    );
  }

  await assert.rejects(
    () =>
      QhseLogic.syncPromptsToGithub(edited, {
        storage,
        fetchFn: async () => {
          throw new TypeError('Failed to fetch');
        },
      }),
    /网络连接失败/
  );

  await assert.rejects(
    () =>
      QhseLogic.syncPromptsToGithub(edited, {
        storage,
        fetchFn: async () => ({ ok: false, status: 0, type: 'opaqueredirect' }),
      }),
    /重定向/
  );

  await assert.rejects(
    () =>
      QhseLogic.syncPromptsToGithub(edited, {
        storage,
        fetchFn: async () => ({ ok: false, status: 302, type: 'basic' }),
      }),
    /重定向/
  );

  QhseLogic.clearGithubPat(storage);
  await assert.rejects(
    () => QhseLogic.syncPromptsToGithub(edited, { storage, fetchFn: mockFetch }),
    /Personal Access Token/
  );

  // Verify CSP, copy accuracy, and two-stage buffer controls in slot2 HTML
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.includes('connect-src https://api.github.com'), 'slot2 CSP must allow only api.github.com');
  assert.ok(!html.includes('再粘贴结果自动拆条'), 'slot2 section 01 copy must not claim auto-split on paste');
  assert.ok(html.includes('id="aiOutputHighRisk"') && html.includes('data-apply-ai="highrisk"'));
  assert.ok(html.includes('id="aiOutputHazard"') && html.includes('data-apply-ai="hazard"'));
  assert.ok(html.includes('id="aiOutputSecurity"') && html.includes('data-apply-ai="security"'));
});

test('slot2 single-section sync decodes remote prompts.js (UTF-8 Base64) and preserves other two remote sections', async () => {
  const vm = require('node:vm');
  const storage = createMemoryStorage();
  QhseLogic.saveGithubPat('ghp_mock_remote_merge_token', storage);

  const remotePrompts = {
    highrisk: '远端第1节模板（含中文与特殊符号 })）',
    hazard: '远端第2节模板（同事刚更新的远端版本）',
    security: '远端第3节模板（保留远端原值）',
  };
  const remoteSource = QhseLogic.serializePromptsModule(remotePrompts);
  // Simulate GitHub Contents API base64 with embedded line breaks
  const rawB64 = Buffer.from(remoteSource, 'utf8').toString('base64');
  const chunkedB64 = rawB64.replace(/(.{60})/g, '$1\n');

  // Local storage has different customized hazard/security that must NOT overwrite remote when syncing highrisk
  QhseLogic.saveLocalPrompts(
    {
      highrisk: '本地第1节新模板（准备同步）',
      hazard: '本地第2节已保存定制（不应覆盖远端）',
      security: '本地第3节已保存定制（不应覆盖远端）',
    },
    storage
  );

  let putBody = null;
  const mockFetch = async (url, init) => {
    if (init.method === 'GET') {
      return {
        ok: true,
        status: 200,
        json: async () => ({ sha: 'sha-remote-v2', content: chunkedB64 }),
      };
    }
    putBody = JSON.parse(init.body);
    return { ok: true, status: 200, json: async () => ({ content: { sha: 'sha-remote-v3' } }) };
  };

  const res = await QhseLogic.syncPromptsToGithub(
    {
      highrisk: '本地第1节新模板（准备同步）',
      hazard: '本地第2节已保存定制（不应覆盖远端）',
      security: '本地第3节已保存定制（不应覆盖远端）',
    },
    { section: 'highrisk', fetchFn: mockFetch, storage }
  );

  assert.equal(res.ok, true);
  assert.ok(putBody && putBody.sha === 'sha-remote-v2');
  const uploadedSource = Buffer.from(putBody.content, 'base64').toString('utf8');
  const sandbox = { module: { exports: {} }, globalThis: {} };
  vm.runInNewContext(uploadedSource, sandbox);

  assert.equal(sandbox.module.exports.highrisk, '本地第1节新模板（准备同步）');
  assert.equal(sandbox.module.exports.hazard, remotePrompts.hazard, 'hazard must strictly preserve remote value');
  assert.equal(sandbox.module.exports.security, remotePrompts.security, 'security must strictly preserve remote value');
});
