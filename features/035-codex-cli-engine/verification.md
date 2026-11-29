# 035 验证记录

日期：2026-11-29。平台：Windows / WebView2。Codex CLI：0.163.0。Node：24.19.0。

## 验证边界

真实 Codex CLI、真实 Rust/Tauri 与 WebView2 均已参与验证，模型服务使用本地 Responses SSE mock；没有调用付费或生产模型，也没有使用用户的真实认证。

协议基线由本机 `codex app-server generate-ts` 输出核对，包括 thread/turn、requestApproval、requestUserInput、history pagination；运行时未启用 `experimentalApi`。首版只声明上述版本和平台通过，其他 CLI 版本需兼容性测试。

## 结果

| 检查 | 结果 |
| --- | --- |
| `npm run build` | TypeScript 与 Vite 构建通过 |
| `npm test` | 452 项通过（包含状态、RPC、历史分页与插话回归） |
| `npm run check:ui` | 通过 |
| `npm run test:styles` | 0 样式错误，126 组对比度检查通过；生成的既有审计快照未纳入本特性 |
| `cargo check --manifest-path src-tauri/Cargo.toml` | 通过 |
| `cargo test --manifest-path src-tauri/Cargo.toml --lib` | 118 项通过，5 项原有依赖真实浏览器的测试保持 ignored |
| `node tests/codex.integration.mjs` | 真实 Codex：握手、新建、发送、流式回复、完成、双进程、恢复、中断、命令审批和实际命令执行通过 |
| `node tests/codex.browser.mjs` | 1421 mock 预览：明暗主题、审批、多问题回答、停止、窄窗口、CLI 设置检测通过 |
| `node tests/settings.browser.mjs http://localhost:1421` | 既有设置交互回归通过 |
| `npm run test:cdp -- --codex` | 真实 WebView2 → IPC → Rust → Codex → 本地模型全链路通过；Skiff relay 列表为空 |
| `npm run test:cdp` | pi 完整回归通过：附件、流式对话、指令、性能恢复、供应商模型、文件树、Git Tree、Update Project、Commit 与文件右键 |

Codex 桌面验证覆盖：

- 首次发送后持久化 `engine=codex`、`codexThreadId`，不写 pi `sessionFile`。
- WebView 重载后恢复同一 thread、用户消息和回复；发送后禁止切换引擎。
- 本地 mock 请求 Codex 执行 `Write-Output SKIFF_TOOL_OK`，Skiff 弹出真实审批；确认后工具输出实际返回模型。
- 第一条对话等待模型时新建第二条对话，后台运行隔离；返回第一条停止，再发下一轮成功。
- 正文搜索读取 Codex 历史，无 pi JSONL 路径依赖；明暗主题截图完成。

Node 新增回归覆盖请求/响应乱序、服务端请求与客户端请求 ID 重叠、超时不重发、退出时拒绝待处理请求、重复/迟到增量、旧 turn 完成事件、工具失败、未知 item、权限拒绝、多问题回复和历史分页重复游标。

## 进程与配置隔离

- CLI 集成使用临时 `CODEX_HOME`、工作目录、本地 mock 服务；结束后验证临时路径边界再清理。
- CDP 同时使用临时 pi、Codex、浏览器及生成目录和独立 WebView2 profile。Codex 模式在写 localStorage 前核对 profile 路径；仍执行 localStorage 快照、finally 恢复及等待落盘。
- CDP 启动前拒绝已占用的 9222，避免附着到其他开发或测试窗口。已有 Vite 1420 时，通过 `SKIFF_CDP_BINARY` 使用复制到临时目录的 debug 二进制，避免第二个 Vite/热重载进程互相干扰。
- 首版采用每个已打开对话一个 app-server，历史搜索最多两个并行读取进程。双进程本机探针中原生 Codex 主进程工作集约 65–72 MiB/个，仅为单次测试观测，不包含 Node 启动器/工具子进程，不代表模型任务峰值。
- Tauri 能力范围保持 main 窗口；新增命令只负责 Codex 版本检测与进程启动，没有向远程网页开放通用执行权限。

