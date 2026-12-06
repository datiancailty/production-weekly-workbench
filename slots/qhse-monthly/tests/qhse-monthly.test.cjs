'use strict';

const assert = require('node:assert/strict');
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

  // WordDocument stream (>= 4096 bytes to use regular FAT sectors)
  const docHeaderSize = 512; // FIB fits well inside 512 bytes
  const wordDocLen = Math.max(4096, docHeaderSize + textBytes.length);
  const wordDoc = Buffer.alloc(wordDocLen, 0);
  // FIB base
  wordDoc.writeUInt16LE(0xa5ec, 0); // wIdent
  wordDoc.writeUInt16LE(0x00c1, 2); // nFib (Word 97)
  wordDoc.writeUInt16LE(0x0000, 10); // flags: use 0Table (bit 0x0200 = 0), unencrypted
  wordDoc.writeUInt16LE(14, 32); // csw (FibRgW count)
  const lw = 34 + 14 * 2; // 62
  wordDoc.writeUInt16LE(22, lw); // cslw (FibRgLw count)
  wordDoc.writeUInt32LE(textUnits, lw + 14); // ccpText
  const pairs = lw + 2 + 22 * 4; // 152
  wordDoc.writeUInt16LE(40, pairs); // cbRgFcLcb (> 33)

  // Clx in 0Table: tag=2 (PlcPcd), cb=4 + 12*1 = 16
  // PlcPcd: cp[0]=0, cp[1]=textUnits, pcd[0] = 8 bytes (fc at offset +2, uncompressed UTF-16LE = docHeaderSize)
  const clx = Buffer.alloc(1 + 4 + 16, 0);
  clx.writeUInt8(2, 0);
  clx.writeUInt32LE(16, 1);
  clx.writeUInt32LE(0, 5);
  clx.writeUInt32LE(textUnits, 9);
  clx.writeUInt32LE(docHeaderSize, 13 + 2); // fc without compressed bit

  // Point FibRgFcLcb[33] (fcClx, lcbClx) to offset 0 in 0Table
  wordDoc.writeUInt32LE(0, pairs + 2 + 33 * 8);
  wordDoc.writeUInt32LE(clx.length, pairs + 6 + 33 * 8);
  textBytes.copy(wordDoc, docHeaderSize);

  const tableLen = 4096;
  const tableStream = Buffer.alloc(tableLen, 0);
  clx.copy(tableStream, 0);

  const wordDocSectors = Math.ceil(wordDoc.length / SECTOR);
  const tableSectors = Math.ceil(tableStream.length / SECTOR);
  // Layout: sector 0 = FAT, sector 1 = Directory, sector 2.. = WordDocument, then 0Table
  const wordDocStart = 2;
  const tableStart = wordDocStart + wordDocSectors;
  const totalSectors = tableStart + tableSectors;

  const out = Buffer.alloc((totalSectors + 1) * SECTOR, 0);

  // CFB Header (sector -1)
  Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]).copy(out, 0);
  out.writeUInt16LE(0x003e, 24);
  out.writeUInt16LE(3, 26); // major v3
  out.writeUInt16LE(0xfffe, 28);
  out.writeUInt16LE(9, 30); // sector shift 512
  out.writeUInt16LE(6, 32); // mini sector shift 64
  out.writeUInt32LE(1, 44); // FAT sector count
  out.writeUInt32LE(1, 48); // Directory first sector
  out.writeUInt32LE(4096, 56); // mini stream cutoff
  out.writeUInt32LE(END, 60); // first mini FAT
  out.writeUInt32LE(0, 64); // mini FAT count
  out.writeUInt32LE(END, 68); // first DIFAT
  out.writeUInt32LE(0, 72); // DIFAT count
  for (let i = 0; i < 109; i += 1) out.writeUInt32LE(i === 0 ? 0 : FREE, 76 + i * 4);

  // Sector 0: FAT
  const fatOffset = SECTOR;
  for (let i = 0; i < SECTOR / 4; i += 1) out.writeUInt32LE(FREE, fatOffset + i * 4);
  out.writeUInt32LE(0xfffffffd, fatOffset + 0 * 4); // FAT sector
  out.writeUInt32LE(END, fatOffset + 1 * 4); // Directory sector
  for (let i = 0; i < wordDocSectors; i += 1) {
    const next = i + 1 < wordDocSectors ? wordDocStart + i + 1 : END;
    out.writeUInt32LE(next, fatOffset + (wordDocStart + i) * 4);
  }
  for (let i = 0; i < tableSectors; i += 1) {
    const next = i + 1 < tableSectors ? tableStart + i + 1 : END;
    out.writeUInt32LE(next, fatOffset + (tableStart + i) * 4);
  }

  // Sector 1: Directory (3 entries: 0=Root Entry, 1=WordDocument, 2=0Table)
  const dirOffset = 2 * SECTOR;
  function writeDirEntry(idx, name, type, left, right, child, startSec, size) {
    const base = dirOffset + idx * 128;
    const nameBuf = Buffer.from(`${name}\0`, 'utf16le');
    nameBuf.copy(out, base);
    out.writeUInt16LE(nameBuf.length, base + 64);
    out.writeUInt8(type, base + 66);
    out.writeUInt8(1, base + 67); // black
    out.writeUInt32LE(left, base + 68);
    out.writeUInt32LE(right, base + 72);
    out.writeUInt32LE(child, base + 76);
    out.writeUInt32LE(startSec, base + 116);
    out.writeUInt32LE(size, base + 120);
  }
  writeDirEntry(0, 'Root Entry', 5, FREE, FREE, 1, END, 0);
  writeDirEntry(1, 'WordDocument', 2, FREE, 2, FREE, wordDocStart, wordDoc.length);
  writeDirEntry(2, '0Table', 2, FREE, FREE, FREE, tableStart, tableStream.length);

  // Copy stream payloads
  wordDoc.copy(out, (wordDocStart + 1) * SECTOR);
  tableStream.copy(out, (tableStart + 1) * SECTOR);

  return new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
}

