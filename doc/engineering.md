# Locus 工程与架构章程

**改一条分组规则，只需要改一个决定。增加一张视图，不增加一种任务身份。关闭一个窗格，它留下的工作能够逐项说清。**

本章程定义模块职责边界、异步生存期、宿主依赖风险与证据分层。顶层流程见 [AGENTS.md](../AGENTS.md)，写入安全协议见 [身份、写入与恢复](product/safety.md)。

## 1. 代码地图与当前基线

当前运行包为 `0.1.0`（M0 只读面板）。尚未落地的持久身份、命令队列与规划存储不得当作已有能力：

| 路径 | 唯一职责 | 严禁在此处解决 |
|---|---|---|
| [src/main.ts](../src/main.ts) | `LocusView` 挂载与销毁；绑定宿主命令与事件；`refresh → schedule → drain → index` 构建内存索引；`open` 重读原文校验后导航回源 | 判断任务属于哪一组、控制组折叠或搜索状态 |
| [src/core/model.ts](../src/core/model.ts) | `collect` 单文件纯归集；`project` 对内存快照做分层查询与完成率统计；`byPath` 稳定路径排序 | 调用 `obsidian` API、读写磁盘、访问 DOM/时钟/语言、猜测文件真实版本 |
| [src/panel.ts](../src/panel.ts) | 消费窄接口 `Source`；维护单窗格范围、锁定路径、搜索词、完成过滤、组折叠与分页；重绘 DOM 并恢复焦点与滚动位置 | 修改 `Source.notes`、自行重算完成率分母、直接写文件 |
| [src/i18n.ts](../src/i18n.ts) | `words` 与 `Copy` 双语文案字典（`zh*` 用简体中文，其余回退英文） | 在业务逻辑中拿翻译后的字符串做分支判断 |
| [styles.css](../styles.css) | `.locus` 作用域内的布局、控件态与 `@container (max-width: 300px)` 窄栏适配 | 溢出 `.locus` 覆盖宿主全局按钮/输入框/滚动条、硬编码亮暗色值 |
| [src/core/patch.ts](../src/core/patch.ts) | **离线实验**：`proposeCheck` 返回单字符切换补丁提案或拒绝原因（`stale` / `invalid` / `ambiguous` / `unchanged`） | 在未完成 T3 审批与写入协议验收前接入运行时代码 |
| [scripts/](../scripts/) | `docs.mjs` 文档链接与注意力预算门禁；`build.mjs` esbuild 打包；`vault.mjs` 生成隔离 `test-vault` | 自动向用户真实 Vault 部署或改写用户样本 |

## 2. 分层与所有权

| 核心决定 | 唯一所有者 | 调用方不得做 | 需要拆分的信号 |
|---|---|---|---|
| 文件是否存在、内链实际指向哪篇笔记 | 宿主适配（`main.ts`） | 视图层按 `basename` 字符串自行拼接目标 | 第二种宿主操作开始复制同一段路径与缓存判断 |
| 什么算一条普通任务、它首行指向谁 | 纯归集（`core/model.ts: collect`） | UI 层在 DOM 或原始文本里再用正则捞一遍任务 | 旧格式兼容逻辑开始干扰普通二态复选框识别 |
| 任务出现在哪一组、统计分母是多少 | 纯查询（`core/model.ts: project`） | 数可见 DOM 行数、把多标签分组计数直接相加 | 新视图（如树/图）与面板各自写一套去重逻辑 |
| 能否修改原文、具体改哪几个字符 | 身份判定与命令层（离线 `core/patch.ts` 及未来命令队列） | 点击回调里先读快照再整篇覆盖写回 | 第二个写入口开始自己实现冲突重试与撤销 |
| 规划状态能否保存与恢复 | 未来的存储适配层 | 视图组件直接解释磁盘 schema 版本号 | 两处代码各自做历史缺省字段补全 |
| 谁在输入、哪组折叠、锁定哪篇 | 各 `Panel` 实例私有状态 | 把搜索草稿、折叠集合或焦点塞进全局共享索引 | 在左窗格搜索意外改变了右窗格的折叠状态 |
| 动作叫什么、长什么样 | `i18n.ts` 与 `styles.css` | 用译文当键值、在 TS 里嗅探当前主题名 | 修改一处文案必须跟着改业务条件分支 |

