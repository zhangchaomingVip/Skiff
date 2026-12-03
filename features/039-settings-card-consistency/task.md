# 039 · 设置页卡片（框框）视觉统一

状态：已完成。创建日期：2026-12-05。

来源：针对三个设置页卡片外观不一致的整理需求（联网与浏览器 / 应用 / 供应商）。

## 背景

三个页面各写了一套「框」：

1. `WebSearchSettings` 用通用 `.settings-group` + `.settings-row`，圆角 `--radius-lg`（8px），行间用分隔线。
2. `HarnessSettings` 用 `<table class="harness-table">` 自己拼框：每个 `<td>` 手写 `border-left/right/bottom`，首末行手写四个角，圆角用 `--radius-xl`（12px）。所以同样的卡片，这一页看着更圆。
3. `ProvidersSettings` 用 `.provider-list .provider-relay-row`，圆角 `--radius-lg`，但每项是独立悬浮卡片（用 `gap` 分隔），启用项带强调色左竖条 + 淡强调底色。

本轮只做「框」的一致性；供应商页启用状态的表达方式见文末（本轮不动）。

## 改动

### 1. 应用页改用通用分组卡片

`HarnessSettings.tsx` 里只有 Pi / Codex / Claude 三项，不需要筛选，用 `<table>` 纯属为了拼框。改为：

- `<table class="harness-table">` → `<div class="settings-group harness-list" role="list" aria-label="应用列表">`
- 每行 `<tr aria-label="Pi 引擎">` → `<div role="listitem" aria-label="Pi 引擎" class="settings-row harness-row">`
- 行内结构不变：`harness-identity`（拖拽手柄 + 程序设置按钮 + 名称/默认徽标/路径）在左，`.harness-row-end` 里依次是版本、升级按钮、启用开关。
- 删掉表头（`已安装 · 3 / 版本 / 升级 / 启用`）。这三列在每一行里都有可见内容或 `aria-label`，表头只是 chrome；数量「3」本来也是写死的装饰。
- `role="list"` + `role="listitem"` 保留了原来的「应用列表」语义与逐行可访问名称，屏幕阅读器仍能按行定位。

交互一行没动：拖拽排序（`onDragStart/onDragOver/onDrop/onDragLeave` + `draggingRef`）、方向键重排、默认徽标、启用开关、升级 loading、程序设置对话框、`dirty/pending` 锁定回调全部原样保留，只是挂载的元素从 `tr/td` 换成了 `div`。

### 2. 清掉表格专用样式

`harness-settings.css` 删除了 `.harness-table*`、`.harness-*-column`、`.harness-toggle-cell` 等 20 条规则，框体/圆角/间距全部交给 `.settings-group`；`--radius-xl` 在该文件里已不存在。

保留并调整的：

- `.harness-row`：`position: relative`、`cursor: grab`、`.is-dragging` 半透明、`.drop-above::before` / `.drop-below::after` 用 2px 强调线替代原来的 `box-shadow` 实现（不再依赖 `td`）。
- `.harness-row-end`：版本 / 升级 / 开关组成固定宽度的尾簇（`gap: var(--space-2)`），版本列宽 170px，因此行与行之间版本号仍像表格一样对齐，又不需要 `<table>`。
- 窄屏媒体查询从「压缩 `<col>` 宽度」改为「压缩尾簇宽度」：≤600px 版本列 104px，≤480px 58px 并隐藏应用图标（与原来 `<=480` 的行为一致）。
- 「应用」页原来的列表有 `margin-top: var(--space-5)`，和联网页（卡片紧跟 `h2`）的节奏不一致；去掉后两页标题到卡片的间距一致。

## 未做：供应商页的启用状态 chip

这一条本轮跳过，原因如下，供后续决策：

- 供应商行里**已经**有一个「小圆点 + 文字」状态（`.provider-row-test-status`：`12 ms` / `待测试` / `连接失败`），视觉语言和联网页的 chip 是同一种；再加一个「已启用」chip 会出现一行两个 chip，互相抢注意力。
- 启用态本身已由行尾的 `.switch` 表达；左竖条 + 4–7% 强调底色的作用是**列表扫描**（5 行里一眼看出哪几个在用），换成中性 chip 的写法会把这个能力削掉。
- 这套底色/竖条被 `image-provider-list` 的 `.is-default` 覆盖规则共用，改动会牵连图片供应商列表。
- 三个页面的「框」已经统一（同 8px 圆角、同 border token、同行内边距），剩下的差异是「分组卡片 + 分隔线」vs「独立卡片 + 间距」，这是由供应商页需要逐行选择、排序、筛选决定的形态差异，不是遗漏。

