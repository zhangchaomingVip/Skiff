import { translationColumn } from "./pairs.ts";
const entries = {
	shareChat: ["Skiff 对话", "Skiff chat"], shareImage: ["图片", "Image"], shareThinking: ["思考过程", "Reasoning"], shareTool: ["工具调用：{{name}}", "Tool call: {{name}}"], shareResult: ["工具结果：{{name}}{{failed}}", "Tool result: {{name}}{{failed}}"], shareFailed: ["（失败）", " (failed)"], shareYou: ["你", "You"], pricingFailed: ["未能从该页面识别出模型与价格，请换个地址试试，或手动填写", "Could not identify models and prices on this page. Try another URL or enter them manually"],
	favorites: ["收藏", "Favorites"],
	directory: ["目录", "directory"], file: ["文件", "file"],
	"codexTimeout": [
		"Codex 请求超时：{{method}}。结果不明，请重连核对，勿重复发送。",
		"Codex request timed out: {{method}}. The outcome is unknown. Reconnect to check; do not send it again."
	],
	"claudePermission": [
		"允许 Claude 使用 {{tool}}？",
		"Allow Claude to use {{tool}}?"
	],
	"steeringFailed": [
		"插话未发送：{{detail}}。输入已保留。",
		"Steering message was not sent: {{detail}}. Your input was retained."
	],
	"assetTooLarge": [
		"文件过大，请选择 {{limit}} MB 以内的{{kind}}。",
		"File too large. Choose a {{kind}} under {{limit}} MB."
	],
	"image": [
		"图片",
		"image"
	],
	"video": [
		"视频",
		"video"
	],
	"imageStatusFailed": [
		"无法更新生成状态：{{detail}}",
		"Could not update generation status: {{detail}}"
	],
	"videoStatusFailed": [
		"无法读取视频状态：{{detail}}",
		"Could not read video status: {{detail}}"
	],
	"imageLimit_other": [
		"每条消息最多添加 {{count}} 张图片。",
		"Add up to {{count}} images per message."
	],
	"imageReadFailed": [
		"无法读取图片：{{name}}",
		"Could not read image: {{name}}"
	],
	"fileLimit_other": [
		"每条消息最多添加 {{count}} 个文本或 Word 文件。",
		"Add up to {{count}} text or Word files per message."
	],
	"legacyWord": [
		"暂不支持旧版 .doc 文件「{{name}}」，请在 Word 中另存为 .docx 后上传。",
		"Legacy .doc file “{{name}}” is not supported. Save it as .docx in Word before uploading."
	],
	"binaryFile": [
		"不支持二进制文件：{{name}}",
		"Binary files are not supported: {{name}}"
	],
	"wordSize": [
		"Word 文件不能为空，且每个不能超过 10 MiB：{{name}}",
		"Word files must be nonempty and no larger than 10 MiB: {{name}}"
	],
	"wordRead": [
		"无法读取 Word 文件「{{name}}」，请确认文件未损坏、未加密，且为 .docx 格式。",
		"Could not read “{{name}}”. Check that it is a valid, unencrypted .docx file."
	],
	"wordEmpty": [
		"Word 文件「{{name}}」没有可读取的正文；仅含图片的文档请改为上传图片。",
		"Word file “{{name}}” has no readable text. Upload images directly for image-only documents."
	],
	"wordTextSize": [
		"Word 文件「{{name}}」提取后的正文不能超过 512 KiB，请拆分文档后上传。",
		"Extracted text from “{{name}}” exceeds 512 KiB. Split the document before uploading."
	],
	"projectLimit_other": [
		"最多保留 {{count}} 个项目，请选择要移出列表的项目。",
		"Keep up to {{count}} projects. Choose projects to remove from the list."
	],
	"projectRead": [
		"无法读取项目目录：{{detail}}",
		"Could not read project directory: {{detail}}"
	],
	"sendUnknown": [
		"发送未被确认（后台引擎可能不支持当前投递方式）：{{detail}}",
		"Sending was not confirmed (the engine may not support this delivery method): {{detail}}"
	],
	"queueFailed": [
		"无法更新排队消息：{{detail}}",
		"Could not update queued messages: {{detail}}"
	],
	"browserStopUnknown": [
		"浏览器停止尚未确认：{{detail}}",
		"Browser stop has not been confirmed: {{detail}}"
	],
	"thinkingFallback": [
		"该模型不支持 {{level}}，已改用 {{applied}}。",
		"This model does not support {{level}}. Switched to {{applied}}."
	],
	"reasoningOff": [
		"关闭推理",
		"reasoning off"
	],
	"draftLimit": [
		"{{reason}}，未完整保存：{{names}}。当前内存中的附件仍可使用，刷新或关闭后需重新添加。",
		"{{reason}}. Not fully saved: {{names}}. Attachments in memory remain usable but must be added again after refresh or close."
	],
	"storageQuota": [
		"本地存储配额不足",
		"Local storage quota exceeded"
	],
	"attachmentQuota": [
		"附件超出草稿保存上限",
		"Attachments exceed the draft storage limit"
	],
	"attachments": [
		"附件",
		"Attachments"
	],
	"gitUpdated": [
		"已从 {{upstream}} 快进更新到 {{head}}",
		"Fast-forwarded from {{upstream}} to {{head}}"
	],
	"gitNotice": [
		"{{name}} · {{branch}}：{{message}}",
		"{{name}} · {{branch}}: {{message}}"
	],
	"projectError": [
		"{{name}}：{{detail}}",
		"{{name}}: {{detail}}"
	],
	"gitUpdating": [
		"{{name}} 正在更新，请稍候",
		"Updating {{name}}. Please wait"
	],
	"gitUpdateHint": [
		"更新 {{project}} 的当前分支 {{branch}}（仅快进，不切换分支）",
		"Update the current branch {{branch}} of {{project}} (fast-forward only; keep the current branch)"
	],
	"peak": [
		"速率峰值 {{speed}} tok/s",
		"Peak {{speed}} tok/s"
	],
	"contextFull": [
		"{{subject}}已达到上限，建议新开对话。",
		"{{subject}} has reached its limit. Consider starting a new chat."
	],
	"contextExceeded": [
		"{{subject}}已超出上限（{{percent}}%），建议新开对话。",
		"{{subject}} exceeds its limit ({{percent}}%). Consider starting a new chat."
	],
	"contextUsed": [
		"{{subject}}已使用 {{percent}}%，建议新开对话。",
		"{{subject}} is {{percent}}% used. Consider starting a new chat."
	],
	"estimatedContext": [
		"估算上下文",
		"Estimated context"
	],
	"context": [
		"上下文",
		"Context"
	],
	"thinking": [
		"正在思考",
		"Thinking"
	],
	"subagent": [
		"正在调用子代理{{name}}",
		"Calling subagent{{name}}"
	],
	"readWeb": [
		"正在读取网页{{host}}",
		"Reading web page{{host}}"
	],
	"runCommand": [
		"正在运行{{command}}",
		"Running {{command}}"
	],
	"command": [
		"命令",
		"command"
	],
	"readFile": [
		"正在读取{{name}}",
		"Reading file{{name}}"
	],
	"writeFile": [
		"正在编辑{{name}}",
		"Editing file{{name}}"
	],
	"deleteFile": [
		"正在删除{{name}}",
		"Deleting file{{name}}"
	],
	"listFiles": [
		"正在浏览{{name}}",
		"Browsing directory{{name}}"
	],
	"webSearch": [
		"正在联网搜索",
		"Searching the web"
	],
	"findFiles": [
		"正在查找文件",
		"Finding files"
	],
	"searchContent": [
		"正在搜索内容",
		"Searching content"
	],
	"callTool": [
		"正在调用工具",
		"Calling tool"
	],
	"callsFailed": [
		"有调用失败，查看详情",
		"Some calls failed; view details"
	],
	"waitingResults": [
		"等待结果",
		"Waiting for results"
	],
	"noToolResults": [
		"未收到工具结果",
		"No tool results received"
	],
	"modelFailed": [
		"模型响应失败",
		"Model response failed"
	],
	"parallelTools_other": [
		"正在并行运行 {{count}} 个工具（{{done}}/{{count}}）",
		"Running {{count}} tools in parallel ({{done}}/{{count}})"
	],
	"processElapsed": [
		" · 已运行 {{duration}}",
		" · Running for {{duration}}"
	],
	"configurePrice": [
		"待配置",
		"Not configured"
	],
	"configureCurrency": [
		"币种待配置",
		"Currency not configured"
	],
	"offerPrice": [
		"{{currency}} · 输入 {{input}} · 输出 {{output}} / 每百万 token",
		"{{currency}} · Input {{input}} · Output {{output}} / million tokens"
	],
	"offerAccount": [
		"扣费账户：{{account}}",
		"Billing account: {{account}}"
	],
	"unknownAccount": [
		"未标注",
		"Unspecified"
	],
	"compactPrice": [
		"输入 {{input}} · 输出 {{output}}",
		"Input {{input}} · Output {{output}}"
	]
} as const;
export const flowZh = translationColumn(entries, 0);
export const flowEn = { ...translationColumn(entries, 1), ...{
	"imageLimit_one": "Add up to {{count}} image per message.",
	"fileLimit_one": "Add up to {{count}} text or Word file per message.",
	"projectLimit_one": "Keep up to {{count}} project. Choose projects to remove from the list.",
	"parallelTools_one": "Running {{count}} tool ({{done}}/{{count}})"
} };
