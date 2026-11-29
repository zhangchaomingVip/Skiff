# 035 · Codex CLI 引擎接入

状态：首版已实现，Windows / Codex CLI 0.163.0 验证通过。创建日期：2026-11-29。使用见 [README.md](README.md)，证据及未覆盖项见 [verification.md](verification.md)。

来源：让 Skiff 直接启动 Codex CLI，将用户输入传给 Codex；Skiff 负责界面与交互，agent 执行逻辑、上下文、工具、提供商和认证由 Codex 控制。先建立任务清单，随后按用户指令实施首版。

## 目标与首版范围

在 Skiff 中新建 Codex 对话，完成文本发送、流式回复、工具过程展示、审批与补充信息、停止、重启后继续对话。沿用 Skiff 的项目、侧栏、草稿、主题和工作台体验。

- 使用 `codex app-server --listen stdio://`，通过双向 JSONL 协议通信。普通终端 TUI 不作为集成接口，`codex exec --json` 不作为持续对话主通道。
- 增加 Codex 引擎，保留现有 pi 引擎及历史。新对话可选择引擎；已有消息的对话不能直接切换引擎或静默转换历史。
- 首版优先验证 Windows。用户独立安装 Codex CLI，并通过 Codex 完成提供商配置与登录；Skiff 提供 CLI 路径、版本、连接与认证状态展示。
- Codex 对话不依赖 Skiff relay 配置，不要求先选择 Skiff 管理的模型。默认使用 Codex 生效的模型、提供商、权限和指令配置。
- 首版不提供 Codex 提供商编辑和内嵌登录，不迁移 pi transcript，不保证复刻 Codex 桌面应用的所有能力。
- 运行中插话接入 `turn/steer`；图片输入和分叉不在当前范围。模型/推理选择与统一 Harness 设置在 [036](../036-harness-model-picker/task.md) 中扩展。Skiff 专属浏览器/搜索工具仍单独规划。
- Design 工作区的图片/视频生成保留现有独立实现，不纳入本次引擎迁移。

## 已验证基础与证据边界

2026-11-29 的本机可行性评估：

- 已安装 `codex-cli 0.163.0`，帮助信息包含 `app-server`、stdio 传输及 `generate-ts`。
- 已用该版本生成协议 TypeScript 类型，确认 thread/turn 请求和服务端主动请求的结构。
- 使用临时 `CODEX_HOME` 和临时工作目录启动原生 `codex.exe`，完成 `initialize` → `initialized` → `config/read`；关闭 stdin 后进程正常退出。
- 探针未启动模型轮次，未读取真实凭据，也未修改产品代码。真实流式输出、工具执行、审批、会话恢复和 Skiff 全链路尚未验证。

官方文档与主分支可能领先于本机版本；0.163.0 是评估基线，不代表已经确定最低支持版本。实现以选定版本生成的协议和可重复测试为准，不盲目启用 experimental 能力。

