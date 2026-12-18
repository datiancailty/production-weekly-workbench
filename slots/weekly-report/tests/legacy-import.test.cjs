const {test} = require('node:test');
const assert = require('node:assert/strict');
global.window = global;
require('../browser.js');
require('../legacy.js');

// In-memory CFB v3: FAT, directory, then two 4096-byte regular streams.
function binaryDoc(cells) {
  const text = cells.join('\x07');
  const bytes = Buffer.alloc(19 * 512);
  const sector = id => bytes.subarray((id + 1) * 512);
  const FREE = 0xffffffff, END = 0xfffffffe;
  bytes.write('d0cf11e0a1b11ae1', 0, 'hex');
  bytes.writeUInt16LE(0x3e, 24);
  bytes.writeUInt16LE(3, 26);
  bytes.writeUInt16LE(0xfffe, 28);
  bytes.writeUInt16LE(9, 30);
  bytes.writeUInt16LE(6, 32);
  bytes.writeUInt32LE(1, 44);
  bytes.writeUInt32LE(1, 48);
  bytes.writeUInt32LE(4096, 56);
  bytes.writeUInt32LE(END, 60);
  bytes.writeUInt32LE(END, 68);
  bytes.fill(0xff, 80, 512);
  const fat = sector(0);
  fat.fill(0xff, 0, 512);
  fat.writeUInt32LE(0xfffffffd, 0);
  fat.writeUInt32LE(END, 4);
  for (const start of [2, 10]) {
    for (let i = start; i < start + 8; i++) fat.writeUInt32LE(i === start + 7 ? END : i + 1, i * 4);
  }
  function entry(id, name, start) {
    const dir = sector(1).subarray(id * 128);
    dir.writeUInt16LE(dir.write(name + '\0', 'utf16le'), 64);
    dir[66] = id ? 2 : 5;
    dir[67] = 1;
    dir.writeUInt32LE(id === 1 ? 2 : FREE, 68);
    dir.writeUInt32LE(FREE, 72);
    dir.writeUInt32LE(id ? FREE : 1, 76);
    dir.writeUInt32LE(start, 116);
    dir.writeUInt32LE(id ? 4096 : 0, 120);
  }
  entry(0, 'Root Entry', END);
  entry(1, 'WordDocument', 2);
  entry(2, '0Table', 10);

  // Word 97 FIB and CLX with a single UTF-16 main-story piece at byte 1024.
  const word = sector(2).subarray(0, 4096), table = sector(10);
  word.writeUInt16LE(0xa5ec, 0);
  word.writeUInt16LE(0xc1, 2);
  word.writeUInt16LE(14, 32);
  word.writeUInt16LE(22, 62);
  word.writeUInt32LE(text.length, 76);
  word.writeUInt16LE(93, 152);
  word.writeUInt32LE(21, 422);
  table[0] = 2;
  table.writeUInt32LE(16, 1);
  table.writeUInt32LE(text.length, 9);
  table.writeUInt32LE(1024, 15);
  assert.equal(word.write(text, 1024, 'utf16le'), text.length * 2);
  return bytes;
}

function reportCells(drainRows = 1) {
  const cells = [];
  const row = (...values) => cells.push(...values, '');
  row('2026年第2期\r（2026年1月4日～2026年1月10日）\r站场', '机组', '运行状态', '', '', '', '运行时间', '距上次故障停机的运行时间', '不备用的原因');
  row('', '', '', '', '', '', '本周', '总累计', '', '');
  row('测试站', 'CC401', '运行', '168', '', '', '', '101', '21', '备用');
  row('', 'CC402', '备用', '168', '', '', '', '102', '22', '运行');
  row('', 'CC403', '运行', '168', '', '', '', '103', '23', '');
  cells.length = 156; // Unused stop, fault and leak tables.
  row('序号', '管段', '场站', '作业日期', '作业位置及描述');
  for (let i = 1; i <= drainRows; i++) row(String(i), `测试段${i}`, '', '', '');
  row('全线排污量统计');
  row('场站', '本周', '本月', '本年', '历年');
  row('测试站', '', '', '', '液体12 m³');
  row('', '', '', '', '粉尘3 kg');
  row('站场', '协调事项');
  row('测试站', '');
  row('站场', '空压机时间统计');
  row('测试站', '空压机A机累计运行1小时\r空压机B机累计运行2小时');
  row('燃气发电机', '运行状态', '运行时间', '故障原因');
  row('', '', '本周', '总计', '');
  for (const unit of ['1#燃气发电机', '2#燃气发电机', '3#燃气发电机', '柴油发电机']) row(unit, '备用', '', '16', '');
  row('站场', '机组', '日期/时间', '故障停机原因', '处理办法及结果', '备注');
  for (let i = 0; i < 4; i++) row('', '', '', '', '', '');
  row('站场', '本周地温检测情况');
  row('测试站', '');
  row('序号', '站场', '压缩机组可用率', '', '', '', '', '');
  row('1', '测试站', '', '', '', '', '', '');
  row('站场', '本周重点完成工作');
  row('测试站', '下周重点工作安排\r本周表内的文字不可带入');
  row('十、下周重点工作安排\r压气站', '下周重点工作安排');
  row('测试站', '1、测试甲\r2、测试乙\x0b3、测试丙\r\r4、测试丁\r');
  cells.push('附件说明\r下周重点工作安排\r附件文字不可带入\r');
  return cells;
}

for (const count of [1, 2]) test(`binary DOC: compressor states and work lines with ${count} drain row(s)`, () => {
  const cells = reportCells(count), bytes = binaryDoc(cells);
  assert.equal(ReportLegacy.parse(bytes).text, cells.join('\x07'));
  const data = ReportLegacy.importData(bytes);
  assert.deepEqual(data.compressors.map(r => [r.unit, r.status, r.total, r.since_fault]), [
    ['CC401', '运行', '101', '21'], ['CC402', '备用', '102', '22'], ['CC403', '运行', '103', '23']
  ]);
  assert.equal(data.next_work, '1、测试甲\n2、测试乙\n3、测试丙\n\n4、测试丁');
  assert.equal(data.previous_analysis.drain.details.length, count);
  assert.equal(data.previous_analysis.drain.liquid[3], 12);
});

test('binary DOC: blank and unrecognized states stay distinct; blank work never borrows another cell', () => {
  const cells = reportCells();
  cells[23] = '';
  cells[34] = '检修中';
  cells[304] = '\r\x0b ';
  const data = ReportLegacy.importData(binaryDoc(cells));
  assert.deepEqual(data.compressors.map(r => r.status), ['', '检修中', '运行']);
  assert.equal(data.next_work, '');
});

test('binary DOC: mismatched headers, shifted rows and missing row markers cannot supply optional fields', () => {
  const cells = reportCells();
  cells[2] = '其他栏目';
  cells[301] = '本周重点完成工作';
  const data = ReportLegacy.importData(binaryDoc(cells));
  assert.deepEqual(data.compressors.map(r => r.status), ['', '', '']);
  assert.equal(data.next_work, '');
  const shifted = reportCells();
  shifted.splice(300, 0, '站场', '其他栏目', '');
  assert.equal(ReportLegacy.importData(binaryDoc(shifted)).next_work, '');
  for (const marker of [299, 302, 305]) {
    const broken = reportCells();
    broken[marker] = '多余单元格';
    assert.equal(ReportLegacy.importData(binaryDoc(broken)).next_work, '');
  }
  assert.equal(ReportLegacy.importData(binaryDoc(reportCells().slice(0, 306))).next_work, '');
});
