# Claude Code CLI 接入评估

日期：2026-11-30。状态：评估归档；后续已采用 SDK 方案落地，实际范围与验证见 [037 实现记录](../features/037-claude-cli-engine/README.md)。下文保留接入前的调研与估计。

## 结论

技术上可行，建议作为 Skiff 第三种独立 Harness 接入。现有对话 UI、进程托管、草稿、工具展示和 Harness 选择器可以复用；Claude 的会话协议、权限回调及历史恢复需要独立适配。整体为中等偏高工作量，不能只增加一个下拉选项。

检查本机 t3code 源码后，建议优先验证小型 Node sidecar + 官方 Claude Agent SDK，并通过 `pathToClaudeCodeExecutable` 指向用户安装的 CLI；Rust 负责 sidecar 生命周期，前端仍通过 Tauri IPC 接入。SDK 已提供权限回调、模型修改、中断及历史读取，可减少自行维护控制协议的工作。代价是增加 Node 运行时、SDK/CLI 版本配套和发行打包工作，第一阶段需验证这一成本。

直接由 Rust 托管 Claude 原生进程、使用双向 stream-json 仍是可行备选，初始化已实测通过；若采用，需要独立承担控制协议、历史解析与升级兼容。该协议不等同于 Codex app-server JSON-RPC，也不能把 SDK 方法名直接当作 wire protocol。不要在浏览器 React 进程中运行 SDK，也不要为此将进程权限暴露给前端。

## t3code 实现核对

参考本机 `D:/workspace/t3code`，HEAD `c7de676dea`，只读检查，未运行其服务或修改其数据。

- 主聊天在 `apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts:1890` 调用官方 SDK `query({ prompt, options })`；`prompt` 来自保持开放的异步队列。`apps/server/package.json:38` 声明 SDK 依赖 `^0.3.321`。不是自己解析终端画面，也不是把主聊天改成一次性 API 请求。
- `ClaudeAdapterV2.ts:2751` 将配置的 binaryPath 传给 `pathToClaudeCodeExecutable`，保留 Claude Code 系统提示词 preset 并追加 T3 指令；配置和用户文档明确沿用本机 Claude 安装、登录、skills 与 plugins，独立账号通过 `CLAUDE_CONFIG_DIR` 隔离。
- `ClaudeAdapterV2.ts:2711` 设置原生 permissionMode，`:13799` 安装 `canUseTool` 回调；`:13589` 将 AskUserQuestion 转换成 UI 提问，等待答案后通过 updatedInput 返回 SDK，取消时返回 deny。普通工具审批、计划卡、MCP elicitation 分别适配，不是统一自动允许。
- `ClaudeAdapterV2.ts:2650` 使用 resume / sessionId 区分恢复与新建；`apps/server/src/claudeHistoryWorker.ts:1` 使用 SDK getSessionMessages / forkSession。自定义配置目录的历史查询放在独立进程，避免修改全局 process.env 造成账号串用。
- `ClaudeAdapterV2.ts:2080`、`:2112`、`:2240` 分别调用 SDK setModel、setPermissionMode、interrupt；框架自己管理请求取消、进程退出、子进程清理和事件归一化。这些复杂行为并不会因为采用 SDK 而全部消失。
- `apps/server/src/provider/ClaudeProvider.ts:538` 通过 initializationResult 读取能力；检测配置关闭 hooks、排除 MCP 等启动副作用，并禁用会话持久化。应借鉴这种区分「被动检测」与「正式会话」的处理。
- `apps/server/src/textGeneration/ClaudeTextGeneration.ts:328` 的确直接执行 `claude -p`，但属于辅助文本生成路径；不能用它代表主聊天架构。

对 Skiff 的意义：使用 SDK 与沿用本机 CLI/登录并不矛盾。t3code 已有 Node 服务与 Electron，SDK 宿主成本较低；Skiff 为 Rust/Tauri，需要显式解决 sidecar 打包。借鉴其 SDK 边界和权限/历史语义即可，不宜搬入其整套 Effect/WebSocket/多端编排框架。源码中的现有登录复用是技术实现证据，不构成对第三方认证条款或授权状态的判断。

## 本机验证结果

