import { translationColumn } from "./pairs.ts";
const entries = {
	selectChat: ["选择对话 {{name}}", "Select chat {{name}}"], deselectChat: ["取消选择对话 {{name}}", "Deselect chat {{name}}"],
	pinChat: ["固定对话 {{name}}", "Pin chat {{name}}"], unpinChat: ["取消固定对话 {{name}}", "Unpin chat {{name}}"], archiveChat: ["归档对话 {{name}}", "Archive chat {{name}}"],
	purgeChat: ["永久删除 {{name}}？{{detail}}", "Permanently delete {{name}}? {{detail}}"], nativeHistory: ["仅移除 Skiff 索引，{{engine}} 历史仍会保留。", "Only the Skiff index will be removed. {{engine}} history will be retained."],
	removeChat: ["从侧栏删除 {{name}} 及其专用浏览器登录数据，会话文件会保留。", "Remove {{name}} and its dedicated browser login data from the sidebar. Session files will be retained."],
	deleteChats_other: ["删除 {{count}} 个对话", "Delete {{count}} chats"],
	searching: ["正在搜索 {{scanned}}/{{total}}", "Searching {{scanned}}/{{total}}"],
	searched_other: ["已搜索 {{scanned}}/{{total}} · {{count}} 条命中", "Searched {{scanned}}/{{total}} · {{count}} matches"],
	searchFailures_other: [" · {{count}} 个历史无法读取，结果不完整", " · {{count}} histories could not be read; results are incomplete"],
	moreMatches_other: ["显示更多正文命中（共 {{count}} 条）", "Show more content matches ({{count}} total)"],
	pinned: ["已固定 · {{count}}", "Pinned · {{count}}"], chats_other: ["共 {{count}} 条对话", "{{count}} chats"],
	more: ["展开更多 ({{count}})", "Show more ({{count}})"],
	selectProjectChats: ["全选 {{name}} 的对话", "Select all chats in {{name}}"], deselectProjectChats: ["取消全选 {{name}} 的对话", "Deselect all chats in {{name}}"],
	selected: ["已选 {{count}} / {{total}}", "Selected {{count}} / {{total}}"], project: ["项目 {{name}}", "Project {{name}}"],
	deleteArchive: ["删除归档 {{name}}", "Delete archive {{name}}"], deleteArchiveDescription: ["删除「{{name}}」的应用索引和专用浏览器登录数据？原会话文件会保留。", "Delete the app index and dedicated browser login data for “{{name}}”? The original session file will be retained."],
	archivePreview: ["归档预览：{{name}}", "Archive preview: {{name}}"], archiveError: ["无法读取已归档对话：{{detail}}", "Could not read archived chat: {{detail}}"],
	moreCanvas: ["更多操作：{{name}}", "More actions: {{name}}"], canvasActions: ["对话操作：{{name}}", "Chat actions: {{name}}"],
	deleteCanvas_other: ["“{{name}}”会从列表里移除，里面的 {{count}} 件作品会移到「{{destination}}」，原文件不受影响。", "“{{name}}” will be removed from the list. Its {{count}} works will move to “{{destination}}”. Original files will be retained."],
	chooseHarness: ["选择 {{name}} Harness", "Choose {{name}} harness"], enlargeImage: ["放大图片：{{name}}", "Enlarge image: {{name}}"], enlargedImage: ["放大的{{name}}", "Enlarged {{name}}"],
	queuedMessage: ["排队消息 {{index}}", "Queued message {{index}}"], browseProject: ["浏览项目：{{name}}", "Browse project: {{name}}"],
	collapseProcess: ["收起本轮执行过程", "Collapse turn process"], expandProcess: ["展开本轮执行过程", "Expand turn process"],
	reasoningChars_other: ["思考过程 · {{count}} 字", "Reasoning · {{count}} characters"], retryProgress: ["{{reason}}，{{action}} {{attempt}}/{{total}}", "{{reason}}, {{action}} {{attempt}}/{{total}}"],
} as const;
export const shellMessagesZh = translationColumn(entries, 0);
export const shellMessagesEn = {
	...translationColumn(entries, 1), deleteChats_one: "Delete {{count}} chat", searched_one: "Searched {{scanned}}/{{total}} · {{count}} match",
	searchFailures_one: " · {{count}} history could not be read; results are incomplete", moreMatches_one: "Show more content matches ({{count}} total)", chats_one: "{{count}} chat",
	deleteCanvas_one: "“{{name}}” will be removed from the list. Its {{count}} work will move to “{{destination}}”. Original files will be retained.", reasoningChars_one: "Reasoning · {{count}} character",
};
