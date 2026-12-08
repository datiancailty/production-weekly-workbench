# 槽 04 · 国脉微说

本地静态候选 `v0.4.0`。不需要构建、安装应用依赖或连接外网。从**仓库根目录**启动：

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

打开 `http://127.0.0.1:8000/#guomai-weishuo`。四个同源 iframe 只切换显隐，刷新或关闭页面不会保存稿件。需要下次继续时，请下载 JSON 草稿。

## 一篇稿件的本地流程

1. **00 稿件编写**：填月、日、单位、事件主题与署名；处理措施及实际效果可留空。初始日期和「读取布哈拉今日」采用 `Asia/Tashkent`。手改最终正文后，字段变化不会覆盖手改内容；「按上方字段重新生成正文」恢复自动生成。
2. **可选 AI 整理**：复制完整 Prompt 和原始记录，自行在外部工具整理，粘回结果框后点「确认应用」。原始记录和未确认的结果不进入 Word。若浏览器拒绝读取剪贴板，可在结果框直接粘贴。
3. **01 现场配图与打包**：选择或拖入 JPG/JPEG、PNG、WebP。按选择顺序命名，保留原扩展名和字节。删除后清单重新编号。草稿只保存文字、两个缓冲框及手改状态；导入草稿后需重新选择照片。
4. **02 预览与一键导出**：预览、纯文本和 Word 使用同一份最终正文和署名。仅下载 Word 得到 `.docx`；仅下载照片与 Word 得到内部 ZIP。主按钮在支持目录选择的浏览器中将以下完整目录写入所选父目录；不支持时下载同名外层 ZIP，解压得到相同结构：

```text
{baseName}/
    {baseName}(1).JPG
    {baseName}(2).png
    {baseName}.docx
    {baseName}.zip    ← 内含上述照片和 Word，无额外根文件夹
```

单张照片不带 `(1)`；内部 ZIP 不含自身。已存在同名目录时停止写入，不覆盖旧稿；取消选择不会触发替代下载。写盘中断可能留下已写文件，重试时请选择其他父目录。导出在内存中打包，大照片较多时需要相应的浏览器可用内存。A4 版心按 Word 页边距换算，未安装等线的设备会使用本地替代字体，换行可能有别。

## 模板及数据边界

默认模板只在 `prompts.js`。在折叠面板中解锁可编辑，保存写 `pww:slot4:prompt`，恢复默认会删除此键。PAT 只用同源 `localStorage['pww:github:pat']`，与其他启用模板同步的槽共用；清除后它们也需重新配置。不要在共用浏览器配置中长期保存令牌。

只有点「同步到 GitHub」才会请求 GitHub。该动作会读取并写入 `datiancailty/production-weekly-workbench` 的 `main:slots/guomai-weishuo/prompts.js`；需要 Contents 写权限，仅传模板，已有文件携带 GET 取得的 SHA。常规撰稿、导入、预览、打包均不联网。手工外贴可能把原始记录交给所选服务，由使用者决定。开发检查只使用模拟响应，不提交远端。

## 开发检查

在仓库根目录运行。单元测试仅需 Node（本次环境为 Node 22）；所有素材在测试内合成，无业务样例。无头检查另需本机可解析的 Playwright 及配套 Chromium，**不是网页运行依赖**；也可用 `NODE_PATH` 指向现有 Playwright 安装所在的 `node_modules`。

```sh
node --test slots/guomai-weishuo/tests/*.test.cjs
node --test slots/guomai-weishuo/tests/runtime.browser.cjs
# 同时运行新旧套件（包括两组无头检查）
node --test slots/*/tests/*.test.cjs slots/*/tests/*.browser.cjs
```

`guomai-weishuo.test.cjs` 覆盖命名、日期、正文、规范结语、署名、AI 解析、照片命名及模拟 GitHub 载荷。`word.test.cjs` 解包核对 OOXML 与内外 ZIP；`runtime.browser.cjs` 启动回环 HTTP 服务，覆盖四槽保活、草稿、剪贴板、拖放、正文版心和三个导出入口。目录选择测试以浏览器实际 OPFS 目录句柄代替系统弹窗；GitHub 请求被拦截，不使用真实 PAT。

## 本地候选移交记录（开发检查，非独立验收）

起点：`main@13bc115a3206da9e4a90ffee7b6ad125ea7ec6b1`。全量 **76/77 通过，失败 1，跳过 0；「新旧测试全过」未满足**。新增 24/24（21 项单元测试、3 项无头流程），原有 52/53。

| 唯一失败用例 | 原基线（临时只读副本复跑原断言） | 四槽候选（完整运行） |
| --- | --- | --- |
| `slots/wkc3-chronicle/tests/wkc3-chronicle.test.cjs:410` — `workbench shell CSP, 3-slot iframe keep-alive, and v0.3.0 asset versions` | 通过 | 失败于第 417 行 |

第 417 行要求外壳 CSS、JS 的地址同时含 `?v=0.3.0`，候选实际为 `?v=0.4.0`。同一用例第 422 行还要求 `待定插槽<span class="wb-tag">规划中</span>`，候选显示「国脉微说」；运行在第 417 行失败后不会执行到第 422 行。原测试未修改、未跳过或屏蔽，外壳未回退。

槽 04 自有无头测试 `tests/runtime.browser.cjs` 从带版本参数的 Hash 直达槽 04，记录四个 iframe 及其文档，逐槽填写合成字段并往返切换；逐次检查只有目标槽可见、四个文档及 `src` 保持不变、输入值保留。测试同时监测控制台错误、未捕获异常、失败 HTTP 响应和未授权外部请求。

前三槽范围为 `slots/weekly-report/`、`slots/qhse-monthly/`、`slots/wkc3-chronicle/`，以下检查结果均为空；未跟踪检查也未排除忽略项：

```sh
set -- slots/weekly-report slots/qhse-monthly slots/wkc3-chronicle
base=13bc115a3206da9e4a90ffee7b6ad125ea7ec6b1
git diff --cached --exit-code "$base" -- "$@"     # 索引相对起点
git diff --exit-code -- "$@"                      # 工作树相对索引
git diff --exit-code "$base" -- "$@"               # 工作树相对起点
git ls-files --others -- "$@"                     # 未跟踪文件
```

改动仅为本槽目录、根 `index.html`、`shell/shell.js`、`PROJECT_ATLAS.md`。未提交、推送、打 tag 或发布，由宿主安排独立复验。