| 项目 | 结果及证据范围 |
| --- | --- |
| 安装版本 | `claude --version` 返回 `2.1.332 (Claude Code)`，与用户截图一致 |
| PowerShell 入口 | `C:/Users/49772/AppData/Roaming/npm/claude.ps1` |
| npm Windows 包装器 | `claude.cmd` 直接转发到原生 `bin/claude.exe`，不是旧式 Node `cli.js` |
| 实际原生程序 | `C:/Users/49772/AppData/Roaming/npm/node_modules/@anthropic-ai/claude-code/bin/claude.exe` |
| 登录检测 | `claude auth status --json` 的白名单字段为 `loggedIn: true`、`authMethod: oauth_token`、`apiProvider: firstParty`；不记录账号、凭据或 token |
| CLI 能力 | 帮助确认 `--input-format stream-json`、`--output-format stream-json`、`--include-partial-messages`、`--resume`、`--session-id`、`--effort`、`--permission-prompts host` |
| 双向握手 | 向 stdin 发送 `control_request / initialize`，收到 `control_response / success`，进程正常退出 |
| 初始化结果 | 包含 models、commands、agents、权限模式、session_state、版本与 capabilities；隔离环境返回 `default` 权限模式、`idle` 状态 |
| 模型目录 | 隔离环境返回 default、opus、fable、sonnet、haiku，以及 low/medium/high/xhigh/max 能力字段；这是 CLI 目录，不证明真实账号或自定义服务对每个模型均可调用 |

握手使用临时工作目录与 `CLAUDE_CONFIG_DIR`、`--bare`、空设置源、严格 MCP 配置、禁用工具、禁用会话持久化、虚拟 API key 和 `127.0.0.1:1` API 地址。发送模型 prompt 数为 0，未调用真实模型，也未修改用户 Claude 配置或 Skiff 工作区。探针与下载的官方文档快照位于忽略目录 `dist/claude-assessment/`。

初始评估没有验证真实回复、执行工具、审批往返、图片、多轮恢复、运行中中断或 CLI 版本升级后的兼容性。后续 CC Switch 专项验证增加了真实 SDK/CLI 与本地 mock 服务的多轮请求，不涉及生产模型调用，结果见下节。

## CC Switch 兼容性：本机 SDK 实测

2026-11-30 补充：本机 CC Switch `live-state.json` 显示 Claude 为 `direct`；用户 `~/.claude/settings.json` 含端点、认证环境字段与默认 model。当前宿主环境也有同名认证和端点变量，值与配置文件相同；只比较相等性，未记录或展示值。Skiff 目录没有项目级 Claude settings 文件。

### 实现依据

- CC Switch `src-tauri/src/services/provider/claude_direct.rs` 的 switch_to 将供应商关键字段写入 Claude settings；默认路径由 `src-tauri/src/config.rs` 解析为 `~/.claude/settings.json`。它的自定义配置目录必须和 SDK 启动 CLI 时的 `CLAUDE_CONFIG_DIR` 一致。
- CC Switch 用户手册 `docs/user-manual/zh/2-providers/2.2-switch.md` 区分直连改写客户端配置、路由改变转发目标、聚合按模型分发，并声明 Claude 支持配置热重载。
- SDK 的 settings 是启动参数覆盖层；不能把文件配置读一次后原样塞进这个覆盖层，否则会压住 CC Switch 后续写入。

### 验证方法与结果

使用官方 SDK **0.3.332** + 本机 Claude Code **2.1.332**。SDK 单独安装在忽略目录 `dist/claude-assessment/sdk-probe`，没有改 Skiff package.json/lockfile。每组测试使用临时配置目录和 cwd，关闭 hooks/MCP/工具和会话持久化。真实 CLI 的模型请求全部由回环地址上的本地模拟服务响应，密钥均为测试占位值。

按 CC Switch 直连模式的机制修改临时 settings.json：第一轮为端点 A、密钥 A、Sonnet；第一轮完成后改成端点 B、密钥 B、Opus，等候 2.5 秒，再向同一个 SDK query 发送第二轮；最后用新 query 验证重新启动的读取行为。

| 启动方式 | 第一轮 | 修改文件后的同一 query 第二轮 | 新 query |
| --- | --- | --- | --- |
| 从 user settings 读取，不传端点/认证覆盖 | A + 密钥 A + Sonnet | **B + 密钥 B + Sonnet** | **B + 密钥 B + Opus** |
| 同时继承旧端点 A/密钥 A 的进程环境 | A + 密钥 A + Sonnet | **B + 密钥 B + Sonnet** | **B + 密钥 B + Opus** |
| SDK `settings.env` 固定端点 A/密钥 A | A + 密钥 A + Sonnet | **A + 密钥 A + Sonnet** | **A + 密钥 A + Opus** |

上述 9 个模拟模型请求均成功，服务端检查了实际目标、认证值与 model 字段。这里测试的是普通顶层 model 变更；未测试所有模型别名环境映射、聚合模型清单刷新或任意项目/托管策略覆盖。

结论：**SDK 不阻止 CC Switch 切换。该版本实测长驻 query 会热更新端点和密钥，但不会自动切换本次测试的默认模型。** 即使没有显式传 SDK model 参数，已打开 query 也保留启动时选定的模型；不能把「配置热重载」等同于「所有会话参数同步刷新」。

