import { translationColumn } from "./pairs.ts";
const entries = {
	off: ["关闭", "Off"],
	missingAttachment: ["{{name}} · 需要重新添加", "{{name}} · Attach again"], reattach: ["重新添加 {{name}}", "Attach {{name}} again"],
	removeMissing: ["移除缺失附件 {{name}}", "Remove missing attachment {{name}}"], useCommand: ["使用命令 {{name}}", "Use command {{name}}"],
	removeFile: ["移除文件 {{name}}", "Remove file {{name}}"], removeImage: ["移除图片 {{name}}", "Remove image {{name}}"],
	options: ["{{question}} 选项", "Options for {{question}}"],
	selectModel: ["选择 {{source}} {{model}}", "Select {{source}} {{model}}"], customModel: ["使用自定义 Claude 模型 {{id}}", "Use custom Claude model {{id}}"], modelId: ["Claude 模型 ID：{{id}}", "Claude model ID: {{id}}"],
	preview: ["预览 {{name}}", "Preview {{name}}"], closeFile: ["关闭 {{name}}", "Close {{name}}"], backToFile: ["返回 {{name}}", "Back to {{name}}"],
	lines_other: ["{{count}} 行", "{{count}} lines"],
	projectLimit: ["最多保留 {{limit}} 个项目，请先移出一个", "Up to {{limit}} projects are allowed. Hide one first."], restoreProject: ["恢复 {{name}}", "Restore {{name}}"], chats_other: [" · {{count}} 个对话", " · {{count}} chats"],
	hideProjects_other: ["最多保留 {{limit}} 个项目，请选择 {{count}} 个移出列表", "Up to {{limit}} projects are allowed. Select {{count}} projects to hide."],
	purgeProject_other: ["永久删除 {{name}} 及其 {{count}} 个对话{{files}}，无法恢复。", "Permanently delete {{name}} and its {{count}} chats{{files}}? This cannot be undone."],
	purgeFiles_other: ["，并删除会话目录中的 {{count}} 个对话文件", ", including {{count}} conversation files in the session directory"],
	hideProject_other: ["隐藏 {{name}}：从侧栏收起，保留 {{count}} 个对话及其文件；用同一路径重新添加项目即可整组恢复。", "Hide {{name}} from the sidebar and retain its {{count}} chats and their files. Add the same path again to restore the group."],
	folderError: ["无法打开文件夹选择器：{{detail}}", "Could not open folder picker: {{detail}}"],
	branchChanged: ["对话分支或消息已变化，已转为普通草稿；发送将追加到当前分支。", "The chat branch or message changed. This is now a normal draft and will append to the current branch."],
	branchUnknown: ["无法确认消息所在分支，请重新载入后再试。", "Could not identify the message branch. Reload and try again."],
	pendingDialogs_other: ["扩展等待确认 · {{count}} 项", "Extensions awaiting confirmation · {{count}} items"],
} as const;
export const interactionMessagesZh = translationColumn(entries, 0);
export const interactionMessagesEn = { ...translationColumn(entries, 1), lines_one: "{{count}} line", chats_one: " · {{count}} chat", hideProjects_one: "Up to {{limit}} projects are allowed. Select {{count}} project to hide.", purgeProject_one: "Permanently delete {{name}} and its {{count}} chat{{files}}? This cannot be undone.", purgeFiles_one: ", including {{count}} conversation file in the session directory", hideProject_one: "Hide {{name}} from the sidebar and retain its {{count}} chat and its files. Add the same path again to restore the group.", pendingDialogs_one: "Extensions awaiting confirmation · {{count}} item" };