参考：[App Server 官方文档](https://developers.openai.com/codex/app-server)、[上游实现与协议说明](https://github.com/openai/codex/tree/main/codex-rs/app-server)。

## 架构与职责

```text
React 对话界面 / 项目与草稿
            ↕ 引擎无关的动作、状态和能力
       PiAdapter / CodexAdapter
            ↕ Tauri IPC
       Rust 进程管理与管道传输
            ↕ stdin / stdout JSONL
       pi --mode rpc / codex app-server
```

- Rust 管理可执行文件解析、后台启动、stdin 写入、stdout/stderr 分流、退出和进程树清理。各引擎的启动准备分开，Codex 路径不能调用 pi 的 `prepare_runtime` 或安装 pi 扩展。
- 适配层处理协议、请求关联、事件归一化和能力差异；组件不直接判断 pi/Codex 原始事件。不要为 Codex 伪造 pi 的完整 RPC 接口。
- Codex 是对话内容、执行状态、工具运行及上下文的权威来源。Skiff 不另建 agent 循环，不自动重发结果不明的用户输入，也不重放工具调用。
- 首版优先沿用现有按对话管理进程的运行池，每个活跃 Codex 对话拥有独立 app-server 进程；A 阶段验证资源成本后固定方案。若改为共享进程，必须先补齐按 threadId 路由和故障影响范围的设计。
- Skiff 保存项目归属、标题、置顶、归档、草稿和引擎会话引用；Codex 保存自身 transcript。通过受支持的 thread API 读取/恢复，不将 Codex 文件套入 pi JSONL 解析器。
- 产品运行遵循用户的 `CODEX_HOME` 和 Codex 配置层级，不复制或覆盖认证文件。测试使用独立临时目录，进程环境覆盖仅作用于测试子进程。
- Codex 对话首版使用本地派生标题或用户自定义标题，不调用现有 relay 标题模型。缺失费用、缓存细分或上下文读数显示未知，不借用 pi 价格和统计公式填充。
- pi 专属系统提示词、联网开关、浏览器扩展和供应商控件不在 Codex 对话中宣称生效。Codex 自己配置的工具与 MCP 由 Codex 加载和执行。

## 主要代码边界

| 位置 | 当前耦合与预期调整 |
| --- | --- |
| `src-tauri/src/lib.rs` | 拆分公共进程管理与 pi 启动准备，增加 Codex 生命周期 |
| `src/rpc/RpcClient.ts` | 保留 pi 协议，新增支持 Codex 请求、通知和服务端请求的客户端 |
| `src/chat/usePiSession.ts`、`usePiSessions.tsx` | 抽出引擎会话接口，接入运行池、后台状态与生命周期 |
| `src/chat/reducer.ts`、`parse.ts`、`types.ts` | 建立统一展示状态，支持 Codex item/turn 及错误终态 |
| `src/chat/workspace.ts` | 引擎标识与引擎会话引用，旧数据按 pi 解释 |
| `src-tauri/src/history.rs`、`src/chat/turns.ts` | 按引擎处理历史、搜索与分叉/删除能力 |
| `src/chat/titleGeneration.ts`、统计与航行台相关模块 | 去除 Codex 对 pi relay 和费用口径的依赖 |
| 设置、输入区、对话操作与 `tests/` | 引擎入口、能力展示、预览及全链路验证 |

具体新增模块名在实现时确定，避免将全部逻辑继续堆入 `lib.rs` 和 `usePiSession.ts`。

## 执行任务

### A. 协议与运行验证（P0，后续阶段前置）

- [x] A1. 固定开发/验收 CLI 版本，生成并筛选所需协议类型，记录稳定接口、可选能力及最低版本策略；与官方文档差异写入 `verification.md`。
- [x] A2. 将已有握手探针整理为可重复的隔离测试，覆盖启动、初始化、请求响应、关闭 stdin、超时及进程异常退出。
- [x] A3. 用真实 Codex + 临时配置 + 本地 mock 模型服务验证新建、发送、文字增量、工具调用、完成、中断和重启恢复；确认实际 provider 请求格式。
- [x] A4. 验证命令/文件审批、用户补充信息的请求与回复结构，以及取消后的请求失效行为；若补充信息依赖实验能力，明确版本门槛和首版处理方式。
- [x] A5. 验证两个独立 app-server 共用同一隔离 Codex 数据目录的会话隔离、资源成本及退出行为，固定进程拓扑。

验收：从隔离脚本跑通完整一轮及恢复同一 thread，保留脱敏事件样本；握手成功不能替代完整轮次验收。

### B. 引擎契约与工作区数据（P0，依赖 A）

- [x] B1. 定义引擎接口：连接、新建/恢复、发送、中断、交互回复、断开，以及可选能力；分别实现 pi 和 Codex 适配边界。
- [x] B2. 为对话增加引擎判别和对应会话引用；缺失引擎字段的旧记录按 pi 读取，保留现有 `sessionFile`、项目、标题、置顶、归档和草稿。
- [x] B3. 定义事件身份：chatId、进程 generation、threadId、turnId、itemId/requestId；重连、切换、关闭后的迟到事件不得污染新状态。
- [x] B4. 增加数据兼容和引擎路由回归，覆盖旧工作区加载、新 Codex 对话持久化、pi/Codex 并行与应用重启。

验收：旧 pi 对话无需迁移即可继续，Codex 对话具有独立引用；同项目下不同引擎的消息不串流。

### C. 原生进程与 Codex RPC（P0，依赖 A、B）

- [x] C1. 支持显式 CLI 路径与 PATH 探测、版本检测、Windows 原生 exe/npm 启动器解析；后台启动，避免把用户输入拼入 shell 命令行。
- [x] C2. 拆分启动准备，Codex 仅继承其配置环境和目标工作目录，不执行 pi 配置投影、提示词和浏览器扩展安装。
- [x] C3. 实现初始化、请求 ID 关联、result/error 解析、通知订阅及服务端主动请求回复；stdout 只作为协议流，stderr 独立处理并脱敏。
- [x] C4. 实现启动/写入超时、异常退出、待处理请求失败收敛和监听释放；写入结果不明时不自动重发用户输入。
- [x] C5. 正确区分中断当前轮次与销毁进程；重连、关闭和应用退出只清理 Skiff 创建的进程树，并审查 Tauri 原生命令与 capabilities。

验收：真实 Codex 可由 Rust 启停和双向通信，退出后没有所属残留进程；pi 原有生命周期回归通过。

### D. 对话、工具与用户交互（P0，依赖 B、C）

- [x] D1. 接入 `thread/start`、`thread/resume`、`turn/start`、`turn/interrupt`，按 Codex 确认结果更新发送和停止状态。
- [x] D2. 映射 item/turn 事件，展示文字增量、可用的推理摘要、命令、文件变更、MCP 工具和最终结果；正确区分失败、中断、完成和连接断开。
- [x] D3. 接入审批及补充信息 UI，回复保留服务端 requestId；支持键盘操作、重复提交防护、请求撤销和过期，不将旧请求回复到新进程。
- [x] D4. 覆盖运行中切换对话、后台完成/等待交互、两个对话并行、停止与完成竞态；切换界面不终止后台运行。
- [x] D5. 为未知 item 保留可理解的占位/详情，不丢弃后续事件；按 CLI 能力关闭尚未支持的队列、图片和分叉入口。

验收：用户能在真实 Skiff 窗口完成「输入 → 流式回复 → 工具/审批 → 完成」，中断后可发起下一轮，两个对话互不干扰。

### E. 历史、配置边界与产品入口（P0，依赖 C、D）

- [x] E1. 新对话提供引擎选择，首版保留既有默认引擎；有消息后固定引擎。设置提供 Codex 路径、检测、版本及配置/登录指引。
- [x] E2. 显示脱敏的认证状态和实际模型信息，使用 Codex 默认配置，不把 relay 缺失当作 Codex 发送前置错误；认证失败给出可操作提示。
- [x] E3. 通过 Codex API 恢复历史，覆盖分页、工具结果、重复加载去重、thread 丢失和恢复失败；读取失败不能静默新建空对话替代原 thread。
- [x] E4. 按引擎处理正文搜索、归档和删除。首版归档保持 Skiff 本地目录语义；移除 Codex 对话只移除 Skiff 索引并明确说明保留 Codex 历史，不调用 pi 文件删除逻辑。
- [x] E5. Codex 对话跳过 relay 标题生成及 pi 提示词/搜索/浏览器设置；标题使用本地派生与手动命名。
- [x] E6. 接入可用 token/context 读数并区分累计与当前上下文；不支持的成本和指标显示未知，统计与航行台按能力降级。

验收：未配置 Skiff relay 的用户仍可使用已配置的 Codex；应用重启后继续原 thread，旧 pi 历史、搜索和删除不受影响。

### F. 回归与交付（P0，依赖 A–E）

- [x] F1. 协议/状态测试覆盖失败、重复和迟到事件、审批失效、中断竞态、配置缺失及多对话；使用录制或构造的脱敏事件样本。
- [x] F2. mock bridge 补充 Codex 场景，在 1421 预览验证明暗主题、窄窗口、键盘交互及能力不可用状态。
- [x] F3. 扩展或新增桌面 CDP 验证，覆盖 WebView2 → Tauri → Rust → 真实 Codex → 本地 mock 模型，断言用户输入到达和回复落入 DOM；包含工具、审批、停止、恢复及双对话。
- [x] F4. 测试使用临时 `CODEX_HOME`、工作目录与 mock 凭据；保留现有临时 `PI_CODING_AGENT_DIR` 隔离。WebView2 profile 未独立隔离时，必须完整备份 localStorage、在 finally 恢复，并等待持久化后退出。
- [x] F5. 运行 `npm run build`、`npm test`、`npm run check:ui`、`cargo check --manifest-path src-tauri/Cargo.toml`、`cargo test --manifest-path src-tauri/Cargo.toml --lib`；涉及样式时运行 `npm run test:styles`。执行既有 `npm run test:cdp` pi 回归及新增 Codex 全链路检查。
- [x] F6. 补充安装/版本要求、功能支持表和 `verification.md`，记录命令、结果、截图及未覆盖项；真实服务冒烟与本地 mock 结果分别标注，不将未测能力写为支持。

验收：A–E 的产品行为有完整链路证据，pi 回归通过，配置和历史隔离可验证，已知限制清晰。

### G. 范围调整与后续能力

035 首版实现插话，未纳入图片、模型选择和分叉。模型选择现由独立的 [036 · Harness 与模型选择器](../036-harness-model-picker/task.md) 接续；图片和分叉仍不在当前范围。

- G1：图片附件与分叉不纳入实现；Codex 模型与推理选择迁至 036，按其范围单独验收。
- [x] G2. 接入 `turn/steer`，绑定 `expectedTurnId`；运行中可插话并保留停止按钮。服务端拒绝时保留草稿，不降级为新一轮；超时或连接失败不自动重发。验证真实 CLI、桌面链路及明暗主题。
- [ ] G3. 通过 Codex 支持的 MCP 等接口接入 Skiff 浏览器/搜索，重新设计鉴权、租约、审批与工具展示。
- [ ] G4. 根据需要接入 Codex 登录和配置管理 UI，仍由 Codex 持有认证与提供商配置。

## 完成标准

首版以 A–F 全部验收通过为完成条件。Skiff 能稳定驱动用户自行配置的 Codex，展示并回应必要交互；Codex 负责执行与持久化，pi 既有行为保持兼容。G 阶段单独安排，不因首版发布而自动标记完成。