### Skiff 接入约定建议

1. 使用共享 Claude 配置目录；正式运行明确启用 user/project/local 设置源，不采用探针用的 `--bare` 或空 settingSources。
2. 默认不通过 SDK `settings.env` 固定认证、端点或模型映射，不把当前文件快照缓存为启动覆盖配置；也不让 Skiff pi providers 投影进入 Claude。
3. 模型选择区分「跟随 Claude 配置」和「本对话显式选择」。前者在配置变更后于空闲时刷新目录并应用新模型，或重新建立 query 后 resume 原 session；后者保留选择，但需检查新供应商是否支持该模型。重新启动读取默认模型已验证，resume 后默认模型优先级仍需专门测试。
4. 端点/密钥的自动热更新可能影响同一任务的后续模型请求，已发出的 HTTP 请求不会迁移；本次只测试轮次间修改，不承诺正在生成的响应中途切换。
5. 路由模式下，只要 CLI 已指向 CC Switch 本地代理，后续请求的上游由 CC Switch 决定；代理需持续运行。模型可用性与目录仍需独立刷新。这一结论来自其实现/文档，本次未操作用户代理或真实供应商。
6. 外部切换回官方登录、删除认证字段、变更 CLAUDE_CONFIG_DIR、项目/托管设置覆盖以及继承的旧环境变量回退，均需补充测试。本次密钥 A→B 成功不能推导删除密钥后旧环境值绝不会复活；不得静默更改用户系统环境变量。

本次没有在 CC Switch UI 点击切换，没有读取其供应商数据库中的密钥，也没有修改真实 Claude settings。探针与结果为 `dist/claude-assessment/sdk-switch-probe.mjs`、`sdk-switch-*-result.json`；第一组结果为 `sdk-switch-result.json`。

## 能力与首版范围

| 能力 | 接入方式与建议 |
| --- | --- |
| 流式文本与思考 | 映射 `stream_event`；完整 assistant 消息与增量事件需要合并去重，不能重复追加 |
| 工具调用 | 映射 tool_use / tool_result，维护 tool id；保留主会话与子代理归属，未知块保留可读降级展示 |
| 多轮会话 | 同一进程保持 stdin 开放；以 Claude `session_id` 关联 Skiff chat id |
| 停止 | 优先协议级 interrupt，等待终态；进程树清理作为退出/故障兜底。Windows 不应把强杀当作正常中断 |
| 恢复 | `--resume <session_id>` 恢复执行上下文；历史展示另行处理，不能假定 resume 会自动重放全部消息 |
| 历史展示 | SDK 有 `getSessionMessages` / `listSessions`；直接 CLI 方案需验证 transcript 读取，或先保存 Skiff 自己创建会话的展示快照。首版不自动导入用户全部 Claude 会话 |
| 模型和英文档位 | 读取初始化目录和能力；配置变更只在空闲时应用并确认生效。保留目录外当前模型，避免硬编码模型版本和所有模型共有档位 |
| 审批与提问 | 独立适配 host 权限请求及 AskUserQuestion；允许、拒绝、取消、超时和重复请求均需处理。已有审批 UI 可复用外观，不能复用 Codex 的请求结构 |
| 权限模式 | 首版先支持标准审批，按验证结果增加 plan / acceptEdits；Claude 权限不等同于 Codex 文件沙箱，不能照搬 Codex「完全访问」语义 |
| 图片与文本附件 | 官方流式输入支持结构化消息；后续按实际 CLI 测试开放图片，首版至少支持现有文本附件 |
| 用量 | 使用 Claude result 的 usage / modelUsage / total_cost_usd；避免将增量、完整消息和 result 累计三次。订阅下的估算成本不能标为用户实际扣费 |
| Skills / MCP / hooks | 正式会话应明确继承 Claude 自身配置范围，并验证启动副作用；隔离探针的 bare 模式不应成为默认启动模式 |
| 编辑回退、插话、分叉 | 后续范围。Claude interrupt + 下一条消息不能直接标成 Codex steer，首版运行中禁止发送或明确排队语义 |

权限有已观察到的版本差异：本机 CLI help 的 `--permission-mode` 包含 `manual`，初始化返回 `default`，官方 SDK 的 PermissionMode 也使用 `default`。需通过实测建立 CLI 参数与协议模式映射，不能盲传同一字符串。

## Skiff 改动位置

