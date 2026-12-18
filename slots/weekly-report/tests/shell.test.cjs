const assert = require('node:assert/strict');
const {once} = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {JSDOM} = require('jsdom');

const root = path.resolve(__dirname, '../../..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const shell = fs.readFileSync(path.join(root, 'shell/shell.js'), 'utf8');

function workbench(t) {
  const {window} = new JSDOM(html, {url: 'https://workbench.test/', runScripts: 'outside-only'});
  t.after(() => window.close());
  for (const frame of window.document.querySelectorAll('iframe')) {
    frame.contentDocument.write('<textarea></textarea>');
  }
  window.eval(shell);
  const frame = slot => window.document.getElementById(`slotFrame-${slot}`);
  const prompts = () => !window.dispatchEvent(new window.Event('beforeunload', {cancelable: true}));
  return {window, frame, prompts};
}

test('file selection and both PAT controls leave the workbench clean', t => {
  const {window, frame, prompts} = workbench(t);
  assert.equal(prompts(), false);
  const doc = frame('weekly-report').contentDocument;
  doc.body.innerHTML = '<input type="file"><input type="password" id="githubPatInput"><input type="password" data-pat-input="highrisk">';
  for (const field of doc.querySelectorAll('input')) {
    for (const type of ['input', 'change']) field.dispatchEvent(new window.Event(type, {bubbles: true}));
  }
  assert.equal(prompts(), false);
});

for (const [slot, type] of [
  ['weekly-report', 'input'], ['qhse-monthly', 'change'],
  ['wkc3-chronicle', 'input'], ['guomai-weishuo', 'change'],
]) {
  test(`${slot} ${type} prompts on exit and survives tab switches`, t => {
    const {window, frame, prompts} = workbench(t);
    const select = key => window.document.querySelector(`[data-slot="${key}"]`).click();
    select(slot);
    assert.equal(prompts(), false);
    const doc = frame(slot).contentDocument;
    const field = doc.querySelector('textarea');
    field.value = '测试';
    field.dispatchEvent(new window.Event(type, {bubbles: true}));
    assert.equal(prompts(), true);
    select(slot === 'weekly-report' ? 'qhse-monthly' : 'weekly-report');
    assert.equal(frame(slot).hidden, true);
    select(slot);
    assert.equal(frame(slot).contentDocument, doc);
    assert.equal(doc.querySelector('textarea').value, '测试');
    assert.equal(prompts(), true);
  });
}

test('the shell also watches the replacement document after iframe load', async t => {
  const {window, frame, prompts} = workbench(t);
  const weekly = frame('weekly-report');
  assert.equal(weekly.getAttribute('src'), './slots/weekly-report/index.html?v=0.4.5');
  const previous = weekly.contentDocument;
  const loaded = once(weekly, 'load');
  weekly.src = 'about:blank';
  await loaded;
  assert.notEqual(weekly.contentDocument, previous);
  assert.equal(prompts(), false);
  const input = weekly.contentDocument.createElement('input');
  weekly.contentDocument.body.append(input);
  input.dispatchEvent(new window.Event('change', {bubbles: true}));
  assert.equal(prompts(), true);
});
