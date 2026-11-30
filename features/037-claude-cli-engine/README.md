# Claude Code Harness

2026-11-30：已实现，使用 Claude Agent SDK 0.3.332；本机验证 CLI 2.1.332。

## 使用

- 安装并配置 Claude Code。在新对话的 Harness 选择器中选择 **Claude**，也可在设置的「对话引擎」页设为默认。
- 程序路径留空自动检测，支持 `SKIFF_CLAUDE_PATH`；Windows 支持原生 exe 和当前 npm 的 cmd/ps1 包装器。无效显式路径不会回退到其他 CLI。
- 沿用 Claude 的登录、用户/项目配置、skills、MCP 和 hooks，尊重 `CLAUDE_CONFIG_DIR`。CC Switch 自定义配置目录需要与该变量一致。Skiff 不复制密钥、不覆盖 Claude 配置、不投影 pi 供应商。
- 默认 **跟随 Claude 配置**。发送前检测配置变化并重新建立 SDK query，恢复原会话，同时同步有效默认模型。手动选定模型/effort 后保留本对话偏好；重新选择「跟随 Claude 配置」清除偏好。
- 支持流式文本、思考、工具调用/结果、文本附件及已识别 Claude 模型的图片输入、标准权限审批、AskUserQuestion、停止、继续发送、重启恢复和历史正文搜索。
- 首条消息后锁定 Harness。首版采用 Claude 原生 `default` 权限模式，已有 Claude allow/deny 规则仍生效；不提供完整访问、回退、分叉、插话、队列或命令补全。项目/全局用量统计页尚未加入 Claude，聊天消息保留 SDK 返回的 token 用量。

## 实现与打包

`src-tauri/claude/helper.mjs` 运行官方 SDK，使用独立于 Codex 的应用 RPC；`src-tauri/src/claude.rs` 通过现有进程托管和 Tauri 事件转发。`ClaudeRpc.ts`、`useClaudeSession.ts` 和 `claudeState.ts` 分别负责传输、生命周期及消息归一化。

`npm run prepare:claude` 将 SDK 发布文件、helper、构建机 Node 可执行文件和许可证准备到忽略目录 `src-tauri/claude-runtime/`。桌面开发和 `npm run build` 自动执行，Tauri 安装包把该目录作为资源打包，因此最终用户无需单独安装 Node；Claude CLI 仍由用户独立安装。构建机与发行目标必须匹配。Node 许可证优先取本机分发文件，否则从对应 Node 版本的官方仓库下载并缓存。没有修改 Tauri WebView capability 权限。

所有认证及配置内容留在 native/helper/CLI 侧；能力消息只发送模型字段。stderr 不进入界面或日志。历史查询只启动 helper，不创建 Claude query，避免搜索触发 hooks/MCP。

SDK 中断后可能结束迭代器，下一轮会建立新 query 并 resume。进程按 Skiff chat id 归属，WebView 重载会回收该聊天的旧进程；Windows 退出通过既有进程树清理路径处理。

## CC Switch 验证

端点/密钥不写入 SDK `settings.env` 覆盖层。每次发送前检查配置指纹，变更后重新连接并读取 CLI 的有效设置；默认模型用 `setModel` 显式同步，避免 resume 保留旧模型。若宿主继承的认证值与初始文件配置相同，后续子进程不再继承该旧值，防止 CC Switch 删除认证字段后旧 token 复活。只调整子进程环境，不修改系统环境变量。

已用临时目录和本地模拟服务验证 AUTH_TOKEN→API_KEY、地址 A→B→C、默认模型同步、显式模型保留。没有修改用户 CC Switch 的实际供应商或调用生产模型。路由模式依赖 CC Switch 常驻；官方订阅切换及任意自定义路由的生产兼容性未验证。

## 检查

本次结果：489 项 Node 单元测试通过；129 项 Rust 单元测试通过、5 项按原设置忽略；构建、UI 类型检查及样式检查通过。Claude 真实 SDK 集成、明暗主题预览、Claude/pi/Codex 桌面全链路均通过。开发实例占用默认 exe 时，通过 `cargo rustc --bin skiff-desktop -- -o <隔离测试路径>` 生成测试副本，未停止用户实例。重启 Skiff 后才能加载新增原生命令。

- `npm test`：状态归一化、流式去重、工具恢复、停止边界、模型身份和配置迁移。
- `npm run build`、`npm run check:ui`、`npm run test:styles`。
- `cargo check --manifest-path src-tauri/Cargo.toml`，`cargo test --manifest-path src-tauri/Cargo.toml --lib`。
- `npm run prepare:claude && node tests/claude.integration.mjs`：真实 SDK + 真实 CLI + 本地 mock，覆盖配置切换、图片、允许/拒绝审批、提问、中断及历史恢复。
- `node tests/claude.browser.mjs`：1421 mock 预览，明暗主题与 360/1200px、模型/effort、发送和恢复；`tests/model-picker.browser.mjs` 回归 pi/Codex。
- `npm run test:cdp -- --claude`：真实 WebView2 → Tauri → Rust → 打包 Node/SDK → Claude CLI → 本地 mock。沿用原 harness 的临时配置、临时 WebView2 profile、localStorage 备份与还原。
- `npm run test:cdp -- --model-picker` 回归 pi 全链路；`--codex` 回归 Codex。

验证产物位于 `dist/claude-*.png`、`dist/claude/preview-*.png`，不纳入源码。未执行安装器安装/升级、macOS/Linux 或跨架构发布验证。