如果仍要统一状态语言，最小改法是在 `.provider-row-title` 里加一个只对停用行显示的 chip（`已停用`，warning 色），并删掉 `.provider-relay-row::before` 与两条背景染色规则（含 `image-provider-list` 的两条覆盖），约 10 行改动；需要的话可以单独做一次。

## 验证

- `tsc`、`npm run check:ui`、`npm run test:styles`：通过（0 错误、对比度 0 失败）。
- `npm test`：514 通过（本次不涉及 Node 测试，跑一遍确认无回归）。
- `node tests/harness-updates.browser.mjs`：浅色 / 深色各一遍通过。该测试原先按 `<table>` 定位，已改为 `getByRole("list", { name: "应用列表" })` + `getByRole("listitem", { name: "Claude 引擎" })`；同时仍覆盖版本提示、升级按钮位置（与版本文字 ≤12px）、开关、升级成功/失败、离线不虚构新版本，以及 600 / 360 宽度下无横向滚动、行高 <80px。
- `node tests/web-search-settings.browser.mjs`、`node tests/browser-settings.browser.mjs`：通过（同一个设置壳里的相邻页面未受影响）。
- `node tests/providers-settings.browser.mjs`：通过（供应商页本轮未改动，仅作对照）。
- 截图比对：`dist/harness-updates-{light,dark}.png` 与 `dist/web-search-settings-{light,dark}.png` 现在是同一个卡片：8px 圆角、同 border token、行分隔线、行内 padding 一致；标题到卡片的间距也一致。
- 未验证：拖拽排序在真实桌面端的手感（浏览器模拟里未跑拖拽用例，逻辑本身未改动）。

## 追加（2026-12-05）：联网搜索的引擎列表也改成同样的卡片

上一轮把「应用」页并回了 `.settings-group`，但「联网与浏览器」的引擎列表还是「贴在一起 + 分隔线」。本轮按供应商页的写法把它改成独立卡片：

- 容器 `.web-search-engines` 不再挂 `.settings-group`，改成 `display: flex; flex-direction: column; gap: var(--space-3)`，与 `.provider-list` 一致。
- 每张卡片 `border: 1px solid var(--border)` + `border-radius: var(--radius-lg)` + `background: var(--surface)`；删掉 `+ .web-search-engine { border-top }` 分隔线。
- 悬浮从「背景铺灰」改成「边框变色」：删掉 `.web-search-engine-select:hover/:active` 两条背景规则，改为 `.web-search-engine:hover { border-color: var(--accent) }`（同 `.provider-relay-row:hover`）。因为去掉了背景反馈，补了 `.web-search-engine-select:focus-visible` 的强调色 outline，键盘导航仍有可见焦点。
- 保持不动：行首 ✓ 仍标记当前引擎；`radiogroup` 单选、`ⓘ` 展开详情、Key 的保存/测试/清除、方向键切换全部原样。
- 没有直接套 `.provider-relay-row` 类名：它带 `:not(.disabled)` 的强调底色与左竖条（表示「已启用」），套到引擎卡上会让四张卡全部染色。这里复用的是同一套 token 与同一套写法，不是同一个类。
- 详情表单的左内缩从 `--space-5` 调到 `--space-8`，与卡片内标题文字对齐。

验证追加：`tests/web-search-settings.browser.mjs` 新增了卡片外观断言——1px 边框、圆角等于 `--radius-lg`、卡片间距等于 `--space-3`、空闲行背景透明、悬浮时边框变色且背景仍透明、当前引擎仍有 ✓；并把 600×400 无横向溢出的检查保留。`node tests/web-search-settings.browser.mjs`、`browser-settings.browser.mjs`、`providers-settings.browser.mjs`、`npm test`、`test:styles`、`check:ui` 全过。截图：`dist/web-search-hover-{light,dark}.png`（悬浮态）、`dist/web-search-settings-{light,dark}.png`（展开态）。

## 追加（2026-12-05）：应用页也改成独立卡片

