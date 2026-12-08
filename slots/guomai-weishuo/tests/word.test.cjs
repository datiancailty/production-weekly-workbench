'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const JSZip = require('../vendor/jszip.min.js');
const word = require('../word.js');

const base = '合成甲';
const photos = [
  { name: '甲-01.jpg', file: new Blob([Uint8Array.of(0, 255, 128, 10, 13)]) },
  { name: '乙-02.png', file: new Blob([Uint8Array.of(127, 0, 201)]) },
];
const bundleOf = () => word.buildBundle(base, photos, '测试甲', '测试乙');
const readZip = bytes => JSZip.loadAsync(bytes, { checkCRC32: true });
const listed = zip => Object.keys(zip.files).sort();

test('CJS 与全局对象暴露同一组接口，无需注入 JSZip', () => {
  assert.strictEqual(word, globalThis.WeishuoWord);
  assert.deepEqual(Object.keys(word).sort(), ['buildBundle', 'buildDocx', 'buildOuterZip', 'writeFolder']);
});

test('DOCX 入口、正文换行与空段、字号、缩进、署名及版心', async () => {
  const bytes = await word.buildDocx('  甲<&>"\'𠀀\t尾  \r\n\r\n乙\x00\x07\ufffe\uffff\ud800\n丙\r丁', ' 签&名 ');
  assert.ok(bytes instanceof Uint8Array);
  const zip = await readZip(bytes);
  assert.match(await zip.file('[Content_Types].xml').async('string'), /PartName="\/word\/document.xml" ContentType="application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document\.main\+xml"/);
  assert.match(await zip.file('_rels/.rels').async('string'), /relationships\/officeDocument" Target="word\/document.xml"/);
  const xml = await zip.file('word/document.xml').async('string');
  const ps = xml.match(/<w:p>[\s\S]*?<\/w:p>/g);
  assert.deepEqual(ps.map(p => [...p.matchAll(/<w:t xml:space="preserve">([^<]*)<\/w:t>|<w:tab\/>/g)]
    .map(m => m[1] ?? '\t').join('')), ['  甲&lt;&amp;&gt;&quot;&apos;𠀀\t尾  ', '', '乙', '丙', '丁', '', ' 签&amp;名 ']);
  for (const [i, p] of ps.entries()) {
    assert.match(p, /<w:jc w:val="left"\/>/);
    assert.match(p, i < 5 ? /<w:ind w:firstLine="560" w:firstLineChars="200"\/>/ : /<w:ind w:firstLine="0"\/>/);
    for (const props of p.matchAll(/<w:rPr>([\s\S]*?)<\/w:rPr>/g)) {
      for (const attr of ['ascii', 'hAnsi', 'eastAsia', 'cs']) assert.ok(props[1].includes(`w:${attr}="DengXian"`));
      assert.match(props[1], /<w:sz w:val="28"\/><w:szCs w:val="28"\/>/);
    }
    assert.match(p, /<w:rPr>/);
  }
  assert.match(xml, /<w:pgSz w:w="11906" w:h="16838"\/>/);
  assert.match(xml, /<w:pgMar w:top="1440" w:right="1800" w:bottom="1440" w:left="1800" w:header="851" w:footer="992" w:gutter="0"\/>/);
  assert.doesNotMatch(xml, /<w:numPr|\u2022/);
});

test('UTF-8 文件名；照片、Word、内层 ZIP 在两层目录中逐字节一致', async () => {
  const bundle = await bundleOf();
  const names = [...photos.map(p => p.name), `${base}.docx`];
  assert.deepEqual(bundle.entries.map(f => f.name), names);
  for (const [i, photo] of photos.entries()) {
    assert.deepEqual(bundle.entries[i].bytes, new Uint8Array(await photo.file.arrayBuffer()));
  }
  assert.ok((await readZip(bundle.entries.at(-1).bytes)).file('word/document.xml'));
  assert.ok(bundle.innerZip instanceof Uint8Array);
  const inner = await readZip(bundle.innerZip);
  assert.deepEqual(listed(inner), names.slice().sort());
  const outerBytes = await word.buildOuterZip(base, bundle);
  assert.ok(outerBytes instanceof Uint8Array);
  const outer = await readZip(outerBytes);
  const root = `${base}/`;
  assert.deepEqual(listed(outer), [root, ...names.map(n => root + n), `${root}${base}.zip`].sort());
  for (const { name, bytes } of bundle.entries) {
    assert.ok(bytes instanceof Uint8Array);
    assert.deepEqual(await inner.file(name).async('uint8array'), bytes);
    assert.deepEqual(await outer.file(root + name).async('uint8array'), bytes);
  }
  assert.deepEqual(await outer.file(`${root}${base}.zip`).async('uint8array'), bundle.innerZip);
});

test('无照片时内层只含 Word；拒绝路径与同名条目，不静默覆盖', async () => {
  const empty = await word.buildBundle(base, [], '', '');
  assert.deepEqual(listed(await readZip(empty.innerZip)), [`${base}.docx`]);
  for (const name of [`${base}.docx`, `${base}.ZIP`, photos[0].name]) {
    await assert.rejects(word.buildBundle(base, [photos[0], { ...photos[1], name }], '', ''), /重名/);
  }
  for (const name of ['../a', 'a\\b', '..']) {
    await assert.rejects(word.buildBundle(base, [{ ...photos[0], name }], '', ''), /单个文件名/);
    await assert.rejects(word.buildOuterZip(name, empty), /单个文件名/);
  }
});

function missing() {
  return new DOMException('synthetic: absent', 'NotFoundError');
}

// 仅在 close 时保存，以便区分拿到了句柄、写入暂存和写入成功。
function memoryParent({ fail, error } = {}) {
  const directories = new Map();
  const calls = [];
  return {
    directories, calls,
    async getDirectoryHandle(path, { create }) {
      calls.push([path, create]);
      if (!directories.has(path)) {
        if (!create) throw missing();
        directories.set(path, new Map());
      }
      const files = directories.get(path);
      return {
        async getFileHandle(name, opts) {
          assert.deepEqual(opts, { create: true });
          if (fail === 'getFileHandle') throw error;
          return {
            async createWritable() {
              if (fail === 'createWritable') throw error;
              let pending;
              return {
                async write(bytes) {
                  if (fail === 'write') throw error;
                  pending = bytes.slice();
                },
                async close() {
                  if (fail === 'close') throw error;
                  files.set(name, pending);
                },
                async abort() { calls.push(['abort', name]); },
              };
            },
          };
        },
      };
    },
  };
}

test('写入目录含照片、Word 与同名内层 ZIP，内容与 bundle 一致', async () => {
  const bundle = await bundleOf();
  const parent = memoryParent();
  await word.writeFolder(parent, base, bundle);
  assert.deepEqual(parent.calls, [[base, false], [base, true]]);
  assert.deepEqual([...parent.directories.keys()], [base]);
  assert.deepEqual(parent.directories.get(base), new Map([
    ...bundle.entries.map(f => [f.name, f.bytes]), [`${base}.zip`, bundle.innerZip],
  ]));
});

test('同名目录（即使为空）拒绝写入，已有文件和照片不变', async () => {
  const bundle = await bundleOf();
  for (const old of [[], [['旧照片.jpg', Uint8Array.of(11)], [`${base}.docx`, Uint8Array.of(12)]]]) {
    const parent = memoryParent();
    parent.directories.set(base, new Map(old));
    await assert.rejects(word.writeFolder(parent, base, bundle), new RegExp(`文件夹「${base}」已存在`));
    assert.deepEqual(parent.calls, [[base, false]]);
    assert.deepEqual([...parent.directories.get(base)], old);
  }
});

test('同名文件、探测权限不足不能当作目录可创建', async () => {
  const bundle = await bundleOf();
  for (const reason of ['TypeMismatchError', 'NotAllowedError']) {
    const error = new DOMException('synthetic', reason);
    const parent = { async getDirectoryHandle(name, opts) {
      assert.deepEqual([name, opts], [base, { create: false }]);
      throw error;
    } };
    await assert.rejects(word.writeFolder(parent, base, bundle),
      reason === 'TypeMismatchError' ? new RegExp(`同名文件「${base}」`) : e => e === error);
  }
});

test('句柄、写入和关闭失败均向调用者报错，写入失败会中止流', async () => {
  const bundle = await bundleOf();
  for (const fail of ['getFileHandle', 'createWritable', 'write', 'close']) {
    const error = new Error(`synthetic: ${fail}`);
    const parent = memoryParent({ fail, error });
    await assert.rejects(word.writeFolder(parent, base, bundle), e => e === error);
    assert.equal(parent.directories.get(base).size, 0);
    if (fail === 'write') assert.deepEqual(parent.calls.at(-1), ['abort', photos[0].name]);
  }
});
