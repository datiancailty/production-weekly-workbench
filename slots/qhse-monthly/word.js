/* Pure local OOXML (.docx) generator and previous-report (.docx / .doc) parser for QHSE Monthly slot.
 * Uses local vendor/jszip.min.js and legacy.js; zero network requests.
 */
(() => {
  'use strict';

  const FOUR_DEFENSE_INTRO =
    '人防：恐怖袭击演练，社会安全检查等。物防：安装阻车器、减速水泥墩等。技防：周界报警，视频监控系统维修、升级，故障等。信息防：场站及管道周边社会安全信息等。分包商/临时外来人员到站工作情况（不含 waterson，DIV 等长期分包商）。';

  function xmlEsc(str) {
    return String(str ?? '')
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function runProps({ eastAsia, ascii, sz, bold = false }) {
    const bTag = bold ? '<w:b/><w:bCs/>' : '';
    return (
      '<w:rPr>' +
      `<w:rFonts w:ascii="${ascii}" w:hAnsi="${ascii}" w:eastAsia="${eastAsia}" w:cs="${ascii}"/>` +
      bTag +
      `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>` +
      '<w:color w:val="000000"/>' +
      '</w:rPr>'
    );
  }

  function makeParagraph(text, options) {
    const {
      pStyle = 'Normal',
      outlineLvl = null,
      jc = 'both',
      before = 0,
      after = 120,
      line = 420,
      left = 0,
      hanging = 0,
      firstLine = 0,
      eastAsia = 'SimSun',
      ascii = 'SimSun',
      sz = 24,
      bold = false,
    } = options;

    const indAttrs = [`w:left="${left}"`];
    if (hanging) indAttrs.push(`w:hanging="${hanging}"`);
    else indAttrs.push(`w:firstLine="${firstLine}"`);
    const indTag = `<w:ind ${indAttrs.join(' ')}/>`;

    const outlineTag = outlineLvl !== null ? `<w:outlineLvl w:val="${outlineLvl}"/>` : '';
    const pPr =
      '<w:pPr>' +
      `<w:pStyle w:val="${pStyle}"/>` +
      outlineTag +
      `<w:spacing w:before="${before}" w:after="${after}" w:line="${line}" w:lineRule="auto"/>` +
      indTag +
      `<w:jc w:val="${jc}"/>` +
      '</w:pPr>';

    const rPr = runProps({ eastAsia, ascii, sz, bold });
    const lines = String(text ?? '').split('\n');
    const runs = lines
      .map((seg, idx) => {
        const br = idx > 0 ? '<w:br/>' : '';
        return `<w:r>${rPr}${br}<w:t xml:space="preserve">${xmlEsc(seg)}</w:t></w:r>`;
      })
      .join('');

    return `<w:p>${pPr}${runs}</w:p>`;
  }

  // Paragraph presets aligned with qhse-monthly-ui-preview.html A4 preview:
  // - Title: centered, SimHei 18pt (36 half-pts), Title style
  // - H1: SimHei bold 12pt (24 half-pts), Heading1 (outlineLvl=0), first-line indent 1.4em (336 twips)
  // - Flush: SimSun 12pt, left=0 firstLine=0 (02 stats two lines, 03 intro, empty fallback)
  // - 01 list: SimSun 12pt, flush hanging indent (left=384, hanging=384 => 1.6em)
  // - 02/03 list: SimSun 12pt, nested hanging indent (left=672, hanging=384 => 2.8em / -1.6em)
  // - 04 sub-title: SimSun 12pt, Heading2 (outlineLvl=1), flush hanging indent (left=384, hanging=384)
  // - 04 sub-body: SimSun 12pt, aligned to sub-title first char (left=384, firstLine=0)
  function buildDocumentXml(doc) {
    const paragraphs = [];

    paragraphs.push(
      makeParagraph(doc.title, {
        pStyle: 'Title',
        jc: 'center',
        before: 0,
        after: 480,
        line: 360,
        left: 0,
        firstLine: 0,
        eastAsia: 'SimHei',
        ascii: 'SimHei',
        sz: 36,
        bold: false,
      })
    );

    const h1Style = {
      pStyle: 'Heading1',
      outlineLvl: 0,
      jc: 'left',
      before: 240,
      after: 120,
      line: 420,
      left: 0,
      firstLine: 336,
      eastAsia: 'SimHei',
      ascii: 'SimHei',
      sz: 24,
      bold: true,
    };
    const flushStyle = { pStyle: 'Normal', jc: 'both', before: 0, after: 100, line: 420, left: 0, firstLine: 0 };
    const listFlushStyle = { pStyle: 'Normal', jc: 'both', before: 0, after: 100, line: 420, left: 384, hanging: 384 };
    const listNestedStyle = { pStyle: 'Normal', jc: 'both', before: 0, after: 100, line: 420, left: 672, hanging: 384 };
    const subTitleStyle = {
      pStyle: 'Heading2',
      outlineLvl: 1,
      jc: 'left',
      before: 100,
      after: 60,
      line: 420,
      left: 384,
      hanging: 384,
      eastAsia: 'SimSun',
      ascii: 'SimSun',
      sz: 24,
      bold: false,
    };
    const subBodyStyle = { pStyle: 'Normal', jc: 'both', before: 0, after: 120, line: 420, left: 384, firstLine: 0 };

    // 一、高风险作业开展情况
    paragraphs.push(makeParagraph('一、高风险作业开展情况', h1Style));
    if (doc.highRiskLines && doc.highRiskLines.length) {
      doc.highRiskLines.forEach((line, idx) => {
        paragraphs.push(makeParagraph(`${idx + 1}. ${line}`, listFlushStyle));
      });
    } else {
      paragraphs.push(makeParagraph('本月无高风险作业。', flushStyle));
    }

    // 二、隐患治理情况
    paragraphs.push(makeParagraph('二、隐患治理情况', h1Style));
    paragraphs.push(
      makeParagraph(
        `本月新发现隐患${doc.counts.found}项，处理隐患（含以前发现的未处理隐患）${doc.counts.handled}项：`,
        flushStyle
      )
    );
    paragraphs.push(makeParagraph(`现存隐患${doc.counts.remain}项及控制措施：`, flushStyle));
    (doc.hazardLines || []).forEach((line, idx) => {
      paragraphs.push(makeParagraph(`${idx + 1}. ${line}`, listNestedStyle));
    });

    // 三、社会安全四防措施以及风险防控主要工作简述
    paragraphs.push(makeParagraph('三、社会安全四防措施以及风险防控主要工作简述', h1Style));
    if (doc.includeIntro !== false) {
      paragraphs.push(makeParagraph(doc.fourDefenseIntro || FOUR_DEFENSE_INTRO, flushStyle));
    }
    (doc.securityLines || []).forEach((line, idx) => {
      paragraphs.push(makeParagraph(`${idx + 1}. ${line}`, listNestedStyle));
    });

    // 四、与消防队和警察的沟通及问题和信息反馈情况
    paragraphs.push(makeParagraph('四、与消防队和警察的沟通及问题和信息反馈情况', h1Style));
    paragraphs.push(makeParagraph('1. 与消防队沟通及情况反馈', subTitleStyle));
    paragraphs.push(makeParagraph(doc.fireFull || '', subBodyStyle));
    paragraphs.push(makeParagraph('2. 与警察沟通及情况反馈', subTitleStyle));
    paragraphs.push(makeParagraph(doc.policeFull || '', subBodyStyle));

    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:body>' +
      paragraphs.join('') +
      '<w:sectPr>' +
      '<w:pgSz w:w="11906" w:h="16838"/>' +
      '<w:pgMar w:top="1080" w:right="1260" w:bottom="1080" w:left="1260" w:header="851" w:footer="992" w:gutter="0"/>' +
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
    '<w:rFonts w:ascii="SimSun" w:hAnsi="SimSun" w:eastAsia="SimSun" w:cs="SimSun"/>' +
    '<w:sz w:val="24"/><w:szCs w:val="24"/>' +
    '</w:rPr></w:rPrDefault>' +
    '<w:pPrDefault><w:pPr><w:spacing w:line="420" w:lineRule="auto"/></w:pPr></w:pPrDefault>' +
    '</w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal">' +
    '<w:name w:val="Normal"/>' +
    '</w:style>' +
    '<w:style w:type="paragraph" w:styleId="Title">' +
    '<w:name w:val="Title"/>' +
    '<w:basedOn w:val="Normal"/>' +
    '<w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="480" w:line="360" w:lineRule="auto"/></w:pPr>' +
    '<w:rPr><w:rFonts w:ascii="SimHei" w:hAnsi="SimHei" w:eastAsia="SimHei" w:cs="SimHei"/><w:sz w:val="36"/><w:szCs w:val="36"/></w:rPr>' +
    '</w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading1">' +
    '<w:name w:val="heading 1"/>' +
    '<w:basedOn w:val="Normal"/>' +
    '<w:pPr><w:outlineLvl w:val="0"/><w:ind w:left="0" w:firstLine="336"/><w:spacing w:before="240" w:after="120" w:line="420" w:lineRule="auto"/></w:pPr>' +
    '<w:rPr><w:rFonts w:ascii="SimHei" w:hAnsi="SimHei" w:eastAsia="SimHei" w:cs="SimHei"/><w:b/><w:bCs/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr>' +
    '</w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading2">' +
    '<w:name w:val="heading 2"/>' +
    '<w:basedOn w:val="Normal"/>' +
    '<w:pPr><w:outlineLvl w:val="1"/><w:ind w:left="384" w:hanging="384"/><w:spacing w:before="100" w:after="60" w:line="420" w:lineRule="auto"/></w:pPr>' +
    '<w:rPr><w:rFonts w:ascii="SimSun" w:hAnsi="SimSun" w:eastAsia="SimSun" w:cs="SimSun"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr>' +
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
    const pMatches = xmlText.match(/<w:p\b[\s\S]*?<\/w:p>/g) || [];
    for (const pXml of pMatches) {
      const tokens = [];
      const re = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/>|<w:br\b[^>]*\/>/g;
      let m;
      while ((m = re.exec(pXml)) !== null) {
        if (m[1] !== undefined) tokens.push(decodeXmlEntities(m[1]));
        else if (m[0].startsWith('<w:tab')) tokens.push(' ');
        else tokens.push('\n');
      }
      const joined = tokens.join('').replace(/\u00a0/g, ' ');
      joined
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((line) => paragraphs.push(line));
    }
    return paragraphs;
  }

  function stripLeadingNumber(line) {
    return line.replace(/^\s*(?:\d+[.、．\)\）]|（\d+）|\(\d+\)|[•·\-*]+)\s*/, '').trim();
  }

  function parseSectionsFromParagraphs(paragraphs, filename = '') {
    const result = {
      station: '',
      year: '',
      month: '',
      highRiskRefs: [],
      hazardRefs: [],
      securityRefs: [],
      fireText: '',
      policeText: '',
    };

    const fileMatch = filename.match(/([A-Za-z0-9_-]+)站\s*(\d{4})年\s*(\d{1,2})月/);
    if (fileMatch) {
      result.station = fileMatch[1];
      result.year = fileMatch[2];
      result.month = String(Number(fileMatch[3]));
    }

    let section = 0;
    let sec4Sub = 0;
    const fireLines = [];
    const policeLines = [];

    for (const rawLine of paragraphs) {
      const line = rawLine.trim();
      if (!line) continue;

      if (!result.station && /QHSE\s*相关工作总结/.test(line)) {
        const tm = line.match(/^([A-Za-z0-9_-]+)\s*站\s*(\d{1,2})\s*月/);
        if (tm) {
          result.station = tm[1];
          if (!result.month) result.month = String(Number(tm[2]));
        }
        continue;
      }

      // Recognize chapter headings with or without literal numbering (compatible with Word w:numPr).
      if (/^(?:一[、.．\s]*|\d+[.、．\s]*)?高风险作业/.test(line)) {
        section = 1;
        sec4Sub = 0;
        continue;
      }
      if (/^(?:二[、.．\s]*|\d+[.、．\s]*)?隐患治理/.test(line)) {
        section = 2;
        sec4Sub = 0;
        continue;
      }
      if (/^(?:三[、.．\s]*|\d+[.、．\s]*)?社会安全四防/.test(line)) {
        section = 3;
        sec4Sub = 0;
        continue;
      }
      if (/^(?:四[、.．\s]*|\d+[.、．\s]*)?与消防队和警察/.test(line)) {
        section = 4;
        sec4Sub = 0;
        continue;
      }

      // Recognize Section 4 sub-headings directly by title, independent of literal numbering or w:numPr.
      if (/^(?:\d+[.、．\s]*|（\d+）\s*|\(\d+\)\s*)?与消防队沟通/.test(line)) {
        section = 4;
        sec4Sub = 1;
        const tail = line
          .replace(/^(?:\d+[.、．\s]*|（\d+）\s*|\(\d+\)\s*)?与消防队沟通(?:及情况反馈)?[：:\s]*/, '')
          .trim();
        if (tail) fireLines.push(tail);
        continue;
      }
      if (/^(?:\d+[.、．\s]*|（\d+）\s*|\(\d+\)\s*)?与警察沟通/.test(line)) {
        section = 4;
        sec4Sub = 2;
        const tail = line
          .replace(/^(?:\d+[.、．\s]*|（\d+）\s*|\(\d+\)\s*)?与警察沟通(?:及情况反馈)?[：:\s]*/, '')
          .trim();
        if (tail) policeLines.push(tail);
        continue;
      }

      if (section === 1) {
        if (/^本月无高风险作业/.test(line)) continue;
        const cleaned = stripLeadingNumber(line);
        if (cleaned) result.highRiskRefs.push(cleaned);
      } else if (section === 2) {
        if (/^本月新发现隐患/.test(line) || /^现存隐患/.test(line)) continue;
        const cleaned = stripLeadingNumber(line);
        if (cleaned) result.hazardRefs.push(cleaned);
      } else if (section === 3) {
        if (/^人防[：:]/.test(line)) continue;
        const cleaned = stripLeadingNumber(line);
        if (cleaned) result.securityRefs.push(cleaned);
      } else if (section === 4) {
        if (sec4Sub === 1) fireLines.push(line);
        else if (sec4Sub === 2) policeLines.push(line);
      }
    }

    result.fireText = fireLines.join('\n').trim();
    result.policeText = policeLines.join('\n').trim();
    return result;
  }

  async function parsePreviousReport(input, filename = '', deps = {}) {
    const bytes = input instanceof ArrayBuffer ? new Uint8Array(input) : input;
    if (!(bytes instanceof Uint8Array) || bytes.length < 4) {
      throw new Error('所选文件为空或格式无法识别');
    }

    const JSZipCtor = deps.JSZip || globalThis.JSZip;
    const legacyDoc = deps.QhseLegacyDoc || globalThis.QhseLegacyDoc;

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
      const parsed = legacyDoc.parse(bytes);
      paragraphs = parsed.paragraphs;
      format = 'doc';
    } else {
      throw new Error('仅支持标准 .docx 或 Word 97–2003 二进制 .doc 文件');
    }

    const sections = parseSectionsFromParagraphs(paragraphs, filename);
    return { format, paragraphs, ...sections };
  }

  const api = Object.freeze({
    FOUR_DEFENSE_INTRO,
    buildDocumentXml,
    buildDocxBuffer,
    extractParagraphsFromDocxXml,
    parseSectionsFromParagraphs,
    parsePreviousReport,
  });

  globalThis.QhseWord = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
