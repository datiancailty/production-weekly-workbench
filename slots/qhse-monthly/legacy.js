/* Isolated browser-only Word 97–2003 binary DOC reader (MS-CFB / MS-DOC) for QHSE Monthly slot.
 * parse(ArrayBuffer | Uint8Array) -> { text, blocks, paragraphs }.
 */
(() => {
  'use strict';

  const END = 0xfffffffe;
  const FREE = 0xffffffff;
  const MAX = 32 * 1024 * 1024;

  function requireDoc(condition, message = '无效或损坏的旧版 .doc 文件') {
    if (!condition) throw new Error(message);
  }

  function reader(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const range = (p, n) => requireDoc(p >= 0 && n >= 0 && p + n <= bytes.length);
    return {
      u16(p) {
        range(p, 2);
        return view.getUint16(p, true);
      },
      u32(p) {
        range(p, 4);
        return view.getUint32(p, true);
      },
      slice(p, n) {
        range(p, n);
        return bytes.subarray(p, p + n);
      },
    };
  }

  function compound(bytes) {
    const h = reader(bytes);
    requireDoc(
      h.u32(0) === 0xe011cfd0 && h.u32(4) === 0xe11ab1a1,
      '不是标准 OLE 二进制 .doc 文件（若为 .docx 请直接以 .docx 导入）'
    );
    const major = h.u16(26);
    const shift = h.u16(30);
    requireDoc(
      ((major === 3 && shift === 9) || (major === 4 && shift === 12)) &&
        h.u16(28) === 0xfffe &&
        h.u16(32) === 6 &&
        h.u32(56) === 4096
    );
    const size = 2 ** shift;
    const count = bytes.length / size - 1;
    requireDoc(Number.isInteger(count) && count > 0);
    const sector = (id) => {
      requireDoc(id < count);
      return h.slice((id + 1) * size, size);
    };
    const fatCount = h.u32(44);
    const difCount = h.u32(72);
    requireDoc(fatCount > 0 && fatCount + difCount <= count);
    const fatIds = [];
    const seen = new Set();
    function addFat(id) {
      if (id === FREE) return;
      requireDoc(id < count && !seen.has(id) && fatIds.length < fatCount);
      seen.add(id);
      fatIds.push(id);
    }
    for (let i = 0; i < 109; i += 1) addFat(h.u32(76 + i * 4));
    let dif = h.u32(68);
    for (let i = 0; i < difCount; i += 1) {
      requireDoc(!seen.has(dif));
      const d = reader(sector(dif));
      seen.add(dif);
      for (let p = 0; p < size - 4; p += 4) addFat(d.u32(p));
      dif = d.u32(size - 4);
    }
    requireDoc(fatIds.length === fatCount && (!difCount || dif === END));
    const fat = new Uint32Array(count);
    fat.fill(FREE);
    let index = 0;
    for (const id of fatIds) {
      const f = reader(sector(id));
      for (let p = 0; p < size && index < count; p += 4) fat[index++] = f.u32(p);
    }
    requireDoc(index === count);

    function chain(start, length, unit, links, get) {
      const ids = [];
      const visited = new Set();
      const needed = length === null ? links.length : Math.ceil(length / unit);
      requireDoc(needed <= links.length);
      for (let id = start; id !== END; id = links[id]) {
        requireDoc(id < links.length && ids.length < needed && !visited.has(id));
        visited.add(id);
        ids.push(id);
      }
      requireDoc(length === null || ids.length === needed);
      const result = new Uint8Array(length ?? ids.length * unit);
      ids.forEach((id, i) => result.set(get(id).subarray(0, result.length - i * unit), i * unit));
      return result;
    }

    const regular = (start, length) => chain(start, length, size, fat, sector);
    const dirBytes = regular(h.u32(48), major === 4 ? h.u32(40) * size : null);
    const dir = reader(dirBytes);
    const streamSize = (p) => {
      requireDoc(major === 3 || dir.u32(p + 124) === 0);
      const length = dir.u32(p + 120);
      requireDoc(length <= bytes.length);
      return length;
    };
    requireDoc(dirBytes[66] === 5);
    const root = dir.u32(76);
    const streams = new Map();
    const visited = new Set();
    const stack = [root];
    const utf16 = new TextDecoder('utf-16le', { ignoreBOM: true });
    while (stack.length) {
      const id = stack.pop();
      if (id === FREE) continue;
      const p = id * 128;
      requireDoc(p + 128 <= dirBytes.length && !visited.has(id));
      visited.add(id);
      stack.push(dir.u32(p + 68), dir.u32(p + 72));
      if (dirBytes[p + 66] !== 2) continue;
      const n = dir.u16(p + 64);
      requireDoc(n >= 2 && n <= 64 && n % 2 === 0 && dir.u16(p + n - 2) === 0);
      const name = utf16.decode(dir.slice(p, n - 2)).toLowerCase();
      requireDoc(!streams.has(name));
      streams.set(name, p);
    }

    let mini;
    let miniFat;
    return (name) => {
      const p = streams.get(name.toLowerCase());
      requireDoc(p !== undefined, `缺少 ${name} 数据流`);
      const length = streamSize(p);
      const start = dir.u32(p + 116);
      if (!length) return new Uint8Array();
      if (length >= 4096) return regular(start, length);
      if (!mini) {
        mini = reader(regular(dir.u32(116), streamSize(0)));
        const table = regular(h.u32(60), h.u32(64) * size);
        const t = reader(table);
        miniFat = Uint32Array.from({ length: table.length / 4 }, (_, i) => t.u32(i * 4));
      }
      return chain(start, length, 64, miniFat, (id) => mini.slice(id * 64, 64));
    };
  }

  let compressedMap;
  const getCompressedMap = () =>
    (compressedMap ??= new TextDecoder('windows-1252').decode(
      Uint8Array.from({ length: 32 }, (_, i) => i + 0x80)
    ));

  function decodeCompressed(bytes) {
    const chunks = [];
    for (let p = 0; p < bytes.length; p += 8192) {
      let chunk = '';
      for (const b of bytes.subarray(p, p + 8192)) {
        chunk += b >= 0x80 && b <= 0x9f ? getCompressedMap()[b - 0x80] : String.fromCharCode(b);
      }
      chunks.push(chunk);
    }
    return chunks.join('');
  }

  function bodyText(stream) {
    const doc = reader(stream('WordDocument'));
    requireDoc(doc.u16(0) === 0xa5ec, '不支持的 Word 二进制格式');
    const version = doc.u16(2);
    const flags = doc.u16(10);
    requireDoc(!(flags & 0x8100), '暂不支持加密或混淆的 .doc 文件');
    requireDoc(version >= 0xc1, '不支持 Word 97 之前的 .doc 格式');
    const lw = 34 + doc.u16(32) * 2;
    const pairs = lw + 2 + doc.u16(lw) * 4;
    requireDoc(doc.u16(lw) >= 4 && doc.u16(pairs) > 33);
    const mainLength = doc.u32(lw + 14);
    requireDoc(mainLength <= MAX);
    const table = reader(stream(flags & 0x0200 ? '1Table' : '0Table'));
    const clx = reader(table.slice(doc.u32(pairs + 2 + 33 * 8), doc.u32(pairs + 6 + 33 * 8)));
    if (mainLength === 0) return '';
    let p = 0;
    let tag;
    for (;;) {
      tag = clx.slice(p, 1)[0];
      if (tag !== 1) break;
      const n = clx.u16(p + 1);
      clx.slice(p + 3, n);
      p += 3 + n;
    }
    requireDoc(tag === 2, 'DOC 缺少可解析的正文片段表');
    const n = clx.u32(p + 1);
    requireDoc(n >= 16 && (n - 4) % 12 === 0);
    const plc = reader(clx.slice(p + 5, n));
    const count = (n - 4) / 12;
    const chunks = [];
    let cp = plc.u32(0);
    requireDoc(cp === 0);
    for (let i = 0; i < count && cp < mainLength; i += 1) {
      const next = plc.u32((i + 1) * 4);
      const units = Math.min(next, mainLength) - cp;
      const fc = plc.u32((count + 1) * 4 + i * 8 + 2);
      const compressed = Boolean(fc & 0x40000000);
      const offset = fc & 0x3fffffff;
      requireDoc(next > cp && !(fc & 0x80000000) && (!compressed || offset % 2 === 0));
      const data = doc.slice(compressed ? offset / 2 : offset, units * (compressed ? 1 : 2));
      if (compressed) {
        chunks.push(decodeCompressed(data));
      } else {
        const r = reader(data);
        for (let j = 0; j < units; j += 8192) {
          let chunk = '';
          for (let k = j; k < Math.min(j + 8192, units); k += 1) {
            chunk += String.fromCharCode(r.u16(k * 2));
          }
          chunks.push(chunk);
        }
      }
      cp = next;
    }
    requireDoc(cp >= mainLength);
    return chunks.join('');
  }

  function cleanParagraphText(raw) {
    // Strip Word field codes (\x13 ... \x14 visible \x15) and non-printable control chars.
    const noFields = raw.replace(/\x13[^\x14\x15]*\x14([^\x15]*)\x15/g, '$1').replace(/[\x13\x14\x15]/g, '');
    return noFields
      .replace(/\x0b/g, '\n')
      .replace(/[\x00-\x08\x0c\x0e-\x1f]/g, '')
      .replace(/\u00a0/g, ' ')
      .trim();
  }

  function blocksFromText(text) {
    const blocks = [];
    let start = 0;
    for (let i = 0; i < text.length; i += 1) {
      if (text[i] === '\x07') {
        blocks.push({ type: 'cell', text: text.slice(start, i) });
      } else if (text[i] === '\r') {
        if (text[i + 1] === '\x07') continue;
        blocks.push({ type: 'paragraph', text: text.slice(start, i) });
      } else {
        continue;
      }
      start = i + 1;
    }
    if (start < text.length) blocks.push({ type: 'paragraph', text: text.slice(start) });
    return blocks;
  }

  function parse(input) {
    const bytes = input instanceof ArrayBuffer ? new Uint8Array(input) : input;
    requireDoc(bytes instanceof Uint8Array, '输入必须是 ArrayBuffer 或 Uint8Array');
    requireDoc(bytes.length > 0 && bytes.length <= MAX, '文件大小超出支持范围');
    const stream = compound(bytes);
    const text = bodyText(stream);
    const blocks = blocksFromText(text);
    const paragraphs = blocks
      .flatMap((b) => cleanParagraphText(b.text).split('\n'))
      .map((line) => line.trim())
      .filter(Boolean);
    return { text, blocks, paragraphs };
  }

  const api = Object.freeze({ parse });
  globalThis.QhseLegacyDoc = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