1. **Harness 配置与检测**：`src/chat/harnessConfig.ts`、`src-tauri/src/harness.rs` 增加 claude、claudePath 和建议的 `SKIFF_CLAUDE_PATH`；保留旧配置默认行为。Windows 支持原生 exe 和已验证的 npm 包装器解析，不能无条件沿用只支持 Node shim 的逻辑。
2. **进程及传输**：新增 `src-tauri/src/claude.rs`、`src/rpc/ClaudeRpc.ts`，复用 `rpc_send` / `rpc_stop` 的底层托管能力；独立处理 control_request / control_response、关联 ID、未知消息、超时及退出。检查 Tauri 命令注册和 capability，预计不需要扩大 WebView 权限。
3. **会话状态**：新增 `useClaudeSession` 和 Claude 事件归一化模块；接入 `src/chat/usePiSessions.tsx` 的 runtime 分发。现有 `EngineSession` 直接依赖 `ReturnType<typeof usePiSession>`，适合小范围提取通用契约，避免让第三引擎继续伪装 pi 状态。
4. **工作区保存**：更新 `types.ts`、`workspace.ts`、SessionTarget 的二选一类型与校验，持久化 Claude session id 和选择偏好。当前 normalizeWorkspace 遇到非 pi/codex 引擎会返回 null；遗漏这里会使包含 Claude 会话的整个索引无法正常载入。
5. **配置作用域**：审查 `engine === codex ? ... : pi` 分支，包括标题生成、供应商路由与模型配置。Claude 不得落入 pi provider 投影，也不修改 Codex 配置；继承 `CLAUDE_CONFIG_DIR`，不解析或复制登录 token 到前端。
6. **界面**：HarnessPicker、HarnessSettings、HarnessIcon、能力开关增加 Claude。保留首次发送后锁定 Harness 的规则，使用 Claude 橙色标志和统一英文 effort 标签；权限面板显示 Claude 的实际语义。

## 风险与验证门槛

- **协议兼容**：官方文档主要承诺 SDK API；直接控制流应有独立适配层、最小支持版本、可回放样本以及未知事件容错。握手成功不代表所有控制请求均稳定。
- **审批不中断也不误放行**：按 request id 去重；断连和超时不能默认允许；取消后清理等待项。`canUseTool` 只接收权限规则最终需要询问的调用，并不拦截所有工具执行。
- **恢复一致性**：验证 session id/cwd/config dir 组合、聊天切换、重启、多窗口冲突和工具结果去重；恢复失败必须显示错误，不能静默新建并丢失上下文。
- **用户配置与桌面环境差异**：桌面程序的 PATH、环境变量和 Git Bash 检测可能不同于当前 PowerShell；本机命令可用不等于打包后自动检测可用。
- **产品认证边界**：官方 Agent SDK 文档写明，未经事先批准，第三方开发者不能在产品中提供 claude.ai 登录或其额度。当前已有本机 OAuth 登录只说明安装状态；不能据此承诺第三方分发可共享订阅额度，直接 CLI 方案也不应被视为规避该限制的依据。对外发布时需核实适用条款/授权，或采用 API key/官方支持的第三方云认证。

建议实施顺序与粗估（单人工作日，基于现有双引擎架构，非交付承诺）：

| 阶段 | 内容 | 粗估 |
| --- | --- | --- |
| 协议验证 | 隔离 mock 模型服务；多轮、流式、工具审批、拒绝、AskUserQuestion、中断、恢复和模型变更；确定直接 CLI 或 SDK sidecar | 1–2 天 |
| 首版闭环 | 第三 Harness、进程生命周期、消息/工具展示、标准审批、停止、恢复、模型与 effort、设置检测 | 3–5 天 |
| 回归与发行验证 | 明暗主题、窄窗口、旧索引兼容、Windows 启动/清理、pi/Codex 回归、隔离真实 CLI CDP | 1–3 天 |

预计可用首版合计 5–10 个工作日；完整历史导入、复杂 MCP 交互、子代理可视化与跨版本支持另行评估。首个决策点是协议验证通过，不应先铺完所有 UI 再处理权限与恢复。

## 来源

- 本机 `claude --version`、`claude --help`、`claude auth status --json` 的限定字段，以及独立 stream-json 初始化探针。
- [Claude Code 非交互运行](https://code.claude.com/docs/en/headless)
- [Claude Agent SDK TypeScript API](https://code.claude.com/docs/en/agent-sdk/typescript)：Query、ModelInfo、getSessionMessages、SDKResultMessage、PermissionMode。
- [流式输入与中断](https://code.claude.com/docs/en/agent-sdk/streaming-vs-single-mode)
- [SDK 权限](https://code.claude.com/docs/en/agent-sdk/permissions)
- [SDK 认证及第三方产品限制](https://code.claude.com/docs/en/agent-sdk/authentication)

文档读取于评估当日；接口能力以实际选定的 CLI/SDK 版本为准。
