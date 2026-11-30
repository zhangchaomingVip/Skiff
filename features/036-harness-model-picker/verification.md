# 036 验证记录

## 模型标识简化（2026-11-30）

- 移除底部标签和完整目录里的通用立方体占位标志，未知家族不占空图标列；Kimi 月亮与 DeepSeek 等已知标志保留。
- Codex 标签和快捷列表省略 GPT 前缀，将连字符转为空格，例如 `GPT-6-Astra` → `6 Astra`、`GPT-5.6-Sol` → `5.6 Sol`；仅改变显示，完整 tooltip、请求 ID、收藏身份、自定义别名及 pi 标签保持原值。
- `tests/modelPicker.test.ts` 9 项通过；生产构建与样式检查通过。`tests/model-picker.browser.mjs` 的明暗主题与窄屏回归通过，包含 Kimi 标志保留、未知家族三列布局、Codex 无占位图标、显示简写且发送仍使用完整模型 ID。

## Codex 权限选择器（2026-11-30）

- 本机 Codex CLI 0.172.0 验证。新对话默认请求批准；旧对话继承；完整访问首次确认、按对话持久化、实际权限回读、运行中锁定、策略限制、失败/未知结果阻止发送与 Windows 沙箱反馈已实现。
- `npm test`：481 项通过。覆盖模式参数、旧记录迁移、真实范围比对、审批人与自动审查区分、额外可写目录、Windows 路径大小写、受限/未知配置、跨线程通知过滤、ACK 尚未确认、超时与订阅清理。
- `node --import ./tests/register.mjs tests/codex-permissions.integration.mjs`：真实 CLI 的继承、工作区/完全访问切换、有效设置通知、发送和重启恢复通过；临时 `config.toml` 内容保持不变。未初始化系统沙箱。
- `node tests/codex-permissions.browser.mjs`：明暗主题、360px、取消/首次确认/确认记忆、权限切换期间禁止发送、恢复与会话隔离、运行中禁用、组织拒绝、实际值不符、沙箱未就绪和重新检测通过。
- `npm run test:cdp -- --permissions`：真实 WebView2 → Tauri → Codex → 本地 mock 通过，覆盖继承只读、完全访问确认、有效权限、发送/刷新恢复、请求批准切换与运行中禁用。临时 Windows 沙箱状态为 notConfigured，明确阻止发送并保留草稿；未向用户实际配置写入任何权限。
- 构建、UI 类型检查与样式审计通过。已查看 `dist/codex-permissions/ask-light.png`、`narrow-dark.png`；真实桌面截图为 `dist/codex-permissions-cdp-{light,dark}.png`。
- 沿用 CDP 临时配置、独立 WebView2 profile 和 localStorage 快照/恢复。没有新增系统访问命令/Tauri 权限。权限协议目前依赖实验性 `thread/settings/update`；不支持的版本明确提示，不自动改用宽松权限。此前统计套件的问题保持单独记录。

## 模型快捷菜单与更多模型（2026-11-30）

- 底部只保留模型品牌图标、短模型名和「思考 档位」，移除 Harness 标志/名称及提供商；完整提供商和模型 ID 留在 tooltip。独立 Harness 选择器与永久锁定不变。
- pi 快捷面板显示当前提供商模型及其他提供商的收藏、当前项勾选、横向思考档位、缓存提示和「更多模型…」。更多模型打开完整目录，支持模型家族与提供商的组合筛选、搜索、收藏、上下文/免费标记及管理提供商；选中后返回快捷面板调整思考档位。
- Codex 直接在快捷面板展示全部目录模型和当前目录外模型，提供思考档位及目录失败重试，无「更多模型」入口。保持运行中的模型/思考配置限制。
- `npm test`：476 项通过；`npm run build -- --emptyOutDir false`、`npm run check:ui`、样式审计通过（0 错误、126 组对比度检查通过）。
- `tests/model-picker.browser.mjs`：明暗主题、320–1200px、pi 两级菜单/筛选/精确提供商/收藏、Codex 全模型列表、模型与思考恢复、原有 Harness 锁定及草稿附件回归通过。`tests/harness-details.browser.mjs` 的长列表及完整模型提示回归通过。
- 真实 pi CDP `npm run test:cdp -- --model-picker` 通过：经「更多模型」选择模型、相同模型 ID 的提供商切换、模型配置和流式响应均通过，临时模型服务收到 7 次请求；本次没有修改原生/RPC 协议。使用独立配置、WebView2 profile 和 localStorage 快照/恢复。
- 截图为 mock 预览：`dist/harness-picker/model-quick-{light,dark}.png`、`model-catalog-{light,dark}-{1200,360,320}.png`、`model-codex-{light,dark}.png`。以下记录中的旧三栏模型面板及底部提供商文字已被替代；此前 Codex 用量统计的完整套件失败不属于本次修复范围。