**排查越层铁律**。若出现「《预约会议室》被误算进直接提及」，必须按数据流自底向上核查：先看 `main.ts` 解析出的链接行号 → 再看 `collect` 区分的整篇出链 `Note.targets` 与任务首行出链 `Task.targets` → 再看 `project` 分组归属 → 三处事实都正确才看 `Panel` 组标签。**严禁在渲染层按标题特判删数据来凑对画面。**

### 功能准入与演进纪律

新增能力前先回答三件事：用户真实动作是什么、哪个相邻入口不能被改坏、停用插件后留下什么。若引入跨会话持久化信息，必须先明确能否从裸 Markdown 重建、失联后归谁、用户如何带走；答不清丢失成本的一律留在 [候选池](product/roadmap.md#候选池)。不为未来视图预建空目录，不为了几个同名字段强迫视图节点与源任务共用可变对象。

## 3. 异步生命周期与晚到收尾

| 生存期 | 拥有的资源 | 终止与隔离要求 |
|---|---|---|
| 插件（`Locus`） | 宿主事件、命令、侧带图标、调度定时器 `timer` | `onunload` 置 `disposed = true`、清定时器与集合；停用后任何晚到回调不得弹提示、改状态或开新叶 |
| 一轮索引 | `pending` 队列、在途 `cachedRead`、`unavailable` 计数 | 最后一个面板关闭时立即清空 `pending` / `notes` / `unavailable`；无打开面板时不保留索引 |
| 单个文件 | 最新入队请求、归集结果 `Note` | 读取返回后必须复核 `!disposed && panels.size > 0 && !pending.has(path) && vault.getFileByPath(path) === f`；已被删除或已有更新代次排队的文件不得写回旧结果 |
| 单个窗格（`Panel`） | 容器 DOM、局部控件监听、锁定与筛选状态、滚动与焦点锚点 | `onClose` 仅销毁自身并 `detach`，其他窗格的锁定、输入与焦点不受影响 |
| 单次操作 | 未来的指针捕获、拖拽占位、待提交预览 | 成功、`Esc`、失焦、异常或目标消失均须对称清理 |

**晚到的不只有成功，还有失败**。文件 A 开始读取 → 用户关闭最后一个面板再重开 → 新一轮读取 A 成功 → 旧读取最终抛错。`catch` 与 `finally` 分支同样必须校验当前生存期与 `pending.has(path)`，绝不能让旧失败把新结果删掉或虚增 `unavailable` 计数。

## 4. 宿主依赖与兼容性边界

当前锁定依赖与 `manifest.json` 最低宿主版本均为 `obsidian 1.12.3`（`isDesktopOnly: true`）。类型包编译通过不代表宿主运行时行为一致：

- **读取与索引**：依赖 `onLayoutReady`、`getActiveFile`、`file-open`、`metadataCache`（`getFileCache` / `changed` / `resolve` / `parseLinktext` / `getFirstLinkpathDest`）与 `vault`（`getMarkdownFiles` / `getFileByPath` / `cachedRead` / `rename` / `delete`）。无任务候选的笔记可跳过 `cachedRead` 正文读取，但仍须记录笔记级出链 `links` 以支撑双向一跳邻居判定；**缓存尚未就绪（`!meta`）必须计入 `unavailable`，严禁与“该笔记零任务”混淆**。
- **回源校验**：`Locus.open` 必须用 `vault.read` 重读最新磁盘原文并核对 `lines[task.line] === task.raw`；失配时弹提示并重新入队该文件，禁止盲跳到已漂移的行。
- **已知公开接口行为假设（待实机持续核对）**：
  - **K01（行号定位精度）**：`OpenViewState.eState` 类型声明仅为 `Record<string, unknown>`，`{ line }` 在首行、末行、已打开标签页与分屏下的滚动/高亮精度无强类型保证。若实机特定场景失效，退路为打开文件并提示一基行号，不承诺像素级定位。
  - **K02（右侧栏叶归属）**：通过 `leaf.getRoot() === workspace.rightSplit` 复用右侧栏视图；多窗口弹出（popout window）下的归属行为需实机核对，异常时始终保留 `open-tab` 新标签页命令作为可靠退路。
- **非公开 API 禁令**：当前零私有字段依赖。未来若确需引入宿主未公开接口，必须先书面说明公开 API 为何不足、影响版本、失效检测信号与安全降级开关；做不到安全退回则禁止启用。

## 5. 数据寿命、隐私与安全面

1. **四种数据寿命严格分离**：
   - **原文事实**（标题、完成状态字符、原生内链与标签）：唯一真相在用户 `.md` 笔记，永不被插件缓存反向静默覆盖。
   - **派生索引**（`notes`、分组计数、行号）：纯内存驻留，随面板开关按需重建，行号绝不充当跨会话永久 ID。
   - **窗格会话状态**（锁定目标、搜索词、折叠组、未提交草稿）：归属单窗格实例。
   - **扩展规划数据**（未来的我的一天、排期、手工排序、星标）：须待 [Q1 / Q6](product/decisions.md#未决清单) 拍板并完成 T3 审批后按版本化 schema 存储；遇到未知高版本配置须退回只读，严禁拿空默认值覆盖磁盘。
2. **默认离线与脱敏**：零网络请求，不加载远端图片，不用 `innerHTML` 渲染未消毒文本。本地诊断只准记录阶段、耗时与错误类别，不收集用户笔记路径、任务原文、查询词或剪贴板。

## 6. 测试分层与机械化门禁

`npm run check` 依次执行文档校验、Prettier 格式检查、`tsc --noEmit` 严格类型检查、`node --test` 测试套件与 `esbuild` 打包。各测试文件的职责与边界如下：

| 测试文件 | 守护内容 | 它不能代替的证明 |
|---|---|---|
| [tests/dev_tests/guard.test.mjs](../tests/dev_tests/guard.test.mjs) | 写 API 空名单、`src/core` 纯度、禁联网与 `innerHTML`、文案集中与双语键对齐、`.locus` CSS 作用域、版本号三处一致、样本库基线答案 | 代码逻辑与交互体验本身是否好用 |
| [tests/dev_tests/core.test.mjs](../tests/dev_tests/core.test.mjs) | `collect` 归集边界、`project` 三层上下文与去重、`i18n` 回退、离线 `proposeCheck` 单字符补丁与 1,500 组确定性输入不变量 | Obsidian 真实 `MetadataCache` 是否产出相同快照 |
| [tests/dev_tests/host.test.mjs](../tests/dev_tests/host.test.mjs) | 宿主替身下的按需索引、事件合并、在途删除防复活、缓存未就绪计数、面板全关释放、回源校验与分屏参数 | 真实多窗口、文件系统锁与跨端同步时序 |
| [tests/dev_tests/panel.test.mjs](../tests/dev_tests/panel.test.mjs) | `linkedom` 下的真实 `Panel` DOM 挂载：分组计数、双窗格独立状态、锁定/解锁、六种空态、完成开关以及已知 BUG 的 `todo` 反例 | 真实宿主 CSS 主题合成色、字体折行、中文输入法与屏幕阅读器表现 |
| [tests/dev_tests/docs.test.mjs](../tests/dev_tests/docs.test.mjs) | Markdown 本地断链拦截、`AGENTS.md` ≤150 行预算、`doc/log.md` 四段交接结构、`--handover` 输出 | 文档描述的目标设计已在实机验证 |

所有自动化测试通过仅代表**门禁与逻辑回归通过**。实机表现必须按 [实机验收清单](acceptance.md) 在独立 `test-vault` 中单独取证。
