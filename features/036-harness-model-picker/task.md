# 036 · Harness 与模型选择器

状态：已实现并通过隔离验证（Windows；模型选择为 CLI 0.163.0，权限选择为 CLI 0.172.0）。创建日期：2026-11-29。基于 035 的 pi / Codex CLI 双引擎接入。

## 目标与边界

- 输入框左上角独立选择 Harness，采用 Quick 风格的扁平列表、当前选中勾选和「浏览全部 Harness」入口；后者打开现有引擎设置。选项 ≤3 时隐藏搜索并聚焦当前选项；>3 时显示搜索。列表最多约 5 行，超过后滚动，底部入口固定。当前仅支持已接入的 pi 与 Codex。
- 输入区下方显示模型品牌图标、模型名与英文档位（如 `5.6 Sol low`），去掉分隔点、「思考」文字和下拉箭头；Harness 选择器保留 8px 小箭头。pi 点击后展示当前提供商模型与跨提供商收藏、横向英文思考档位，通过「更多模型」打开完整目录；Codex 等非 pi 直接列出所有模型，不显示更多模型入口。
- 引擎是执行对话的 CLI。pi 的供应商/relay 与 Codex 自己的提供商配置保持各自作用域，同名模型按引擎与提供商区分身份。
- 仅首次发送前显示和允许操作 Harness 选择器；发送后持久化 `harnessLocked`，消息回退、恢复、重启均不解锁。更换 Harness 需从「新对话」开始。模型和推理设置继续沿用原有规则，运行中不修改当前轮次的配置。
- 侧栏所有对话行在标题前显示 Harness 图标：未锁定时为灰色图标加空心圆点，悬浮说明发送前可切换；锁定后 pi 为深黑像素标志，Codex 为黑灰色 OpenAI 标志，深色主题对应使用浅灰单色。16px 小尺寸、明暗主题分别适配，旧记录缺失 `engine` 时按 pi 显示。
- 下方标签仅省略模型 ID 的路径前缀，保留自定义别名原文；提供商与完整模型 ID 通过悬浮/键盘焦点提示查看。pi 完整目录包含搜索、模型家族/提供商筛选、当前项、收藏、上下文和免费标识；家族仅按模型标识推断展示，不改变配置结构或 API 请求。完整目录选中模型后回到快捷面板，便于继续调整思考档位。
- 模型图标仅展示已识别的家族标志（如 Kimi、DeepSeek），没有标志时不使用通用占位图标或空图标列。Codex 标签及快捷列表将 `GPT-6-Astra` 显示为 `6 Astra`，保留完整身份提示、API ID 和自定义别名；pi 名称不受该规则影响。
- Codex 输入区独立显示权限标签，可选择「请求批准」或「完全访问」，具体规则见下。pi 不显示不受其运行时保证的权限开关。
- 不增加内嵌登录、CLI 安装升级、任意启动参数、多账号实例、提供商编辑、图片输入、分叉与速度模式。保留现有 pi 供应商、推理与价格能力。

## 实现方案

### 模型选择与会话

- pi 保留现有 offer/relay 模型列表、供应商来源及收藏；Codex 使用独立模型目录。选择 Harness 不要求先选模型，使用对应引擎的默认配置；未发送草稿的 ID、文字和附件保持不变。
- Codex 从 `model/list` 分页读取目录，以 `model` 字段为真实模型 ID，显示 `displayName`；从 `supportedReasoningEfforts`、`defaultReasoningEffort` 获取可选档位与默认值。
- 新建/恢复时读取 `thread/start` / `thread/resume` 返回的实际模型与推理信息；未主动选择时沿用 Codex 生效配置，不通过应用全局默认覆盖旧会话。
- 用户选择的 Codex 模型和推理作为下一轮偏好持久化，在 `turn/start` 携带 `model` / `effort`。`turn/steer` 继续绑定当前轮次，不携带模型切换参数。
- 目录外当前模型保留可用，能力未知时不生成推理选项；目录失败保留当前模型并可重试。Codex 模型目录不视为自定义 relay 的 `/models`，也不混入 pi 模型。
- 收藏身份包含 harness；无引擎的旧收藏按 pi 解释。旧工作区记录缺失引擎仍视为 pi，新默认只影响新建对话。

