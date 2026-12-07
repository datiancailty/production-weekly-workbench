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
      after = 90,
      line = 468,
      left = 0,
      hanging = 0,
      firstLine = 0,
      eastAsia = 'SimSun',
      ascii = 'SimSun',
      sz = 23,
      bold = false,
    } = options;

    const indAttrs = [`w:left="${left}"`];
    if (hanging) indAttrs.push(`w:hanging="${hanging}"`);
    else indAttrs.push(`w:firstLine="${firstLine}"`);
    const indTag = `<w:ind ${indAttrs.join(' ')}/>`;

    // Strict OOXML CT_PPr child element order: pStyle -> spacing -> ind -> jc -> outlineLvl
    const outlineTag = outlineLvl !== null ? `<w:outlineLvl w:val="${outlineLvl}"/>` : '';
    const pPr =
      '<w:pPr>' +
      `<w:pStyle w:val="${pStyle}"/>` +
      `<w:spacing w:before="${before}" w:after="${after}" w:line="${line}" w:lineRule="auto"/>` +
      indTag +
      `<w:jc w:val="${jc}"/>` +
      outlineTag +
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

  // Paragraph presets matched to qhse-monthly-ui-preview.html (96 dpi: 1px = 15 twips, line-height 1.95 = 468):
  // - Title: centered, SimHei 23px (sz=35), after 34px (510 twips)
  // - H1: SimHei bold 15px (sz=23), Heading1 (outlineLvl=0), before 16px (240), after 8px (120), left 21px (315)
  // - Flush: SimSun 15.5px (sz=23), after 6px (90), left=0 firstLine=0
  // - 01 list: SimSun 15.5px (sz=23), after 6px (90), left 24.8px (372), hanging 24.8px (372)
  // - 02/03 list: SimSun 15.5px (sz=23), after 6px (90), left 43.4px (651), hanging 24.8px (372)
  // - 04 sub-title: SimSun 15.5px (sz=23), Heading2 (outlineLvl=1), before 6px (90), after 4px (60), left 372 hanging 372
  // - 04 sub-body: SimSun 15.5px (sz=23), before 0, after 8px (120), left 372 firstLine=0
  function buildDocumentXml(doc) {
    const paragraphs = [];

    paragraphs.push(
      makeParagraph(doc.title, {
        pStyle: 'Title',
        jc: 'center',
        before: 0,
        after: 510,
        line: 468,
        left: 0,
        firstLine: 0,
        eastAsia: 'SimHei',
        ascii: 'SimHei',
        sz: 35,
        bold: false,
      })
    );

    const h1Style = {
      pStyle: 'Heading1',
      outlineLvl: 0,
      jc: 'left',
      before: 240,
      after: 120,
      line: 468,
      left: 315,
      firstLine: 0,
      eastAsia: 'SimHei',
      ascii: 'SimHei',
      sz: 23,
      bold: true,
    };
    const flushStyle = { pStyle: 'Normal', jc: 'both', before: 0, after: 90, line: 468, left: 0, firstLine: 0 };
    const listFlushStyle = { pStyle: 'Normal', jc: 'both', before: 0, after: 90, line: 468, left: 372, hanging: 372 };
    const listNestedStyle = { pStyle: 'Normal', jc: 'both', before: 0, after: 90, line: 468, left: 651, hanging: 372 };
    const subTitleStyle = {
      pStyle: 'Heading2',
      outlineLvl: 1,
      jc: 'left',
      before: 90,
      after: 60,
      line: 468,
      left: 372,
      hanging: 372,
      eastAsia: 'SimSun',
      ascii: 'SimSun',
      sz: 23,
      bold: false,
    };
    const subBodyStyle = { pStyle: 'Normal', jc: 'both', before: 0, after: 120, line: 468, left: 372, firstLine: 0 };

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

  // Strict OOXML CT_PPr child order inside styles: spacing -> ind -> jc -> outlineLvl
  const STYLES_XML =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:docDefaults>' +
    '<w:rPrDefault><w:rPr>' +
    '<w:rFonts w:ascii="SimSun" w:hAnsi="SimSun" w:eastAsia="SimSun" w:cs="SimSun"/>' +
    '<w:sz w:val="23"/><w:szCs w:val="23"/>' +
    '</w:rPr></w:rPrDefault>' +
    '<w:pPrDefault><w:pPr><w:spacing w:line="468" w:lineRule="auto"/></w:pPr></w:pPrDefault>' +
    '</w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal">' +
    '<w:name w:val="Normal"/>' +
    '</w:style>' +
    '<w:style w:type="paragraph" w:styleId="Title">' +
    '<w:name w:val="Title"/>' +
    '<w:basedOn w:val="Normal"/>' +
    '<w:pPr><w:spacing w:before="0" w:after="510" w:line="468" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr>' +
    '<w:rPr><w:rFonts w:ascii="SimHei" w:hAnsi="SimHei" w:eastAsia="SimHei" w:cs="SimHei"/><w:sz w:val="35"/><w:szCs w:val="35"/></w:rPr>' +
    '</w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading1">' +
    '<w:name w:val="heading 1"/>' +
    '<w:basedOn w:val="Normal"/>' +
    '<w:pPr><w:spacing w:before="240" w:after="120" w:line="468" w:lineRule="auto"/><w:ind w:left="315" w:firstLine="0"/><w:outlineLvl w:val="0"/></w:pPr>' +
    '<w:rPr><w:rFonts w:ascii="SimHei" w:hAnsi="SimHei" w:eastAsia="SimHei" w:cs="SimHei"/><w:b/><w:bCs/><w:sz w:val="23"/><w:szCs w:val="23"/></w:rPr>' +
    '</w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading2">' +
    '<w:name w:val="heading 2"/>' +
    '<w:basedOn w:val="Normal"/>' +
    '<w:pPr><w:spacing w:before="90" w:after="60" w:line="468" w:lineRule="auto"/><w:ind w:left="372" w:hanging="372"/><w:outlineLvl w:val="1"/></w:pPr>' +
    '<w:rPr><w:rFonts w:ascii="SimSun" w:hAnsi="SimSun" w:eastAsia="SimSun" w:cs="SimSun"/><w:sz w:val="23"/><w:szCs w:val="23"/></w:rPr>' +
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

  function extractParagraphEntriesFromDocxXml(xmlText) {
    const entries = [];
    const pMatches = xmlText.match(/<w:p\b[^>]*\/>|<w:p\b[\s\S]*?<\/w:p>/g) || [];
    for (const pXml of pMatches) {
      if (pXml.endsWith('/>')) {
        entries.push({ text: '', isHeading1: false, numId: null, ilvl: null });
        continue;
      }
      const pPrMatch = pXml.match(/<w:pPr\b[\s\S]*?<\/w:pPr>/);
      const pPr = pPrMatch ? pPrMatch[0] : '';
      const styleMatch = pPr.match(/<w:pStyle\b[^>]*w:val="([^"]+)"/);
      const pStyle = styleMatch ? styleMatch[1] : '';
      const isHeading1 =
        /^(?:Heading\s*1|1|标题\s*1)$/i.test(pStyle) || /<w:outlineLvl\b[^>]*w:val="0"/.test(pPr);
      const numIdMatch = pPr.match(/<w:numId\b[^>]*w:val="([^"]+)"/);
      const ilvlMatch = pPr.match(/<w:ilvl\b[^>]*w:val="([^"]+)"/);
      const numId = numIdMatch ? numIdMatch[1] : null;
      const ilvl = ilvlMatch ? ilvlMatch[1] : numId ? '0' : null;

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
      joined.split('\n').forEach((line, idx) => {
        entries.push({
          text: line,
          isHeading1: idx === 0 ? isHeading1 : false,
          numId: idx === 0 ? numId : null,
          ilvl: idx === 0 ? ilvl : null,
        });
      });
    }
    return entries;
  }

  function extractParagraphsFromDocxXml(xmlText) {
    return extractParagraphEntriesFromDocxXml(xmlText).map((e) => e.text);
  }

  function stripLeadingNumber(line) {
    return line.replace(/^\s*(?:\d+[.、．\)\）]|（\d+）|\(\d+\)|[•·\-*]+)\s*/, '').trim();
  }

  function joinPreservingSpacing(lines) {
    let start = 0;
    let end = lines.length;
    while (start < end && lines[start].trim() === '') start += 1;
    while (end > start && lines[end - 1].trim() === '') end -= 1;
    return lines.slice(start, end).join('\n');
  }

  const FIRE_SUB_RE =
    /^(?:\d+[.、．\s]*|（\d+）\s*|\(\d+\)\s*)?与消防队沟通(?:及(?:问题和)?情况反馈|情况反馈)?(?:\s*$|(?:\s*[：:]\s*)(.+)$)/;
  const POLICE_SUB_RE =
    /^(?:\d+[.、．\s]*|（\d+）\s*|\(\d+\)\s*)?与警察沟通(?:及(?:问题和)?情况反馈|情况反馈)?(?:\s*$|(?:\s*[：:]\s*)(.+)$)/;

  const SEC1_HEADING_RE = /^(?:一[、.．\s]*|\d+[.、．\s]*)?高风险作业(?:开展)?情况\s*$/;
  const SEC2_HEADING_RE = /^(?:二[、.．\s]*|\d+[.、．\s]*)?隐患治理(?:情况|工作)?\s*$/;
  const SEC3_HEADING_RE = /^(?:三[、.．\s]*|\d+[.、．\s]*)?社会安全四防(?:措施)?(?:以及风险防控主要工作简述|及风险防控[^，。；！？]*)?\s*$/;
  const SEC4_HEADING_RE =
    /^(?:四[、.．\s]*|\d+[.、．\s]*)?与消防队和警察(?:的)?(?:沟通|联系|联络)(?:及(?:问题和)?信息反馈(?:情况)?|及情况反馈)?\s*$/;
  const SEC5_HEADING_RE = /^[五六七八九十]+、/;

  function parseSectionsFromParagraphs(paragraphs, filename = '', entries = null) {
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
    let chapterNumId = null;
    let chapterIlvl = null;
    const fireLines = [];
    const policeLines = [];

    for (let i = 0; i < paragraphs.length; i += 1) {
      const rawLine = paragraphs[i];
      const entry = entries ? entries[i] : null;
      const trimmed = rawLine.trim();

      if (!trimmed) {
        if (section === 4 && sec4Sub === 1) fireLines.push('');
        else if (section === 4 && sec4Sub === 2) policeLines.push('');
        continue;
      }

      // Document main title is only recognized/skipped before entering Chapter 1 (section === 0).
      if (section === 0 && /QHSE\s*相关工作总结/.test(trimmed)) {
        if (!result.station) {
          const tm = trimmed.match(/^([A-Za-z0-9_-]+)\s*站\s*(\d{1,2})\s*月/);
          if (tm) {
            result.station = tm[1];
            if (!result.month) result.month = String(Number(tm[2]));
          }
        }
        continue;
      }

      // Once inside Section 4, ONLY a raw line starting with ^[五六七八九十]+、 can terminate Section 4.
      if (section === 4) {
        if (SEC5_HEADING_RE.test(rawLine)) {
          section = 5;
          sec4Sub = 0;
          continue;
        }
      } else if (section < 4) {
        const isExplicitChapterHeading = Boolean(
          entry?.isHeading1 || (chapterNumId !== null && entry?.numId === chapterNumId && entry?.ilvl === chapterIlvl)
        );
        if (SEC1_HEADING_RE.test(trimmed) || (isExplicitChapterHeading && /高风险作业/.test(trimmed))) {
          section = 1;
          sec4Sub = 0;
          if (entry?.numId) {
            chapterNumId = entry.numId;
            chapterIlvl = entry.ilvl;
          }
          continue;
        }
        if (SEC2_HEADING_RE.test(trimmed) || (isExplicitChapterHeading && /隐患治理/.test(trimmed))) {
          section = 2;
          sec4Sub = 0;
          if (entry?.numId) {
            chapterNumId = entry.numId;
            chapterIlvl = entry.ilvl;
          }
          continue;
        }
        if (SEC3_HEADING_RE.test(trimmed) || (isExplicitChapterHeading && /社会安全四防/.test(trimmed))) {
          section = 3;
          sec4Sub = 0;
          if (entry?.numId) {
            chapterNumId = entry.numId;
            chapterIlvl = entry.ilvl;
          }
          continue;
        }
        if (SEC4_HEADING_RE.test(trimmed) || (isExplicitChapterHeading && /与消防队和警察/.test(trimmed))) {
          section = 4;
          sec4Sub = 0;
          if (entry?.numId) {
            chapterNumId = entry.numId;
            chapterIlvl = entry.ilvl;
          }
          continue;
        }
      }

      // Match Section 4 sub-headings only inside Section 4 (or standalone docs with no prior chapters),
      // and only when the line is an actual heading rather than a narrative sentence.
      if (section === 4 || section === 0) {
        const fireMatch = FIRE_SUB_RE.exec(trimmed);
        if (fireMatch) {
          section = 4;
          sec4Sub = 1;
          if (fireMatch[1]) fireLines.push(fireMatch[1]);
          continue;
        }
        const policeMatch = POLICE_SUB_RE.exec(trimmed);
        if (policeMatch) {
          section = 4;
          sec4Sub = 2;
          if (policeMatch[1]) policeLines.push(policeMatch[1]);
          continue;
        }
      }

      if (section === 1) {
        if (/^本月无高风险作业/.test(trimmed)) continue;
        const cleaned = stripLeadingNumber(trimmed);
        if (cleaned) result.highRiskRefs.push(cleaned);
      } else if (section === 2) {
        if (/^本月新发现隐患/.test(trimmed) || /^现存隐患/.test(trimmed)) continue;
        const cleaned = stripLeadingNumber(trimmed);
        if (cleaned) result.hazardRefs.push(cleaned);
      } else if (section === 3) {
        if (/^人防[：:]/.test(trimmed)) continue;
        const cleaned = stripLeadingNumber(trimmed);
        if (cleaned) result.securityRefs.push(cleaned);
      } else if (section === 4) {
        if (sec4Sub === 1) fireLines.push(rawLine);
        else if (sec4Sub === 2) policeLines.push(rawLine);
      }
    }

    result.fireText = joinPreservingSpacing(fireLines);
    result.policeText = joinPreservingSpacing(policeLines);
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
    let entries = null;
    let format;
    if (isZip) {
      if (!JSZipCtor) throw new Error('本地 JSZip 未加载，无法解析 .docx');
      const zip = await JSZipCtor.loadAsync(bytes);
      const docEntry = zip.file('word/document.xml');
      if (!docEntry) throw new Error('无效的 .docx 文件：缺少 word/document.xml');
      const xml = await docEntry.async('string');
      entries = extractParagraphEntriesFromDocxXml(xml);
      paragraphs = entries.map((e) => e.text);
      format = 'docx';
    } else if (isOle) {
      if (!legacyDoc) throw new Error('本地旧版 DOC 解析器未加载');
      const parsed = legacyDoc.parse(bytes);
      paragraphs = parsed.paragraphs;
      format = 'doc';
    } else {
      throw new Error('仅支持标准 .docx 或 Word 97–2003 二进制 .doc 文件');
    }

    const sections = parseSectionsFromParagraphs(paragraphs, filename, entries);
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
