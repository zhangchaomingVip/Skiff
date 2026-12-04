import { translationColumn } from "./pairs.ts";
const entries = {
	imageName: ["图片 {{number}}", "Image {{number}}"],
	statusTesting: ["测试中", "Testing"], statusBeta: ["内测", "Beta"], statusPreview: ["预览", "Preview"], statusRetired: ["已下线", "Retired"], statusMaintenance: ["维护中", "Maintenance"],
	routeOnce: ["同意", "Allow once"], routeSession: ["本次对话都同意", "Allow for this chat"], routeKeepFailed: ["保持失败", "Keep current failure"], unknownAccount: ["未知账户", "Unknown account"],
	routeAllowedAccount: ["已切换到 {{route}}（同一扣费账户：{{account}}）", "Switched to {{route}} (same billing account: {{account}})"],
	routeAllowedSession: ["已切换到 {{route}}（本次对话已授权目标账户）", "Switched to {{route}} (account authorized for this chat)"],
	routeAllowedOnce: ["已切换到 {{route}}（已获得本次切换授权）", "Switched to {{route}} (this switch was authorized)"],
	routePrompt: ["线路切换可能改为由 {{account}} 扣费：{{source}} → {{target}}", "Switching routes may charge {{account}}: {{source}} → {{target}}"],
	routeStale: ["线路授权已失效，请重新确认当前目标线路。", "This route approval has expired. Confirm the current target route again."],
	routeDenied: ["保持当前线路失败，未切换到 {{route}}。", "Kept the current route failure; did not switch to {{route}}."],
	newChat: ["新对话", "New chat"], imageChat: ["图片对话", "Image chat"], earlyWorks: ["早期作品", "Earlier works"],
	today: ["今天", "Today"], yesterday: ["昨天", "Yesterday"],
	created: ["创建于 {{date}}", "Created {{date}}"], updated: ["更新于 {{date}}", "Updated {{date}}"],
	account: ["账户{{account}}", "Account {{account}}"], unlabelled: ["未标注", "Unlabelled"], providerPending: ["供应商待更新", "Provider not recorded"],
	notProvided: ["未提供", "Not provided"], durationMissing: ["用时未记录", "Duration not recorded"],
	measuringDuration: ["用时统计中", "Measuring duration"],
	duration: ["用时 {{time}}", "Took {{time}}"], estimatedDuration: ["用时约 {{time}}", "About {{time}}"],
	thinking: ["正在思考…", "Thinking…"], viewReasoning: ["查看思考过程", "View reasoning"],
	day_other: ["{{count}}天", "{{count}} days"], hour_other: ["{{count}}小时", "{{count}} hours"],
	minute_other: ["{{count}}分钟", "{{count}} minutes"], second_other: ["{{count}}秒", "{{count}} seconds"],
	needsConfirmation: ["需要确认", "Needs confirmation"], failed: ["失败", "Failed"], running: ["运行中", "Running"], idle: ["空闲", "Idle"],
} as const;
export const conversationZh = translationColumn(entries, 0);
export const conversationEn = { ...translationColumn(entries, 1), day_one: "{{count}} day", hour_one: "{{count}} hour", minute_one: "{{count}} minute", second_one: "{{count}} second" };
