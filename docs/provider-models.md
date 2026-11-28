# 供应商管理模型（配置 v7）

供应商在 `relays[].models[]` 直接保存真实模型 ID、启用状态、图片输入、工具、流式、推理支持与等级、上下文、输出上限及价格。家族层已移除：配置里不再有 `families`，模型选择器也不再提供家族筛选，分组只按供应商（中转）呈现。供应商总开关与模型开关独立；模型选择器显示所有已启用供应商下的已启用模型，包括非标准 ID 与自定义模型。

`save_relay` 保存供应商及模型，不接收路线编辑列表。`list_providers` 返回 v7 配置，`list_model_runtime` 返回启用的具体供应商模型；pi 注册稳定的 `skiff-relay-<供应商 ID>`，模型 ID 保持供应商接口原值。同名模型在选择器中显示供应商名称。路线、家族与批量预览中的路线计数均已移除，`preview_relay_batch` 返回 `modelCount`。

聊天显式保存供应商与模型，新聊天仅继承当前有效选择。没有有效选择、配置读取失败、供应商停用或删除、模型停用或删除时保留原选择并阻止发送；请求错误不会改变选择。模型详情中的推理等级是支持范围，每次聊天的推理强度仍在聊天界面设置。

供应商模型列表保留 ID、能力徽标、上下文、显示名、测试和启用操作。行内「配置」打开独立弹窗，集中编辑最大输出、四项能力、推理等级和独立价格；上下文仅在列表编辑，弹窗只读展示。弹窗中的修改直接进入供应商草稿，「完成」或 Escape 关闭弹窗后保留草稿，主编辑页「保存」才写入配置，「取消」丢弃全部草稿修改。

运行时适配器按当前模型读取工具与流式开关。关闭工具会移除协议对应的工具声明。关闭流式时，Chat Completions / Kimi、Responses、Anthropic 发送非流式请求，再将完整回复转换为 pi 所需事件；Google GenAI / Vertex 改用 `generateContent` 端点。协议转换、历史消息和计费仍由 pi SDK 处理。

## DeepSeek 兼容方言

DeepSeek 的 OpenAI 兼容接口要求回放的 assistant 消息带 `reasoning_content`，思考参数也使用自己的形状（`thinking.type` + `reasoning_effort`）。pi 只在 provider 名或 base URL 命中 `deepseek` 时自动识别，而 Skiff 的 provider 永远是 `skiff-relay-*`，中转商也使用自己的域名，因此投影时按模型身份显式声明：`base_url` 或 `model_id` 含 `deepseek` 时写入 `requiresReasoningContentOnAssistantMessages` 与 `thinkingFormat: "deepseek"`。这条判定取代了原先借用家族字段的做法，并有 Rust 单测覆盖官方直连、中转同款模型与其它模型三种情况。

## 供应商发现与参考价格

模型列表仅来自供应商接口或手动添加，保留原始 API ID；任何模型都可直接保存到供应商并选择使用。能力与上下文优先使用供应商返回的元数据，缺失时使用可编辑默认值：图片输入默认开启，推理等级默认全选。输出上限作为能力边界，首次导入仍保留适度的默认输出预算，避免预留整个上下文窗口。

启动页和供应商页不后台抓取公共模型目录或官方模型页面。公共数据仅在用户点击「同步参考价格」时查询，用于输入、输出及缓存单价；美元价格按用户汇率转换，国内原币种牌价不重复换汇。参考价格并不代表中转商实际收费，可以手动修改。未匹配、歧义或查询失败时保留原价；同步不添加模型，不改变 ID、上下文、能力或启用状态。

## 旧配置迁移

读取 v3–v6 配置时在内存中转换为 v7：v3–v5 的家族路线模型移动到对应供应商并展开图片及推理等级继承；停用路线和剔除模型迁移为停用模型；供应商停用不会覆盖模型开关。v6 文件已经按供应商保存模型，只丢弃 `familyId` 与 `families`。重复且一致的模型合并兼容别名；任何配置差异都会报告冲突，保留原文件，不生成部分迁移结果。

迁移写入前原样备份 `skiff-families.pre-v7.bak.json`；已有备份与本次源文件不同则新增带唯一编号的备份。配置和 pi 投影沿用原子写入与失败回滚。无法解码、不支持的配置版本或迁移冲突都会保留原文件。写入后的文件不再包含 `families` 或 `familyId`。

旧 `routeId` 和旧格式供应商键（`skiff-relay-<供应商>-<旧家族>`）仅用于精确兼容匹配及历史展示，不参与调用排序。找不到匹配时不会跨供应商寻找替代。手动修改后的当前选择优先于最后一条历史回复；历史回复的供应商与价格快照保持原值，新回复保存当时的供应商、模型及价格。

## 回归验证

- `cargo test --manifest-path src-tauri/Cargo.toml --lib`：v5/v6 → v7 迁移与备份、重复合并与冲突、失败回滚、开关独立、供应商模型投影、DeepSeek 兼容判定。
- `npm test`：精确选择与兼容映射、历史费用快照、供应商元数据与默认能力、参考价格匹配、选择器分组与筛选及现有聊天行为。
- `node tests/pi.providers.integration.mjs <pi-cli.js>`：隔离配置和本地服务，验证真实 pi 的同供应商多模型、图片及历史、独立价格和输出、工具、流式、401 与超时后选择不变。
- `node tests/pi.protocol-models.integration.mjs <pi-cli.js>`：Responses、Anthropic、Google GenAI、Vertex 中逐模型工具及流式开关实际作用于请求，回复与 token 统计正常，内部标识不出现在上游请求。
- `npm run test:cdp -- --model-picker`：真实 WebView2 → IPC → Rust → pi 的模型专项，包含供应商原始 ID 与元数据、迁移备份、同名模型跨供应商精确选择、停用/恢复、删除和配置损坏时阻止发送、历史价格快照不变。
- `node tests/provider-discovery-pricing.browser.mjs`：无后台公共目录请求、精确导入供应商模型、能力与上下文来源、主动价格同步及失败保留；浅深主题预览。
- `node tests/provider-model-config.browser.mjs`：紧凑模型行、高级配置全字段保存回读、草稿与取消、增删和异步发现模型时的对应关系、数值校验、Escape 与焦点恢复；浅深主题及窄窗口预览。
- `npm run build`、`npm run check:ui`、`npm run test:styles`，以及 1421 端口浅深主题预览。