三个设置页的列表最终统一成同一种形态：**一条一张卡，卡与卡之间 `--space-3`，悬浮只变边框颜色**。

- `HarnessSettings.tsx`：容器去掉 `settings-group`（`<div class="harness-list" role="list">`），行仍是 `.settings-row .harness-row`，结构、拖拽、开关、升级、程序设置弹窗都没动。
- `harness-settings.css`：`.harness-list` 改成 `display: flex; flex-direction: column; gap: var(--space-3)`；`.harness-row` 加 `border: 1px solid var(--border)` + `border-radius: var(--radius-lg)` + `background: var(--surface)`，`:hover` 变 `border-color: var(--accent)`。
- 需要一条覆盖：全局 `.settings-row + .settings-row` 会给同组行画分隔线（`border-top: 1px solid var(--border-subtle, var(--border))`），卡片之间已经有间距，这里用 `.harness-list > .settings-row + .settings-row`（0,3,0）把顶部边框颜色显式改回 `--border`，不依赖 `--border-subtle` 恰好未定义这个事实。
- 顺带：上一轮把 `<table>` 换成 `role="list"` 时漏改了 `tests/codex.browser.mjs`（它按 `table` / `columnheader` / `tbody tr` 定位），本轮补齐为 `list` / `listitem` 并断言「列表没有列头」，该用例恢复通过。

### 三个页面的最终形态

| 页面 | 形态 | 来源 |
| --- | --- | --- |
| 联网与浏览器 · 搜索引擎 | 独立卡片，行首 ✓ 标当前引擎 | 本轮前半 |
| 供应商 | 独立卡片（启用项另有强调底色 + 左竖条） | 原有 |
| 应用 | 独立卡片 | 本轮 |

四者共用的值：`border: 1px solid var(--border)`、`border-radius: var(--radius-lg)`、卡间距 `var(--space-3)`、悬浮 `border-color: var(--accent)`。

验证追加：`node tests/codex.browser.mjs`、`node tests/harness-updates.browser.mjs`、`node tests/harness-details.browser.mjs`、`node tests/web-search-settings.browser.mjs` 全过（浅/深）；`npm test` 516 通过；`tsc`、`check:ui`、`test:styles` 通过。截图：`dist/harness-cards-{light,dark}.png`（含 hover）、`dist/harness-cards-narrow-{light,dark}.png`（380px）。

## 追加（2026-12-06）：回到「统一容器 + 行内分隔线」

上一轮把三个页面都改成「一品一卡」，但卡片堆叠在三个页面上都没有解决问题，反而制造了新的不一致：同组条目之间有 `--space-3` 的空隙，`border` 重复出现，行内的第二行文字（版本、状态）把行高拉得参差，右侧操作区因为正文长短不同而各走各的。本轮按「分组容器（Grouped Container）」重做，三个页面共用同一套原子。

### 新增的原子（`src/index.css`、`src/tokens.css`）

- `.settings-inset`：容器内的子列表。`border-top` 起头 + `> * + *` 发丝线（`--hairline`，`--border` 的 65% 透明度），子项强制 `border: 0; border-radius: 0; background: transparent`——子项不再有自己的框，这是「不再卡片堆叠」的根。
- `.settings-badge`：统一徽标（版本、模型数、密钥指纹、默认、验证结果），`data-tone=ok|warn|error|idle` 四种语义色 + `is-mono` / `is-accent` / `is-plain` 三个修饰。
- `.settings-radio`：真正的单选圆点（`::after` 的 `scale` 0→1），替掉「借用 checkbox 的 ✓」。
- 语义色成对：`--status-{ok,warn,bad,idle}-{ink,bg}`。浅色下 `--status-warn-ink` 用琥珀 `#b45309`，不再拿 `--color-warning: #805600`（赭土色，一旦以 12% 铺在卡片上就发脏）当文字色；`--inset-selected` 让选中行在深色下也有可读的底色（10% / 浅色 6%）。

### 三个页面

| 页面 | 之前 | 现在 |
| --- | --- | --- |
| 联网与浏览器 · 搜索引擎 | 父开关与引擎各自成卡 | 同一个 `.settings-group`；引擎是 `.settings-inset` 行，分隔线共享父框 |
| 应用 | 一品一卡，版本占一列 170px | 一个容器 + 行分隔线；版本/可升级变成 info 行的徽标，尾部只剩升级 + 开关 |
| 供应商 | 一品一卡 + 启用项强调底色与左竖条 | 仍是独立卡片（逐行选择/排序用得上），但取消「启用就染色」，左竖条只留给真正的默认项 |

