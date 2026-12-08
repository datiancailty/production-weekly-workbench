# 运营工作台 · PROJECT_ATLAS

**当前目标版本：`v0.4.0`（本地候选）**

## 1. 项目定位与安全红线
1. 单一 GitHub Pages 纯静态工作台（无构建流程、无后端服务、零外部 CDN/字体/图标请求）。
2. 所有业务文档（`.doc` / `.docx`）、JSON 草稿与现场照片仅在浏览器本地内存流转，严禁入库或发起外部网络上传。
3. 底座入口 `index.html` 与槽位 01 保持 `Content-Security-Policy` 的 `connect-src 'none'`；仅槽位 02、03、04 开放 `connect-src https://api.github.com`，且仅在用户手动点击「☁ 同步到 GitHub」时通过个人 PAT（仅存 `localStorage` 键 `pww:github:pat`，不入草稿与导出）将对应槽位 `prompts.js` 模板文件同步至 `main`，常规操作零自动外网请求。

## 2. 目录与 4 槽位隔离架构
1. 底座层（`index.html`、`shell/shell.css`、`shell/shell.js`）：提供顶部 `48px` 工作台导航栏、Hash 路由（`#weekly-report` / `#qhse-monthly` / `#wkc3-chronicle` / `#guomai-weishuo`）与四个常驻同源 `iframe`；与各槽位 DOM、CSS 变量及全局脚本对象完全解耦。
2. 槽位 01（`slots/weekly-report/`）：站场生产运行周报助手（精密钢蓝配色，保留原 DOM、四态表单、运行绿标与 13 张受控母版表），通过第 1 个独立同源 `iframe` 承载。
3. 槽位 02（`slots/qhse-monthly/`）：独立 QHSE 月报模块（松石绿青 `#0f766e` 配色、`prompts.js` 默认模板单一来源、01–03 Prompt 编辑/本机保存/GitHub 同步与二段式整理结果缓冲、02 原 Word 挖空统计、04 固定正文与消防实战演练、A4 缩进高保真预览、本地 JSZip OOXML 导出及 `.docx`/`.doc` 上月报告读取），通过第 2 个独立同源 `iframe` 承载。
4. 槽位 03（`slots/wkc3-chronicle/`）：独立 WKC3 大事记模块（典藏深靛 `#4338ca` 配色、00–02 导航、`prompts.js` 默认模板单一来源与 GitHub 同步、布哈拉时钟自动年月、二段式整理结果缓冲、单/多日及跨月日期解析排序、等线 A4 高保真预览、本地 JSZip OOXML 导出及往期 `.docx`/`.doc` 导入），通过第 3 个独立同源 `iframe` 承载。
5. 槽位 04（`slots/guomai-weishuo/`）：国脉微说，砖橙棕 `#c2410c`；`index.html` / `styles.css` 提供稿件、配图、导出三页；`prompts.js` 为默认模板，`core.js` 负责命名、正文及手动同步，`app.js` 管理输入、草稿、照片与预览，`word.js` 与私有 `vendor/` 生成 DOCX、内部 ZIP 及完整文件夹。运行与测试说明见槽内 `README.md`、`tests/`。

## 3. 槽位互不干扰契约
1. 任一槽位的样式、脚本、模板、私有依赖与测试均封装在各自 `slots/<slot-name>/` 目录内，禁止跨槽位引用私有脚本或样式。
2. 底座切换槽位不得篡改子槽位内部计算规则、草稿键序或受控 Word 母版结构（如槽位 01 的 13 张固定表格与 `08020 ` 导出文件名前缀）。
3. 四个 iframe 的 `src` 固定；底座按 Hash 切换显隐。槽 04 的业务输入与照片不写本机存储；本机定制模板只用 `pww:slot4:prompt`，仅 PAT 存储键与槽 02/03 共用。JSON 草稿不携带图片、模板或令牌。

## 4. 版本记录
1. `v0.1.0`：落地运营工作台 `48px` 极简顶栏底座与 4 槽位严格隔离架构，原样无损迁入槽位 01「周报助手」（`v1.6.4`），完成自动化测试与本地全链路验收。
2. `v0.2.0`：合入槽位 01「周报助手」精密钢蓝配色，正式启用槽位 02「QHSE 月报」独立纯静态模块与私有依赖，升级底座双同源 `iframe` 保活切换。
3. `v0.3.0`：正式启用槽位 03「WKC3 大事记」独立纯静态模块并升级底座三 `iframe` 保活；为槽位 02/03 接入独立 `prompts.js` 模板管理、本机持久化、可选 GitHub Contents API 同步与二段式整理结果缓冲。
4. `v0.4.0`（本地候选）：启用槽 04「国脉微说」及第四个常驻 iframe；新增照片原字节打包、A4 Word 与文件夹导出，槽 04 仅对手动模板同步开放 GitHub API。