## 选择器细节优化（2026-11-30）

- 侧栏未锁定的预选图标改为灰色加空心圆点，悬浮和无障碍名称说明「未锁定，发送前可切换」；实际选择后同步图标，首条消息后改为固定主色。
- ≤3 个选项隐藏搜索，焦点直接落在当前项，方向键/Home/End/Enter 可操作；>3 个选项显示搜索。紧凑列表最多 280px / 50vh，仅列表滚动，固定保留「浏览全部」入口。测试用 3、4、8 个模拟选项验证阈值、搜索、空结果、滚动和键盘，不代表新增了可用 Harness。
- 模型标签增加提供商次级灰色、模型名加粗；ID 可省略路径前缀，自定义别名与 API 身份保持原样。完整身份通过 hover/focus tooltip 提供；窄窗口隐藏提供商文本、保留推理强度和展开箭头。修正原先 240px 宽度规则导致的桌面过早截断。
- `npm test`：475 项通过；生产构建、UI 类型检查、样式审计通过（0 样式错误、126 组对比度检查通过）。
- `tests/harness-details.browser.mjs`：明暗主题、3/4/8 项目录、长列表滚动、键盘导航、完整模型提示、360px 布局通过。`tests/model-picker.browser.mjs`：明暗主题、320–1200px、侧栏预选/锁定标识、两种 Harness 选择/发送/恢复、模型和推理交互通过。
- 已查看截图：`dist/harness-picker/selector-light-1200.png`、`selector-dark-360.png`、`long-list-dark-360.png`、`model-label-light-1200.png`。截图均为独立的测试预览，用户的主题、历史和系统缩放不会被改动。本次是展示与菜单交互调整，未重新运行上一节记录的原生 CDP 套件。

## 独立 Harness 选择器（2026-11-30）

- 输入框左上角独立选择 pi / Codex，搜索、当前项勾选、键盘导航、IME、空结果和「浏览全部 Harness」设置入口通过；切换保留草稿 ID、文字和附件。未接入的 Harness（如 magpie）不展示为可选项。
- 首条消息发送后隐藏 Harness 入口，持久化锁定；状态单测覆盖消息回退为空、旧数据迁移、刷新和元数据更新。锁定会话不会被新建对话复用，也不会因空历史从索引中被清除。
- 下方模型面板保留模型搜索、收藏、提供商和推理设置，范围限定为当前 Harness；发送后仍能更换同 Harness 的模型，继续保留运行中的原有限制。
- 侧栏加入固定颜色的 16px 图标及全名悬浮提示，历史缺失 engine 按 pi 显示。检查了明暗主题的桌面、窄窗口和混合 Harness 历史截图：`dist/harness-picker/selector-{light,dark}-{1200,360,320}.png`、`history-{light,dark}.png`。