- **联网搜索**：父开关、诊断、引擎列表合成一个对象。行压成单行三列 `名称 | 凭据 | 主机`（`grid-template-columns: auto minmax(6.5rem,max-content) minmax(0,1fr) minmax(0,max-content) max-content`，网格而不是 flex，列才能跨行对齐；主机列始终渲染空占位，否则缺主机的行会错位一格）。`ⓘ` → chevron（`aria-expanded` + `rotate: 90deg`）；删掉「通用检索/语义检索/中文检索」这类副标题；`≤600px` 隐藏主机列。自建的地址放在凭据列（它的主机就是它自己）。「安装扩展」并入标题行。
- **开关语义**：开关从 `active`（= 已启用 **且** 已配置 **且** 验证通过 **且** 扩展可用）改绑 `search.enabled`。否则关掉开关时要折叠列表就会出现死锁——全新安装时 `enabled` 为 false，开关显示为关、列表收起、没地方配 Key、`active` 永远是 false。现在开关只表达「用户开没开」，不健康的原因交给旁边的 chip；chip 也只在有问题时出现（扩展未安装 / 待重载 / Key 验证失败 / 未配置 Key / 当前对话未生效），正常时 DOM 里没有 chip。关闭时整个引擎列表折叠。
- **应用**：行固定两行高度——第一行名称 + 默认/版本徽标，第二行路径 + 版本/可升级徽标（`↑ 2.1.334`）；`flex: 1 1 0` 让路径先收缩，徽标不换行。尾部簇只剩升级按钮（`min-width: 84px`，右对齐）+ 开关，于是三行的升级按钮与开关各只有一个 x 坐标。拖拽手柄用固定 24px 的 gutter + `opacity: .6`，hover/focus 才提亮，视觉上连成一列。`≤520px` 折叠路径与升级徽标（升级按钮转强调色 + `title` 承载版本），行高保持 62/63px 不变。
- **供应商**：`模型数 / 密钥指纹 / 测速结果` 全部变成 `.settings-badge`，跟在副标题的端点后面；右侧只剩测速 / 编辑 / 复制 / 开关。删掉 `.provider-relay-row:not(.disabled)` 的强调底色与 `::before` 左竖条（「启用」本来就由开关表达，每行都染色等于没有重点），左竖条只保留给 `.is-default`，同步简化 `image-provider-list` 的两条覆盖。测速结果、未配置模型、密钥指纹分别用 ok/error/warn/idle 语义色。

### 回归

- `tests/web-search-settings.browser.mjs` 重写外观断言：列表在总开关关闭时 `count() === 0`（一开始断言 4 行「关闭时仍显示」，已按新行为反转）、开关开启后行数 = 4、每行单行且三列 x 唯一、`clientHeight` 唯一、无 `.web-search-engine-tagline`、正常时无 chip、`≤600px` 主机列 `display: none`；`ⓘ` 的用例改名为「Exa 设置」。
- `tests/harness-updates.browser.mjs` 不再找 `.harness-current-version`（该列已删），改为断言「三行 `clientHeight` 相同、升级按钮 / 开关 / 拖拽手柄各只有一个 x 坐标、版本徽标在 info 行」，升级提示文案改为 `↑ x.y.z`。
- `tests/providers-settings.browser.mjs` 改为断言「标签在副标题行、尾部簇没有徽标、启用行没有左竖条」，并更新间距期望（meta gap 6px / tag gap 4px）。

验证：`npm run build`、`npm run check:ui`、`npm run test:styles`（0 错误 / 126 对比度对全部通过）、`npm test`（516 通过），以及 `web-search-settings` / `providers-settings` / `settings` / `harness-updates` 四套 browser 用例浅深两色全过。截图：`dist/web-search-setup-*`、`dist/web-search-settings-*`、`dist/web-search-collapsed-*`、`dist/web-search-narrow-*`、`dist/harness-updates-*`。
未验证：`npm run test:cdp` 全链路（需要 1420/9222 端口与 cargo 构建），以及真实桌面窗口下的拖拽手感。
