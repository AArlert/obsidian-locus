# 测试计划总入口

[协作章程](../AGENTS.md) · [规格索引](spec.md) · [缺陷登记](bug.md) · [工程交接](log.md)

所有自动化单测、宿主替身与 `linkedom` 组件测试均在 Node 环境中运行，**不能替代真实 Obsidian 桌面端验收**。开发与验收只使用 `tests/user_tests/` 中的虚构样本与 `npm run vault` 生成的隔离 `test-vault/`，严禁接触用户真实笔记库。

## 常用检查命令

| 命令 | 作用 |
|---|---|
| `npm run check` | 文档链接与交接格式校验 + Prettier + `tsc --noEmit` + 全部自动化测试 + `esbuild` 打包 |
| `npm test` | 仅运行 `tests/dev_tests/*.test.mjs` 全套测试与架构红线门禁 |
| `npm run vault` | 构建 `dist/locus/` 并生成全新的隔离样本库 `test-vault/`（已存在时拒绝覆盖） |

## 分类目录

| 类别 | 文档 | 覆盖内容 |
|---|---|---|
| 自动化测试与架构门禁 | [1-自动化门禁](testplan/1-自动化门禁.md) | 架构红线、纯逻辑与不变量、宿主替身、`Panel` 组件 DOM 与文档校验 |
| 虚构样本与隔离测试库 | [2-样本与隔离库](testplan/2-样本与隔离库.md) | `tests/user_tests/` 固定样本精确答案与 `test-vault/` 生成步骤 |
| 实机手工验收 | [3-M0实机验收](testplan/3-M0实机验收.md) | M0 只读面板 8 项实机核对清单（含 K01 / K02、窄栏、键盘与零写入） |
| 历史取证归档 | [M0 开发预览证据](testplan/evidence/M0.md) · [组件状态对照](testplan/evidence/preview-states.md) | 0.1.0 组件预演记录与 BUG 复现对照（早期 121 条场景矩阵冻结于 git tag `archive/docs-0.1.0`） |
