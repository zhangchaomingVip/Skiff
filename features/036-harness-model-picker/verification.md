# 036 验证记录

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
