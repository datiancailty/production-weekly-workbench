// Run with Node 22+ and jsdom available on NODE_PATH.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {JSDOM} = require('jsdom');
const JSZip = require('../vendor/jszip.min.js');

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const MAIN = 'word/document.xml';

function setup(t) {
  const {window} = new JSDOM('', {runScripts: 'outside-only'});
  t.after(() => window.close());
  Object.assign(window, {JSZip, TextDecoder, ArrayBuffer, Uint8Array, DataView, Blob});
  // browser.js supplies ReportDates.period; no editor initialization or template binding.
  for (const file of ['default-template.js', 'browser.js', 'word.js']) {
    window.eval(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'));
  }
  return window;
}

async function documentXml(window, zip) {
  const xml = await zip.file(MAIN).async('string');
  const doc = new window.DOMParser().parseFromString(xml, 'application/xml');
  assert.equal(doc.documentElement.localName, 'document');
  return doc;
}

async function exportXml(window, data, bytes = Uint8Array.from(Buffer.from(window.ReportDefaultTemplate, 'base64')).buffer) {
  const {blob} = await window.ReportWord.exportDocx(bytes, {year: 2026, issue: 30, ...data});
  return documentXml(window, await JSZip.loadAsync(await blob.arrayBuffer()));
}

const children = (node, name) => Array.from(node.children).filter(el => el.namespaceURI === W && el.localName === name);
const text = node => Array.from(node.getElementsByTagNameNS(W, 't'), t => t.textContent).join('');
const props = p => children(p, 'pPr')[0];
function cell(doc, table, row, column) {
  const tbl = doc.getElementsByTagNameNS(W, 'tbl')[table];
  return children(children(tbl, 'tr')[row], 'tc')[column];
}

test('public date formatters preserve blanks, legacy text and local clock time', t => {
  const {reportDate, faultDateTime} = setup(t).ReportWord;
  for (const blank of ['', ' \t ', null, undefined]) {
    assert.equal(reportDate(blank), '');
    assert.equal(faultDateTime(blank), '');
  }
  assert.equal(reportDate(' 2024/2/29 '), '2024.02.29');
  assert.equal(reportDate('2026-02-29'), '2026-02-29');
  assert.equal(reportDate('待定'), '待定');
  assert.equal(faultDateTime('2026-07-20T00:03:59.123'), '2026.07.20 00:03');
  assert.equal(faultDateTime(' 2026/7/20  8:05 '), '2026.07.20 08:05');
  assert.equal(faultDateTime('2026.07.20 23:59'), '2026.07.20 23:59');
  assert.equal(faultDateTime('时间待核'), '时间待核');
});

test('direct export formats leak, both drain rows and all five fault times only in their date fields', async t => {
  const window = setup(t);
  const data = {
    leak_detail: {date: '2026-07-19', status: '2026-07-20'},
    drain_detail: {date: '2026-07-20'},
    drain_detail2: {date: '2026/7/21', description: '2026-07-22'},
    normal_stops: {'机组01': [{date: '待定', stop: '08:05'}]},
    compressor_fault: {unit: '机组01', datetime: '2026-07-20T00:03', reason: '2026-07-20T01:04'},
    generator_faults: {
      '1#燃气发电机': {datetime: '2026-07-21T08:09'},
      '2#燃气发电机': {datetime: '2026-07-22T12:34:56'},
      '3#燃气发电机': {datetime: '2026-07-23 13:14'},
      '柴油发电机': {datetime: '2026-07-24T23:59', remark: '2026-07-25T00:00'}
    }
  };
  const original = structuredClone(data);
  const doc = await exportXml(window, data);
  const field = (...address) => text(cell(doc, ...address));
  assert.equal(doc.getElementsByTagNameNS(W, 'tbl').length, 13);
  assert.equal(field(3, 2, 1), '2026.07.19');
  assert.equal(field(3, 2, 2), '2026-07-20');
  // Merged grid columns leave the drain date in the fourth physical cell.
  assert.equal(field(4, 1, 3), '2026.07.20');
  assert.equal(field(4, 2, 3), '2026.07.21');
  assert.equal(field(4, 2, 4), '2026-07-22');
  assert.equal(field(2, 1, 2), '2026.07.20 00:03');
  assert.equal(field(2, 1, 3), '2026-07-20T01:04');
  assert.deepEqual([1, 2, 3, 4].map(r => field(8, r, 2)), [
    '2026.07.21 08:09', '2026.07.22 12:34', '2026.07.23 13:14', '2026.07.24 23:59'
  ]);
  assert.equal(field(8, 4, 5), '2026-07-25T00:00');
  assert.equal(field(1, 2, 0), '');
  assert.equal(field(1, 2, 1), '08:05');
  assert.deepEqual(data, original);
});

test('only direct numbering in the two work cells is removed, including blank and cloned paragraphs', async t => {
  const window = setup(t);
  const zip = await JSZip.loadAsync(window.ReportDefaultTemplate, {base64: true});
  const template = await documentXml(window, zip);
  const paragraphs = (doc, ...address) => children(cell(doc, ...address), 'p');
  const work = ['第一行', '', '第三行'];
  const next = Array.from({length: paragraphs(template, 12, 1, 1).length + 2}, (_, i) => `安排${i + 1}`);
  const first = props(paragraphs(template, 11, 1, 1)[0]);
  const number = children(first, 'numPr')[0];
  // The public template has no numbered neighbor cells. Seed controls in memory only.
  const controls = [[11, 1, 0], [12, 0, 1], [5, 1, 1]];
  for (const address of controls) props(paragraphs(template, ...address)[0]).prepend(number.cloneNode(true));
  const change = template.createElementNS(W, 'w:pPrChange');
  change.append(first.cloneNode(true));
  first.append(change);
  zip.file(MAIN, new window.XMLSerializer().serializeToString(template));
  const doc = await exportXml(window, {work_text: work.join('\n'), next_work: next.join('\n')},
    await zip.generateAsync({type: 'arraybuffer'}));

  for (const [table, lines] of [[11, work], [12, next]]) {
    const before = paragraphs(template, table, 1, 1);
    const after = paragraphs(doc, table, 1, 1);
    assert.equal(after.length, Math.max(before.length, lines.length));
    after.forEach((p, i) => {
      const expected = props(before[Math.min(i, before.length - 1)]).cloneNode(true);
      for (const num of children(expected, 'numPr')) num.remove();
      assert.equal(text(p), lines[i] ?? '');
      assert.equal(children(props(p), 'numPr').length, 0);
      assert.ok(props(p).isEqualNode(expected), `table ${table}, paragraph ${i}: other formatting changed`);
    });
  }
  for (const address of controls) {
    const expected = props(paragraphs(template, ...address)[0]);
    assert.ok(props(paragraphs(doc, ...address)[0]).isEqualNode(expected), `changed control cell ${address}`);
  }
});