| 检查 | 结果 |
| --- | --- |
| `npm run build` / `npm run check:ui` | 通过 |
| `npm test` | 474 项通过 |
| `npm run test:styles` | 0 样式错误，126 组对比度检查通过 |
| `node tests/model-picker.browser.mjs` | 明暗主题、320–1200px、两种 Harness 首条发送锁定、草稿附件、刷新恢复、模型/推理、目录重试、插话和默认引擎通过 |
| `npm run test:cdp -- --model-picker` | 通过：真实 WebView2 → Rust → pi → 本地 mock，模型与供应商切换无回归 |
| `npm run test:cdp -- --codex` | Harness 选择/锁定、模型/推理、发送/恢复、审批、插话、并行、停止、搜索/主题通过；完整套件未通过，连续两次在外部 CLI 续聊后的用量统计断言失败（新增轮次 usage 为 null，预期 40 输入 / 12 输出） |
| `tests/sidebar-archive.browser.mjs` | 归档/恢复等前段执行完成；完整套件未通过，模型 tooltip 仍断言旧 route-deepseek-r1，而当前展示提供商与模型 ID。未扩展改造其后续旧家族配置流程 |

桌面测试通过 `SKIFF_CDP_BINARY` 复制现有 debug 程序运行，前端使用当前 Vite；未修改 Rust。使用临时 pi/Codex 配置、本地模型服务、独立 WebView2 profile，并执行 localStorage 快照/恢复。没有访问生产模型服务。上述 Codex 用量统计失败未在本次选择器改动中修复。

以下为 2026-11-29 的原始验证记录，跨引擎模型选择行为已由上面的独立选择器替代。

日期：2026-11-29。Windows / WebView2，Node 24.19.0，Codex CLI 0.163.0。

## 结果

| 检查 | 结果 |
| --- | --- |
| `npm run build -- --emptyOutDir false` | TypeScript 与生产前端构建通过；保留 dist 中的验证程序与截图 |
| `npm run check:ui` | 通过 |
| `npm test` | 470 项通过 |
| `npm run test:styles` | 0 样式错误，126 组对比度检查通过 |
| `cargo check --manifest-path src-tauri/Cargo.toml` | 通过 |
| `cargo test --manifest-path src-tauri/Cargo.toml --lib` | 123 项通过，5 项原有真实浏览器测试忽略 |
| `node tests/model-picker.browser.mjs` | 明暗主题、1200/600/360/320px、搜索与收藏身份、键盘/IME、草稿和附件保留、默认引擎、新建与恢复、目录失败重试通过 |
| `node tests/codex.browser.mjs` | 审批、补充信息、插话、停止、新 Harness 设置程序/认证检测与独立保存通过 |
| `node tests/settings.browser.mjs http://localhost:1421` | 设置导航、编辑保护、主题、运行中配置及窄窗口回归通过 |
| `node tests/codex.integration.mjs` | 真实 CLI 目录分页、模型与 effort 到达 mock 请求、新进程恢复，以及原有停止/插话/审批通过 |
| `npm run test:cdp -- --codex` | WebView2 → IPC → Rust → Codex → 本地模型服务的模型/推理切换、恢复、审批、插话、并行、停止与历史搜索通过 |
| `npm run test:cdp` | pi 发送、供应商与同名模型切换、停用/恢复、附件、性能恢复、文件树及既有 Git 工作台回归通过 |

## 已验证行为

- 引擎分组仅用于浏览；Codex 目录预览不创建 thread。选择具体模型后才改变空白对话引擎；工作区更新使用最新记录并守卫已有消息，避免异步草稿保存期间与发送竞态。
- 已有消息跨引擎通过明确按钮在同项目新建空对话，原对话、原始会话引用和未发送草稿保留。
- pi 的同名不同供应商模型保持独立；旧收藏键兼容；Codex 默认提供商在预览和启动后保持一致，收藏不会丢失。
- 模型选择与实际运行模型分开；恢复时保留尚未发送的显式配置。`turn/start` 携带 `model` / `effort`，`turn/steer` 不携带这两个字段。实际模型请求断言验证字段值。
- 模型目录失败保留当前会话可发送，重试目录不重启会话。目录外模型继续使用 CLI 配置，未声明能力时不生成推理选项。
- 切入不支持图片的引擎保留图片并提示处理，阻止误发；文本附件继续保留并送达。默认引擎仅影响新建与空草稿复用。
- CLI 候选路径检测不保存；坏路径不回退另一程序；相对路径在启动前固定为绝对路径；大输出检测排空管道，stderr 不进入返回结果。