## 修复与回归调整

- 实测 WebView 重载会跳过异步 JS teardown，旧 Codex writer 导致恢复报错。现在以 chatId 标识 Skiff 所属进程，启动前回收旧 writer，事件仍使用独立 generation/instanceId。
- `turn/start` 响应可能早于 `turn/started`；停止操作等待实际 turn 标识，不把尚未启动的轮次误判为已停止。
- 发送结果不明时保存已分配的 thread 引用，禁止自动重发；失败历史保留对应身份。
- pi 性能恢复断言改为比较实际持久化的平均速率与首字延迟，不再误比较未持久化的峰值。
- 设置回归更新为当前允许编辑、下次连接生效的行为；只读指令检查限定 `.prompt-settings`，避免把新增 CLI 路径输入框当作提示词编辑器。
- CDP 已直接播种 v7 配置，供应商检查改为确认没有伪造旧版迁移备份；旧版迁移由已有 Rust 测试覆盖。

## 尚未覆盖或未开放

- 生产提供商/ChatGPT 登录的真实模型冒烟、其他平台及其他 CLI 版本没有测试。
- 文件修改审批、权限请求及补充信息的协议/界面有构造事件覆盖；本次真实 CLI 审批链路执行的是命令审批，未触发所有审批种类。
- 大规模历史、数十个常驻对话及异常强杀后的所有工具子进程回收没有压力测试。
- 图片、模型选择与分叉按用户要求不做；Skiff MCP 扩展与内嵌登录尚未实施。插话验证见后文；请求/费用汇总按未知能力处理。

## 截图

- [真实桌面 · 浅色](screenshots/codex-light.png)
- [真实桌面 · 深色](screenshots/codex-dark.png)
- [审批预览](screenshots/codex-preview-light.png)

## 重跑

先启动 `npm run dev -- --port 1421`，再执行 `node tests/codex.browser.mjs`。浏览器测试使用项目本地 `.playwright-cli/node_modules/playwright-core` 和系统 Edge。

CLI 集成脚本在 Windows 上需要 `SKIFF_CODEX_PATH` 指向原生 `codex.exe`；产品本身也支持 npm `.cmd` 自动解析。CDP 使用 `npm run test:cdp -- --codex`，确保 9222 空闲；已有 1420 服务时先构建 Rust，再设置 `SKIFF_CDP_BINARY` 为 debug 可执行文件路径。

## 运行中插话补充验收（2026-11-29）

按用户要求新增插话，图片、模型切换和分叉从后续范围移除。

- `turn/steer` 携带当前 `expectedTurnId`。运行中输入后显示“插话”，支持 Enter，停止按钮始终保留；pi 继续沿用发送并排队。
- 插话不重置当前 turn 的计时、审批或执行状态。只有 Codex 的用户消息事件进入正式历史，确认接收后清空对应草稿并显示提交提示。
- 本地轮次已结束或尚未就绪时拒绝插话；服务端返回轮次不匹配/无活跃轮次时保留草稿，不回退到 `turn/start`。超时、连接失败和内部错误按结果不明处理，不自动重发。
- 停止已知活跃轮次不必等待插话请求响应；提交期间屏蔽重复发送，仍可停止。
- 真实 CLI + 本地 mock 已验证同一 turn 接收插话、后续模型请求包含补充输入、错误轮次 ID 拒绝、已结束轮次拒绝，且没有额外 `turn/started`。
- 真实桌面 CDP 已验证点击插话、模型接收、重载恢复，并比较原输入和插话消息的 Codex turn ID，确认属于同一轮。
- 明暗主题预览覆盖连续插话、完成竞态、拒绝后草稿保留、停止入口和窄窗口。新增 3 项单元测试，完整 Node 测试共 452 项通过。

截图：[浅色插话](screenshots/codex-steer-light.png)、[深色插话](screenshots/codex-steer-dark.png)。
