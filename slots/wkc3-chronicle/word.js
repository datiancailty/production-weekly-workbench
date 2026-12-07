/* Pure local OOXML (.docx) generator and previous-chronicle (.docx / .doc) parser for WKC3 Chronicle slot.
 * Uses local vendor/jszip.min.js and legacy.js; zero network requests.
 */
(() => {
  'use strict';

  function xmlEsc(str) {
    return String(str ?? '')
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function runProps({ font = 'DengXian', sz = 24, bold = false }) {
    const bTag = bold ? '<w:b/><w:bCs/>' : '';
    return (
      '<w:rPr>' +
      `<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:eastAsia="${font}" w:cs="${font}"/>` +
      bTag +
      `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>` +
      '<w:color w:val="000000"/>' +
      '</w:rPr>'
    );
  }

  function makeParagraph(text, options = {}) {
    const {
      pStyle = 'Normal',
      jc = 'left',
      before = 0,
      after = 330,
      line = 516,
      left = 0,
      firstLine = 0,
      font = 'DengXian',
      sz = 24,
      bold = false,
    } = options;

    // Strict OOXML CT_PPr child order: pStyle -> spacing -> ind -> jc
    const pPr =
      '<w:pPr>' +
      `<w:pStyle w:val="${pStyle}"/>` +
      `<w:spacing w:before="${before}" w:after="${after}" w:line="${line}" w:lineRule="auto"/>` +
      `<w:ind w:left="${left}" w:firstLine="${firstLine}"/>` +
      `<w:jc w:val="${jc}"/>` +
      '</w:pPr>';

    const rPr = runProps({ font, sz, bold });
    const lines = String(text ?? '').split('\n');
    const runs = lines
      .map((seg, idx) => {
        const br = idx > 0 ? '<w:br/>' : '';
        return `<w:r>${rPr}${br}<w:t xml:space="preserve">${xmlEsc(seg)}</w:t></w:r>`;
      })
      .join('');

    return `<w:p>${pPr}${runs}</w:p>`;
  }

  function buildDocumentXml(doc) {
    const paragraphs = [];

    paragraphs.push(
      makeParagraph(doc.title, {
        pStyle: 'Title',
        jc: 'center',
        before: 0,
        after: 450,
        line: 516,
        left: 0,
        firstLine: 0,
        font: 'DengXian',
        sz: 28,
        bold: true,
      })
    );

    const bodyStyle = {
      pStyle: 'Normal',
      jc: 'left',
      before: 0,
      after: 330,
      line: 516,
      left: 0,
      firstLine: 0,
      font: 'DengXian',
      sz: 24,
      bold: false,
    };

    const lines = Array.isArray(doc.lines) ? doc.lines : [];
    lines.forEach((line) => {
      paragraphs.push(makeParagraph(line, bodyStyle));
    });

    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:body>' +
      paragraphs.join('') +
      '<w:sectPr>' +
      '<w:pgSz w:w="11906" w:h="16838"/>' +
      '<w:pgMar w:top="1440" w:right="1800" w:bottom="1440" w:left="1800" w:header="851" w:footer="992" w:gutter="0"/>' +
      '</w:sectPr>' +
      '</w:body>' +
      '</w:document>'
    );
  }

  const CONTENT_TYPES_XML =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
    '</Types>';

  const ROOT_RELS_XML =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>';

  const DOC_RELS_XML =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '</Relationships>';

  const STYLES_XML =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:docDefaults>' +
    '<w:rPrDefault><w:rPr>' +
    '<w:rFonts w:ascii="DengXian" w:hAnsi="DengXian" w:eastAsia="DengXian" w:cs="DengXian"/>' +
    '<w:sz w:val="24"/><w:szCs w:val="24"/>' +
    '</w:rPr></w:rPrDefault>' +
    '<w:pPrDefault><w:pPr><w:spacing w:after="330" w:line="516" w:lineRule="auto"/></w:pPr></w:pPrDefault>' +
    '</w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal">' +
    '<w:name w:val="Normal"/>' +
    '</w:style>' +
    '<w:style w:type="paragraph" w:styleId="Title">' +
    '<w:name w:val="Title"/>' +
    '<w:basedOn w:val="Normal"/>' +
    '<w:pPr><w:spacing w:before="0" w:after="450" w:line="516" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr>' +
    '<w:rPr><w:rFonts w:ascii="DengXian" w:hAnsi="DengXian" w:eastAsia="DengXian" w:cs="DengXian"/><w:b/><w:bCs/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr>' +
    '</w:style>' +
    '</w:styles>';

  async function buildDocxBuffer(doc, JSZipCtor = globalThis.JSZip) {
    if (!JSZipCtor) throw new Error('本地 JSZip 未加载，无法生成 Word');
    const zip = new JSZipCtor();
    zip.file('[Content_Types].xml', CONTENT_TYPES_XML);
    zip.folder('_rels').file('.rels', ROOT_RELS_XML);
    const wordFolder = zip.folder('word');
    wordFolder.folder('_rels').file('document.xml.rels', DOC_RELS_XML);
    wordFolder.file('styles.xml', STYLES_XML);
    wordFolder.file('document.xml', buildDocumentXml(doc));
    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  }

  function decodeXmlEntities(text) {
    return text
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
      .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/&amp;/g, '&');
  }

  function extractParagraphsFromDocxXml(xmlText) {
    const paragraphs = [];
    const pMatches = xmlText.match(/<w:p\b[^>]*\/>|<w:p\b[\s\S]*?<\/w:p>/g) || [];
    for (const pXml of pMatches) {
      if (pXml.endsWith('/>')) {
        paragraphs.push('');
        continue;
      }
      const tokens = [];
      const re =
        /<w:t\b[^>]*\/>|<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*(?:\/>|><\/w:tab>)|<w:(?:br|cr)\b[^>]*(?:\/>|><\/w:(?:br|cr)>)/g;
      let m;
      while ((m = re.exec(pXml)) !== null) {
        if (m[1] !== undefined) tokens.push(decodeXmlEntities(m[1]));
        else if (m[0].startsWith('<w:tab')) tokens.push(' ');
        else if (m[0].startsWith('<w:br') || m[0].startsWith('<w:cr')) tokens.push('\n');
      }
      const joined = tokens.join('').replace(/\u00a0/g, ' ');
      joined.split('\n').forEach((line) => paragraphs.push(line));
    }
    return paragraphs;
  }

  function parseChronicleParagraphs(paragraphs, filename = '') {
    const result = {
      filePrefix: '',
      station: '',
      orgSubject: '',
      year: '',
      month: '',
      bodyLines: [],
    };

    const fileMatch = filename.match(/^(?:(\d+)\s+)?([A-Za-z0-9_-]+)\s*站\s*大事记\s*(\d{4})(\d{2})/);
    if (fileMatch) {
      result.filePrefix = fileMatch[1] || '';
      result.station = fileMatch[2];
      result.year = fileMatch[3];
      result.month = String(Number(fileMatch[4]));
    }

    let seenBody = false;
    for (const rawLine of paragraphs) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;
      if (!seenBody) {
        const titleMatch = trimmed.match(/^([A-Za-z0-9_-]+)\s*站\s*(?:(\d{4})\s*年\s*)?(\d{1,2})\s*月\s*大事记$/);
        if (titleMatch) {
          if (!result.station) result.station = titleMatch[1];
          if (titleMatch[2] && !result.year) result.year = titleMatch[2];
          if (!result.month) result.month = String(Number(titleMatch[3]));
          continue;
        }
      }
      seenBody = true;
      if (!result.orgSubject) {
        const subjMatch = trimmed.match(/中乌管道合资公司[（(]ATG[）)]\s*[A-Za-z0-9_-]+\s*站/);
        if (subjMatch) result.orgSubject = subjMatch[0];
      }
      result.bodyLines.push(trimmed);
    }

    return result;
  }

  async function parsePreviousChronicle(input, filename = '', deps = {}) {
    const bytes = input instanceof ArrayBuffer ? new Uint8Array(input) : input;
    if (!(bytes instanceof Uint8Array) || bytes.length < 4) {
      throw new Error('所选文件为空或格式无法识别');
    }

    const JSZipCtor = deps.JSZip || globalThis.JSZip;
    const legacyDoc = deps.ChronicleLegacyDoc || globalThis.ChronicleLegacyDoc;

    const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
    const isOle =
      bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;

    let paragraphs;
    let format;
    if (isZip) {
      if (!JSZipCtor) throw new Error('本地 JSZip 未加载，无法解析 .docx');
      const zip = await JSZipCtor.loadAsync(bytes);
      const docEntry = zip.file('word/document.xml');
      if (!docEntry) throw new Error('无效的 .docx 文件：缺少 word/document.xml');
      const xml = await docEntry.async('string');
      paragraphs = extractParagraphsFromDocxXml(xml);
      format = 'docx';
    } else if (isOle) {
      if (!legacyDoc) throw new Error('本地旧版 DOC 解析器未加载');
      paragraphs = legacyDoc.parse(bytes).paragraphs;
      format = 'doc';
    } else {
      throw new Error('仅支持标准 .docx 或 Word 97–2003 二进制 .doc 文件');
    }

    const parsed = parseChronicleParagraphs(paragraphs, filename);
    return { format, paragraphs, ...parsed };
  }

  const api = Object.freeze({
    buildDocumentXml,
    buildDocxBuffer,
    extractParagraphsFromDocxXml,
    parseChronicleParagraphs,
    parsePreviousChronicle,
  });

  globalThis.ChronicleWord = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