## 截图与隔离

已查看 `dist/harness-picker/light-1200.png`、`dark-360.png`，以及 `dist/harness-settings-light.png`、`harness-settings-dark.png`。其余宽度与两主题截图同目录，生成产物不纳入源码。

1421 预览使用 mock bridge。CLI / CDP 使用临时 `CODEX_HOME`、`PI_CODING_AGENT_DIR`、本地模型服务和独立 WebView2 profile；CDP 同时保留 localStorage 快照、finally 恢复与落盘等待。未修改用户凭据或实际对话索引。

已有开发窗口占用原 debug exe，验证使用 `cargo rustc --manifest-path src-tauri/Cargo.toml --bin skiff-desktop -- -o D:/workspace/Skiff/dist/skiff-harness-cdp.exe` 生成独立程序，并通过 `SKIFF_CDP_BINARY` 让 CDP 复制到临时目录运行，保留用户开发窗口。

初次 Codex CDP 的业务断言通过后，强制退出清理遇到临时目录 EBUSY。测试已改为先正常关闭 Tauri 窗口、等待原生进程所有者清理，再删除临时配置；后续完整运行退出码为 0。一次失败运行遗留目录的单独删除被自动审批策略拒绝，未继续删除该目录。

## 边界

未验证其他 CLI 版本、其他操作系统或生产提供商。`model/list` 是 Codex 目录，不保证覆盖任意自定义提供商；选择模型不会改变其提供商、认证或权限。内嵌登录、多账号、安装升级、跨引擎历史转交、速度和权限编辑不在本期范围。

## Codex 新轮次统计（2026-11-29）

- Rust 桥接层将发出的 `turn/start` 与响应的 thread/turn 身份对应后记录；只写 Skiff 的 `codex-usage` 目录，不扫描或回补 Codex 历史。统计按 Skiff 对话索引筛选，归档仍保留统计。
- Tokens 使用累计读数去重，并限制为本次事件的增量；缓存输入从新增输入中扣除，推理输出不重复累加。未知基线、计数回退、遗漏或中断均标记不完整。外部增量不会算入本轮，插话不新建统计轮次。
- 页面单列 Codex 轮次，支持项目/提供商/模型分组、Tokens、缓存率、时间趋势、日历、状态及耗时。费用保持未定价，不匹配 Pi 的价格配置。
- `npm test`：471 通过。Rust lib：129 通过、5 个原有真实浏览器专项忽略。构建、UI 类型检查、样式及对比度检查通过。
- `tests/session-statistics.browser.mjs` 和 `tests/codex-statistics.browser.mjs`：明暗主题、360/600/1200px、分组、计数隔离、重复记录、缺失用量与费用展示通过。
- 真实 Codex CDP 的全部功能断言通过：发送、模型切换、工具执行、插话、停止、刷新、归档/恢复；先释放 Skiff 写入者，再用独立 CLI 续聊同一线程，统计保持不变。回到 Skiff 新发一轮仅增加 40 输入、12 输出 Tokens。截图：`dist/codex-statistics-light.png`、`dist/codex-statistics-dark.png`。
- 真实 Pi CDP（`--model-picker`）通过且退出码为 0，模型及供应商链路无回归。测试使用独立 CLI 配置、WebView2 profile 和 `SKIFF_USAGE_DIR`，保留 localStorage 快照与恢复。
- Codex CDP 最后清理临时目录遇到 Windows EBUSY，功能断言已通过但脚本退出码为 1；该目录的手动清理被自动审批策略拒绝，保留目录。未验证生产模型费用或其他操作系统。