test('high-risk and hazard sentence formatting matches specification', () => {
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

  const range = QhseLogic.formatHighRiskLine(
    {
      mode: 'range',
      startDay: '10',
      endDay: '12',
      partner: '',
      content: '开展合成管线保温维护作业',
      types: ['临时用电作业'],
      customType: '',
    },
    '11'
  );
  assert.equal(
    range,
    '11月10日到11月12日，开展合成管线保温维护作业，涉及临时用电作业，作业之前已办理危险作业许可，按照规范要求进行作业。'
  );

  const hz = QhseLogic.formatHazardLine(
    {
      day: '9',
      problem: '测试仪表接头微漏问题',
      action: '紧固接头并复检无泄漏。',
    },
    '11'
  );
  assert.equal(hz, '11月9日，处理测试仪表接头微漏问题，紧固接头并复检无泄漏，隐患消除。');

  // Avoid duplicating 隐患消除 when already typed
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

test('hazard stats auto-count and manual override behavior', () => {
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

  const reset = QhseLogic.getHazardCounts(hazards, { found: '', handled: '', remain: '' });
  assert.equal(reset.found, 2);
  assert.equal(reset.handled, 2);
  assert.equal(reset.remain, 0);
});

test('document model, fireDrill conditional append, plain text, and AI parsing', () => {
  const baseState = {
    year: '2026',
    month: '12',
    station: 'TEST1',
    highRisk: [],
    hazardOverride: { found: '', handled: '', remain: '' },
    hazards: [{ day: '5', problem: '测试阀门松动问题', action: '紧固后复测正常' }],
    includeIntro: true,
    security: ['• **对站内卫星电话进行充电测试，工作正常。**'],
    fireText: QhseLogic.DEFAULT_FIRE,
    fireDrill: '',
    policeText: QhseLogic.DEFAULT_POLICE,
  };

  const docNoDrill = QhseLogic.buildDocumentModel(baseState);
  assert.equal(docNoDrill.title, 'TEST1 站 12 月 QHSE 相关工作总结');
  assert.equal(docNoDrill.filename, 'TEST1站2026年12月QHSE相关工作总结.docx');
  assert.equal(docNoDrill.fireFull, QhseLogic.DEFAULT_FIRE);

  const docWithDrill = QhseLogic.buildDocumentModel({
    ...baseState,
    fireDrill: '开展了合成区消防实战演练。',
  });
  assert.equal(docWithDrill.fireFull, `${QhseLogic.DEFAULT_FIRE}开展了合成区消防实战演练。`);

  const plain = QhseLogic.buildPlainText(docWithDrill);
  assert.ok(!plain.includes('•'), 'plain text must not contain leading bullet');
  assert.ok(!plain.includes('*'), 'plain text must not contain markdown asterisks');
  assert.ok(plain.includes('本月无高风险作业。'));

  const parsedHr = QhseLogic.parseAiOutput(
    'highrisk',
    '1. 12月2日到12月4日，开展测试棚架搭设作业，涉及高处作业、吊装作业，作业之前已办理危险作业许可，按照规范要求进行作业。'
  );
  assert.equal(parsedHr.length, 1);
  assert.equal(parsedHr[0].mode, 'range');
  assert.equal(parsedHr[0].startDay, '2');
  assert.equal(parsedHr[0].endDay, '4');
  assert.deepEqual(parsedHr[0].types, ['高处作业', '吊装作业']);

  const draftJson = QhseLogic.serializeDraft(baseState, { highrisk: 'raw-1', hazard: '', security: '' });
  const restored = QhseLogic.parseDraft(draftJson);
  assert.equal(restored.station, 'TEST1');
  assert.equal(restored.rawNotes.highrisk, 'raw-1');
});

test('DOCX export structure matches A4 OOXML indentation and round-trips via DOCX import', async () => {
  const state = {
    year: '2026',
    month: '10',
    station: 'SYNTH',
    highRisk: [
      {
        mode: 'range',
        startDay: '2',
        endDay: '3',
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
    fireText: '合成消防沟通记录：每周例行检查消防设施均正常。',
    fireDrill: '',
    policeText: '合成警察沟通记录：加强日常安保管理与外来人员登记。',
  };

  const doc = QhseLogic.buildDocumentModel(state);
  const docxBytes = await QhseWord.buildDocxBuffer(doc, JSZip);
  assert.ok(docxBytes instanceof Uint8Array && docxBytes.length > 500);

  // Inspect OOXML package structure
  const zip = await JSZip.loadAsync(docxBytes);
  assert.ok(zip.file('[Content_Types].xml'));
  assert.ok(zip.file('_rels/.rels'));
  assert.ok(zip.file('word/_rels/document.xml.rels'));
  assert.ok(zip.file('word/styles.xml'));
  const docXml = await zip.file('word/document.xml').async('string');

  assert.ok(docXml.includes('w:w="11906" w:h="16838"'), 'A4 page size expected');
  assert.ok(docXml.includes('w:eastAsia="微软雅黑"') && docXml.includes('w:sz w:val="36"'), 'title font/size');
  assert.ok(docXml.includes('w:eastAsia="黑体"') && docXml.includes('w:firstLine="336"'), 'H1 first-line indent');
  assert.ok(docXml.includes('w:left="384" w:hanging="384"'), '01 flush hanging & 04 sub-title indent');
  assert.ok(docXml.includes('w:left="672" w:hanging="384"'), '02/03 nested hanging indent');
  assert.ok(docXml.includes('<w:ind w:left="384"/>'), '04 sub-body aligned to sub-title first char');
  assert.ok(docXml.includes('SYNTH 站 10 月 QHSE 相关工作总结'));

  // Import back as previous month .docx
  const imported = await QhseWord.parsePreviousReport(docxBytes, doc.filename, { JSZip, QhseLegacyDoc });
  assert.equal(imported.format, 'docx');
  assert.equal(imported.station, 'SYNTH');
  assert.equal(imported.fireText, '合成消防沟通记录：每周例行检查消防设施均正常。');
  assert.equal(imported.policeText, '合成警察沟通记录：加强日常安保管理与外来人员登记。');
  assert.equal(imported.highRiskRefs.length, 1);
  assert.equal(imported.hazardRefs.length, 1);
  assert.equal(imported.securityRefs.length, 1);
});

test('real binary OLE legacy .doc import extracts Section 4 and optional references', async () => {
  const syntheticParagraphs = [
    'SYNTH 站 9 月 QHSE 相关工作总结',
    '一、高风险作业开展情况',
    '1. 9月5日，开展合成阀门保养作业，涉及高处作业，作业之前已办理危险作业许可，按照规范要求进行作业。',
    '二、隐患治理情况',
    '本月新发现隐患1项，处理隐患（含以前发现的未处理隐患）1项：',
    '现存隐患0项及控制措施：',
    '1. 9月8日，处理合成仪表渗漏问题，更换密封圈后测试正常，隐患消除。',
    '三、社会安全四防措施以及风险防控主要工作简述',
    QhseLogic.FOUR_DEFENSE_INTRO,
    '1. 配合外委单位开展站场视频监控例行检查和维护。',
    '四、与消防队和警察的沟通及问题和信息反馈情况',
    '1. 与消防队沟通及情况反馈',
    '旧版DOC消防沟通正文：消防炮喷水测试正常。',
    '2. 与警察沟通及情况反馈',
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
