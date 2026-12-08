'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const corePath = require.resolve('../core.js');
const core = require(corePath);
const defaultOrg = '中乌管道公司WKC3站';
const url = 'https://api.github.com/repos/datiancailty/production-weekly-workbench/contents/slots/guomai-weishuo/prompts.js';

test('同一核心可独立作为浏览器脚本或 CJS 使用，加载时不依赖 DOM、存储、网络或 Prompt', () => {
  const browser = {};
  vm.runInNewContext(readFileSync(corePath, 'utf8'), browser);
  assert.deepEqual(Object.keys(browser.WeishuoCore), Object.keys(core));
  assert.equal(globalThis.WeishuoCore, core);
  assert.equal(browser.WeishuoCore.composeBody({}), core.composeBody({}));
});

test('日期为塔什干月、日字符串，在 UTC 19:00 跨年', () => {
  assert.deepEqual(core.today(new Date('2030-12-31T18:59:59Z')), { startMonth: '12', startDay: '31' });
  assert.deepEqual(core.today(new Date('2030-12-31T19:00:00Z')), { startMonth: '1', startDay: '1' });
});

test('空表单使用确认稿占位，不带入当前日期、人员、设备或处理措施', () => {
  assert.equal(core.cleanTopic('   ', ''), '');
  assert.equal(core.baseName({}), `国脉微说--${defaultOrg}开展XXX作业`);
  assert.equal(core.composeBody({}), `X月X日，${defaultOrg}顺利开展XXX作业，确保机组安全平稳运行。`);
  assert.equal(core.byline({}), '文/图/XXX');
});

test('清理叠加的日期、前缀、单位、动词和末尾标记，不改中间的字或技术参数', () => {
  const org = '演示站(A+B)';
  const raw = `国脉微说-- 3月4日—6日，国脉微说--${org}${org}顺利顺利开展开展`
    + 'T/9已开展项目核对工作。（已发）_副本.DOCX！';
  const topic = 'T/9已开展项目核对工作';
  assert.equal(core.cleanTopic(raw, org), topic);
  assert.equal(core.cleanTopic(core.cleanTopic(raw, org), org), topic);
  assert.equal(core.cleanTopic(`2月28日至3月1日，${defaultOrg}开展示意工作。`, ''), '示意工作');
  assert.equal(core.cleanTopic(`XX月XX日，国脉微说--${defaultOrg}开展`, ''), '');
  assert.equal(core.baseName({ orgName: org, topic: raw }), `国脉微说--${org}开展T_9已开展项目核对工作`);
});

test('只有文件名替换非法字符；正文保留单位、编号、比较符和提供的措施', () => {
  const fields = {
    startMonth: '4', startDay: '5', orgName: '演示/组', topic: '顺利开展 A\\B/C:D*E?"F"<G>|H工作',
    detail: '  测试值 A/B < 2；记录另存。 ', ending: '确保站场设备安全平稳运行。',
  };
  assert.equal(core.baseName(fields), '国脉微说--演示_组开展A_B_C_D_E__F__G__H工作');
  assert.equal(core.baseName({ ...fields, topic: core.baseName(fields) }), core.baseName(fields));
  assert.equal(core.composeBody(fields),
    '4月5日，演示/组顺利开展A\\B/C:D*E?"F"<G>|H工作，测试值 A/B < 2；记录另存，确保站场设备安全平稳运行。');
  assert.equal(core.composeBody({ ...fields, detail: ' ', ending: '未获确认的结语。' }),
    '4月5日，演示/组顺利开展A\\B/C:D*E?"F"<G>|H工作，确保机组安全平稳运行。');
});

test('署名按模式输出，不在分开署名时推断摄影者', () => {
  assert.equal(core.byline({ bylineMode: 'same', authorName: ' 甲 ', photoAuthor: '乙' }), '文/图/甲');
  assert.equal(core.byline({ bylineMode: 'split', authorName: ' 甲 ', photoAuthor: ' 乙 ' }), '文/甲 图/乙');
  assert.equal(core.byline({ bylineMode: 'split', authorName: '甲', photoAuthor: '' }), '文/甲 图/XXX');
});

test('AI 识别加粗标签、分行标题和多行正文；文件夹优先，保留手改正文', () => {
  const ai = '**Word 文档名称：**备选工作.docx\r\n'
    + '**文件夹名称**：\r\n**国脉微说--演示站顺利开展A/B核对工作。（已发）_副本**\r\n'
    + '__正文：__\r\n**A/B < 3**，保留手改。\r\n  第二行 * 单星号。';
  assert.deepEqual(core.parseAI(ai, '演示站'), {
    topic: 'A/B核对工作', body: 'A/B < 3，保留手改。\n  第二行 * 单星号。',
  });
});

test('AI 缺项不猜测；空标签不吞下一栏；无标签的手工正文直接返回', () => {
  assert.deepEqual(core.parseAI('文件夹名称：\nWord文档名称: 顺利开展演示作业.DOC\n正文：', ''),
    { topic: '演示作业', body: '' });
  assert.deepEqual(core.parseAI('正文：\n原文：1/2。\n文件夹名称：', ''), { topic: '', body: '原文：1/2。' });
  assert.deepEqual(core.parseAI('  我的手改正文 / ?  ', ''), { topic: '', body: '我的手改正文 / ?' });
  assert.deepEqual(core.parseAI('', ''), { topic: '', body: '' });
});

