# Locus 工程交接

> 本文件仅保留最新 3 次工作交接，更早记录由 `npm run docs -- --rotate-log` 自动滚入 `doc/log/`。

## 2026-12-19 · 冻结归档与文档结构重组

**已做。** 在 `9ccd7ae` 打本地冻结 tag `archive/docs-0.1.0` 并移除了工作树中的 `doc/archive/`；将 `doc/` 重组为对称清晰的 4 对入口与子目录：[规格索引](spec.md) + `spec/`（14 个编号分册）、[缺陷登记](bug.md) + `bug/`、[工程交接](log.md) + `log/`、[测试计划](testplan.md) + `testplan/`（含 `evidence/`）以及 `design/`。升级 [scripts/docs.mjs](../scripts/docs.mjs) 增加 `doc/log.md` 3 条上限门禁与 `--rotate-log` 自动滚动归档，并同步更新 `AGENTS.md`、`README`、PR 模板及文档门禁测试。

**验证。** Windows / Node v26.13.0。`npm run docs -- --rotate-log` 将 `2026-12-18 · 0.1.0 开发预览` 自动滚入 [doc/log/2026-12-18-0.1.0-开发预览.md](log/2026-12-18-0.1.0-开发预览.md) 并保留最新 3 条；`npm run check` 全绿：校验 32 篇现行与已滚动文档及全部本地文件/标题锚点链接（`AGENTS.md` 76 行），Prettier 与 TypeScript `strict` 零警告，34 项自动化测试（32 项通过、2 项已知缺陷 `todo`，0 失败），`dist/locus/main.js` 18.2kb 构建成功。`src/`、`styles.css`、`manifest.json` 与 `package.json` 零改动。

**未验证。** 本轮为 T0 纯文档与文档工具链重构，未修改任何插件运行代码；仍未在真实 Obsidian 桌面端、多主题、中文输入法或移动端执行实机验收。

**下一步。** 按 T1 流程修复 [BUG-001](bug/BUG-001.md) 与 [BUG-002](bug/BUG-002.md) 并移除 `todo` 标记；随后在隔离 `test-vault` 中按 [M0 实机验收清单](testplan/3-M0实机验收.md) 完成首次桌面端实测。

## 2026-12-19 · 协作章程重构与机械化门禁

**已做。** 将顶层入口收敛为唯一可执行的 [AGENTS.md](../AGENTS.md)（含 T0–T3 风险分级、意图展开卡、自主/停问枚举、品味裁决、DoD 与交付报告模板），配套拆分为 [工程章程](spec/4-架构与工程.md)、[体验章程](spec/2.2-体验与视觉.md)、[产品决策](spec/2.1-红线与决策.md)、[写入与恢复](spec/2.3-身份与写入安全.md)、[路线与功能分册](spec/1-背景与路线.md) 及 [实机验收](testplan/3-M0实机验收.md)。旧 121 条场景矩阵与接口登记表冻结归档至 git tag `archive/docs-0.1.0`，导出契约迁入 `src/` TSDoc，运行代码零行为改动。精简 `scripts/docs.mjs`，新增架构红线门禁 `guard.test.mjs` 与基于 `linkedom` 的 `panel.test.mjs`（含 [BUG-001](bug/BUG-001.md)、[BUG-002](bug/BUG-002.md) 跑红 `todo` 反例）。

**验证。** Windows / Node 26，`npm run check` 全绿：校验 28 篇现行文档与 135 条本地文件/标题锚点链接（`AGENTS.md` 75 行），Prettier 与 TypeScript `strict` 零警告，33 项自动化测试（31 项通过、2 项已知缺陷 `todo` 跑红，0 失败），构建产物 `dist/locus/main.js`（18.2kb）运行逻辑零变更；`npm run vault` 隔离样本库生成与源文件比对一致。

**未验证。** 本轮不修改插件运行时行为；仍未在真实 Obsidian 桌面端、多主题、中文输入法或移动端执行实机验收。

**下一步。** 按 T1 流程修复 [BUG-001](bug/BUG-001.md) 与 [BUG-002](bug/BUG-002.md) 并移除 `todo` 标记；在 `npm run vault` 生成的独立样本库中按 [实机验收清单](testplan/3-M0实机验收.md) 完成桌面端首轮实测。

## 2026-12-18 · 规格与开发入口

从[协作章程](../AGENTS.md)按风险分级进入，历史接口表已冻结于 git tag `archive/docs-0.1.0`。新增[窄栏校样](design/README.md)。保留原有 UR、Q、优先级和阶段，不改变运行代码、依赖与版本。

**验证。** 基线 fc44627。Linux x64、Node 24.24.0，`npm run check` 改前 20 项、改后 23 项自动化通过。R07 查询的需求和场景行逐行一致。新检查能拒绝错误小节、未知实验和验收缺项。独立样本库的 Work 目录和插件文件与源目录一致。对照改前构建，三个插件产物 SHA-256 均未变。

**未通过。** [组件对照](testplan/evidence/preview-states.md)复现 [BUG-001](bug/BUG-001.md) 和 [BUG-002](bug/BUG-002.md)。自动化通过只说明检查本身成功。未做 Obsidian 实机、移动端、主题或辅助技术验收，未接入写回，未发布。

**下一步。** 按 H10、H11 修复后复验，同时保留 H9 的只读行为。按 P01、P02、P04、P07 核对双窗、真实缓存与精确回源，特别是 eState.line 的实际行为。H13 需交错关闭、重开与旧读取失败。
