# 036 · Harness 与模型选择器

状态：已实现并通过隔离验证（Windows / Codex CLI 0.163.0）。创建日期：2026-11-29。基于 035 的 pi / Codex CLI 双引擎接入，参考 t3code 的选择层级统一用户入口。

## 目标与边界

- 输入区以一个入口展示「引擎 · 模型 · 推理强度」，弹层包含引擎/收藏、可搜索模型目录、当前模型推理选项。首版仅支持 pi 与 Codex。
- 引擎是执行对话的 CLI。pi 的供应商/relay 与 Codex 自己的提供商配置保持各自作用域，同名模型按引擎与提供商区分身份。
- 空白对话可直接换引擎；已有消息后选择其他引擎只引导在同项目新建对话，不转交历史、不转换 transcript。运行中不修改当前轮次的模型或推理配置。
- 不增加内嵌登录、CLI 安装升级、任意启动参数、多账号实例、提供商编辑、图片输入、分叉、权限与速度模式。保留现有 pi 供应商、推理与价格能力。

## 实现方案

### 模型选择与会话

- pi 保留现有 offer/relay 模型列表、供应商来源及收藏；Codex 使用独立模型目录。浏览另一引擎不改变当前对话，点击模型才提交选择。
- Codex 从 `model/list` 分页读取目录，以 `model` 字段为真实模型 ID，显示 `displayName`；从 `supportedReasoningEfforts`、`defaultReasoningEffort` 获取可选档位与默认值。
- 新建/恢复时读取 `thread/start` / `thread/resume` 返回的实际模型与推理信息；未主动选择时沿用 Codex 生效配置，不通过应用全局默认覆盖旧会话。
- 用户选择的 Codex 模型和推理作为下一轮偏好持久化，在 `turn/start` 携带 `model` / `effort`。`turn/steer` 继续绑定当前轮次，不携带模型切换参数。
- 目录外当前模型保留可用，能力未知时不生成推理选项；目录失败保留当前模型并可重试。Codex 模型目录不视为自定义 relay 的 `/models`，也不混入 pi 模型。
- 收藏身份包含 harness；无引擎的旧收藏按 pi 解释。旧工作区记录缺失引擎仍视为 pi，新默认只影响新建对话。

### Harness 设置与启动

- 设置新增「对话引擎（Harness）」页，提供默认引擎、两个 CLI 程序路径、程序检测/版本/实际路径、Codex 认证状态。对话设置说明提示词与标题模型仅用于 pi。
- 配置存于 `skiff.harness.v1`，兼容读取 `skiff.codex.path`；默认 pi。保存后派发 `skiff:harness-config-changed`，路径在下次连接生效。
- `harness_status({ engine, path })` 返回 `{ path, version }`，仅检测程序。检测不保存，路径保存前校验程序；Codex 认证单独用临时 app-server 的 `account/read` 检测并在 finally 停止，认证失败不阻止有效路径保存。
- 路径解析与实际启动一致，保留 `SKIFF_PI_PATH` / `PI_CLI_PATH` / `SKIFF_CODEX_PATH` 与原 CLI 配置目录约定。显式无效路径报错，不回退另一个已安装程序。
- 程序探测排空 stdout/stderr，限制保留输出；诊断不返回原始 stderr、配置或凭据。Codex 无账号但无需 OpenAI 认证时展示由提供商配置管理，不误判为未登录。

## 验收

- 配置单测：默认值、旧路径迁移、恢复自动检测覆盖旧值、损坏偏好回退、保存失败不广播成功。
- Native 测试：坏路径不回退、空格路径保持单一参数、pi 程序身份检查、大输出不会阻塞管道或暴露 stderr。
- 模型/会话单测：分页与重复游标、隐藏/重复模型、目录外当前模型、不同 harness 同名模型、推理能力收敛、选择恢复、steer 不带模型参数。
- Mock 浏览器：明暗主题、窄窗口、键盘与搜索/收藏、空白对话切引擎、有历史新建提示、运行中限制、目录失败重试、设置检测不保存及认证/路径保存分离。
- 真实 CLI 隔离集成与 CDP：临时 `CODEX_HOME` 和本地 mock 服务验证模型/effort 确实到达请求；Codex 旧审批/补充信息/插话/停止流程回归；pi 发送链路回归。测试不使用真实账号、会话目录或用户工作区索引。

## 验证记录

详见 [verification.md](verification.md)。单元、构建、明暗主题预览、真实 Codex CLI 集成，以及 pi / Codex 两套 CDP 全链路均通过。模型服务为隔离的本地 mock；未调用生产模型服务或真实账号。