test('照片只认原文件名的最终扩展名，不用 MIME 猜测；按有效照片数连续编号', () => {
  const files = [
    { name: 'a.JPG', type: '' }, { name: 'b.jpeg.txt', type: 'image/jpeg' }, { name: 'c.d.JpEg' },
    { name: 'd.PNG' }, { name: 'e.weBp' }, { name: 'f', type: 'image/png' }, { name: 'g.svg' },
  ];
  assert.deepEqual(files.map(core.acceptsPhoto), [true, false, true, true, true, false, false]);
  assert.deepEqual(core.photoNames('基名', []), []);
  assert.deepEqual(core.photoNames('基名', [files[1], files[3]]), ['基名.PNG']);
  assert.deepEqual(core.photoNames('基名', { ...files, length: files.length }),
    ['基名(1).JPG', '基名(2).JpEg', '基名(3).PNG', '基名(4).weBp']);
});

function response(status, json, type = 'basic') {
  return { status, ok: status >= 200 && status < 300, type, json: async () => json };
}

function mockSequence(...responses) {
  const calls = [];
  const fetchFn = async (target, options) => {
    calls.push({ target, options });
    assert.ok(responses.length, '调用次数超出 mock 队列');
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next;
  };
  return { calls, fetchFn };
}

test('同步只读固定路径 main 的 SHA，只写 UTF-8 Base64 编码的单字段静态模块', async () => {
  const pat = 'mock-credential-only';
  const prompt = '  中文🧪\n"引号" `反引号` ${插值} \\\n"}); globalThis.unexpected = true; //  ';
  const { calls, fetchFn } = mockSequence(response(200, { sha: 'mock-version', content: 'ignored' }), response(200));
  assert.equal((await core.syncPrompt(prompt, ` ${pat} `, fetchFn)).ok, true);
  assert.deepEqual(calls.map(c => [c.options.method, c.target]), [['GET', `${url}?ref=main`], ['PUT', url]]);
  for (const { options } of calls) {
    assert.equal(options.redirect, 'manual');
    assert.equal(options.headers.Authorization, `Bearer ${pat}`);
  }
  assert.ok(!('body' in calls[0].options));
  const payload = JSON.parse(calls[1].options.body);
  assert.deepEqual(Object.keys(payload).sort(), ['branch', 'content', 'message', 'sha']);
  assert.equal(payload.branch, 'main');
  assert.equal(payload.sha, 'mock-version');
  assert.equal(payload.message, 'chore(guomai-weishuo): sync prompt template');
  const source = Buffer.from(payload.content, 'base64').toString('utf8');
  assert.ok(!source.includes(pat));
  for (const context of [{}, { module: { exports: {} } }]) {
    vm.runInNewContext(source, context);
    assert.deepEqual({ ...context.WeishuoPrompts }, { weishuo: prompt });
    assert.ok(Object.isFrozen(context.WeishuoPrompts));
    assert.equal(context.unexpected, undefined);
    if (context.module) assert.equal(context.module.exports, context.WeishuoPrompts);
  }
});

test('仅 GET 404 时以不含 sha 的 PUT 创建新模板', async () => {
  const { calls, fetchFn } = mockSequence(response(404), response(201));
  await core.syncPrompt('模板', 'mock', fetchFn);
  assert.deepEqual(calls.map(c => [c.options.method, c.target]), [['GET', `${url}?ref=main`], ['PUT', url]]);
  assert.deepEqual(Object.keys(JSON.parse(calls[1].options.body)).sort(), ['branch', 'content', 'message']);
});

test('空字符串、业务对象和空 PAT 均不触发请求', async () => {
  const { calls, fetchFn } = mockSequence();
  for (const value of [' \n ', { topic: '业务标题', detail: '正文不可作为对象同步' }]) {
    await assert.rejects(core.syncPrompt(value, 'mock', fetchFn), /Prompt/);
  }
  await assert.rejects(core.syncPrompt('模板', '   ', fetchFn), /PAT/);
  assert.equal(calls.length, 0);
});

test('读取或写入错误均报错，不随重定向发送 PAT，不在冲突后覆盖或重试', async () => {
  const existing = response(200, { sha: 'version' });
  const cases = [
    [[response(401)], /401/], [[response(403)], /403/], [[response(302)], /重定向/],
    [[response(0, null, 'opaqueredirect')], /重定向/], [[response(200, {})], /SHA/],
    [[{ ...existing, json() { throw new SyntaxError(); } }], /JSON/], [[new Error()], /GET.*网络/],
    [[existing, response(307)], /重定向/], [[existing, response(409)], /409.*冲突/],
    [[response(404), response(404)], /404/], [[response(404), response(422)], /422/],
    [[existing, new Error()], /PUT.*网络/],
  ];
  for (const [sequence, error] of cases) {
    const { calls, fetchFn } = mockSequence(...sequence);
    await assert.rejects(core.syncPrompt('模板', 'mock', fetchFn), error);
    assert.equal(calls.length, sequence.length);
  }
});