### Codex 对话权限

- 新 Codex 对话和首次切入 Codex 的草稿默认 `ask`；旧记录缺失模式时保持继承，不补默认值。对话索引只保存 `codexPermissionMode` 和首次完整访问确认标记，实际权限每次由引擎回传。
- 请求批准选择 `:workspace` / `on-request` / `user`，完整访问选择 `:danger-full-access` / `never` / `user`。通过会话参数覆盖，不改写 `CODEX_HOME`、全局配置或凭据。
- 仅对运行会话的 RPC 初始化开启 `experimentalApi`，以调用 `thread/settings/update`。设置和目录探测继续使用原能力。启动/恢复传入已选预设；切换等待更新 ACK 和对应线程的 `thread/settings/updated`，不能只凭 ACK 显示成功。
- 空闲时可切换，后续轮次使用新模式；运行、审批、其他设置更新时禁止切换。首次在该对话启用完全访问需要确认，默认焦点落在取消；确认成功后保存标记。
- 校验审批方式、审批人、文件范围、额外可写目录和联网能力。自动审查不标为用户审批；实际值不符或超时则不确认选择并阻止发送，提供重新连接。
- 检查 `configRequirements/read`、`permissionProfile/list` 和 Windows 的 `windowsSandbox/readiness`。组织策略不允许的模式禁用；Windows 沙箱未就绪时明确提示，显式请求批准模式禁止发送且不自动提升权限。现有继承模式保留旧行为并展示实际状态。
- 没有新增 Rust 命令或 Tauri 能力；已检查 `src-tauri/src/codex.rs` 和 `src-tauri/capabilities/default.json`。Windows 沙箱初始化由用户在 Codex CLI 完成，本次不自动安装/初始化系统组件。

### Harness 设置与程序检测

- 设置新增「对话引擎（Harness）」页，提供默认引擎、两个 CLI 程序路径、程序检测/版本/实际路径、Codex 认证状态。对话设置说明提示词与标题模型仅用于 pi。
- 配置存于 `skiff.harness.v1`，兼容读取 `skiff.codex.path`；默认 pi。保存后派发 `skiff:harness-config-changed`，路径在下次连接生效。
- `harness_status({ engine, path })` 返回 `{ path, version }`，仅检测程序。检测不保存，路径保存前校验程序；Codex 认证单独用临时 app-server 的 `account/read` 检测并在 finally 停止，认证失败不阻止有效路径保存。
- 路径解析与实际启动一致，保留 `SKIFF_PI_PATH` / `PI_CLI_PATH` / `SKIFF_CODEX_PATH` 与原 CLI 配置目录约定。显式无效路径报错，不回退另一个已安装程序。
- 程序探测排空 stdout/stderr，限制保留输出；诊断不返回原始 stderr、配置或凭据。Codex 无账号但无需 OpenAI 认证时展示由提供商配置管理，不误判为未登录。

## 验收

- 配置单测：默认值、旧路径迁移、恢复自动检测覆盖旧值、损坏偏好回退、保存失败不广播成功。
- Native 测试：坏路径不回退、空格路径保持单一参数、pi 程序身份检查、大输出不会阻塞管道或暴露 stderr。
- 模型/会话单测：分页与重复游标、隐藏/重复模型、目录外当前模型、不同 harness 同名模型、推理能力收敛、选择恢复、steer 不带模型参数。
- Mock 浏览器：明暗主题、窄窗口、键盘与搜索/收藏、空白对话切引擎、发送后隐藏并锁定、同 Harness 内模型切换、运行中限制、目录失败重试、设置检测不保存及认证/路径保存分离。
- 真实 CLI 隔离集成与 CDP：临时 `CODEX_HOME` 和本地 mock 服务验证模型/effort 确实到达请求；Codex 旧审批/补充信息/插话/停止流程回归；pi 发送链路回归。测试不使用真实账号、会话目录或用户工作区索引。

## 验证记录

详见 [verification.md](verification.md)。单元、构建、明暗主题预览、真实 Codex CLI 集成，以及 pi / Codex 两套 CDP 全链路均通过。模型服务为隔离的本地 mock；未调用生产模型服务或真实账号。
