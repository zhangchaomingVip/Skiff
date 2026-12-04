import { nativeZh, nativeEn } from "./nativeMessages.ts";
import { flowZh, flowEn } from "./flow.ts";
import { runtimeContentZh, runtimeContentEn } from "./runtimeContent.ts";
import { detailsZh, detailsEn } from "./details.ts";
import { permissionsContentZh, permissionsContentEn } from "./permissionsContent.ts";
import { telemetryContentZh, telemetryContentEn } from "./telemetryContent.ts";
import { workspaceContentZh, workspaceContentEn } from "./workspaceContent.ts";
import type { TranslationShape } from "./schema";
import { readersZh, readersEn } from "./readers.ts";
import { toolsZh, toolsEn } from "./tools.ts";
import { conversationZh, conversationEn } from "./conversation.ts";
import { shellContentZh, shellContentEn } from "./shellContent.ts";
import { shellMessagesZh, shellMessagesEn } from "./shellMessages.ts";
import { interactionContentZh, interactionContentEn } from "./interactionContent.ts";
import { interactionMessagesZh, interactionMessagesEn } from "./interactionMessages.ts";
import { appShellZh, appShellEn } from "./appShell.ts";
import { connectionsZh, connectionsEn } from "./connections.ts";
import { mediaSettingsZh, mediaSettingsEn } from "./mediaSettings.ts";
import { mediaWorkspaceZh, mediaWorkspaceEn } from "./mediaWorkspace.ts";
import { preferencesZh, preferencesEn, interactionsZh, interactionsEn } from "./preferences.ts";

export const zhCN = {
	native: nativeZh,
	flow: flowZh,
	runtimeContent: runtimeContentZh,
	details: detailsZh,
	permissionsContent: permissionsContentZh,
	telemetryContent: telemetryContentZh,
	workspaceContent: workspaceContentZh,
	readers: readersZh,
	tools: toolsZh,
	conversation: conversationZh,
	shellContent: shellContentZh,
	shellMessages: shellMessagesZh,
	interactionContent: interactionContentZh,
	interactionMessages: interactionMessagesZh,
	appShell: appShellZh,
	media: { settings: mediaSettingsZh, ...mediaWorkspaceZh },
	connections: connectionsZh,
	preferences: preferencesZh,
	common: {
		...interactionsZh,
		settings: "设置",
		close: "关闭",
		note: "{{label}}：{{message}}",
	},
	settings: {
		categories: {
			appearance: "外观", chat: "对话", harness: "应用", providers: "供应商", websearch: "联网与浏览器",
			images: "图片生成", videos: "视频生成", statistics: "对话统计", archives: "已归档对话", about: "关于",
		},
		navigation: "设置分类",
		back: "返回工作区",
		groups: { general: "通用", capabilities: "模型与能力", data: "数据" },
		media: "图片与视频",
		locked: "请先返回列表或等待保存完成",
		imageService: "图片：{{name}}",
		videoService: "视频：{{name}}",
		piOnly: "提示词和标题模型仅用于 pi 对话。Codex 使用自己的配置目录与指令。",
		reload: "重新读取配置",
		discardTitle: "放弃更改并切换？",
		discardDescription: "当前设置有未保存的更改，切换分类将放弃这些更改。",
		keepEditing: "继续编辑",
		discard: "放弃更改并切换",
		appearance: {
			language: "语言 / Language", systemLanguage: "跟随系统 / System",
			theme: "主题模式", appTheme: "应用主题", system: "跟随系统", light: "浅色", dark: "深色",
			color: "主题色", lightColors: "浅色配色", darkBackground: "深色背景", darkOnly: "仅在深色模式下生效。", stars: "显示星星",
			colors: { purple: "薰衣草紫", yellow: "暖杏米", green: "鼠尾草绿", blue: "晴空蓝", "star-black": "星空黑", "star-blue": "星空蓝" },
			font: "字体", fontSize: "字号", defaultSize: "{{size}} px（默认）",
			fonts: { system: "系统默认", sans: "微软雅黑", serif: "宋体", mono: "等宽字体" },
			themeHint: "主题：{{theme}} · 系统 → 浅色 → 深色", themeAction: "主题：{{theme}}，点击切换",
		},
	},
	shell: {
		appBar: "应用栏", toggleSidebar: "切换侧栏", expandSidebar: "展开侧栏（{{modifier}}+B）",
		tools: "工作区工具", chats: "对话", files: "文件", images: "生图", videos: "生成视频",
		collapseSidebar: "收起侧栏（{{modifier}}+B）", settingsShortcut: "设置（{{modifier}}+,）",
		mode: "工作模式", codeWorkspace: "代码工作区", designWorkspace: "设计工作区", code: "代码", design: "设计",
		minimize: "最小化", maximize: "最大化或还原", maximizeHint: "最大化/还原",
	},
} as const;

export const en = {
	native: nativeEn,
	flow: flowEn,
	runtimeContent: runtimeContentEn,
	details: detailsEn,
	permissionsContent: permissionsContentEn,
	telemetryContent: telemetryContentEn,
	workspaceContent: workspaceContentEn,
	readers: readersEn,
	tools: toolsEn,
	conversation: conversationEn,
	shellContent: shellContentEn,
	shellMessages: shellMessagesEn,
	interactionContent: interactionContentEn,
	interactionMessages: interactionMessagesEn,
	appShell: appShellEn,
	media: { settings: mediaSettingsEn, ...mediaWorkspaceEn },
	connections: connectionsEn,
	preferences: preferencesEn,
	common: {
		...interactionsEn,
		settings: "Settings",
		close: "Close",
		note: "{{label}}: {{message}}",
	},
	settings: {
		categories: {
			appearance: "Appearance", chat: "Chat", harness: "Applications", providers: "Providers", websearch: "Search & browser",
			images: "Image generation", videos: "Video generation", statistics: "Chat statistics", archives: "Archived chats", about: "About",
		},
		navigation: "Settings categories",
		back: "Back to workspace",
		groups: { general: "General", capabilities: "Models & capabilities", data: "Data" },
		media: "Images & videos",
		locked: "Return to the list or wait for saving to finish",
		imageService: "Image: {{name}}",
		videoService: "Video: {{name}}",
		piOnly: "Prompts and title models apply only to pi chats. Codex uses its own configuration directory and instructions.",
		reload: "Reload configuration",
		discardTitle: "Discard changes and switch?",
		discardDescription: "These settings have unsaved changes. Switching categories will discard them.",
		keepEditing: "Keep editing",
		discard: "Discard and switch",
		appearance: {
			language: "Language / 语言", systemLanguage: "System / 跟随系统",
			theme: "Theme mode", appTheme: "App theme", system: "System", light: "Light", dark: "Dark",
			color: "Theme color", lightColors: "Light palette", darkBackground: "Dark background", darkOnly: "Applies only in dark mode.", stars: "Show stars",
			colors: { purple: "Lavender", yellow: "Warm apricot", green: "Sage", blue: "Sky blue", "star-black": "Starry black", "star-blue": "Starry blue" },
			font: "Font", fontSize: "Font size", defaultSize: "{{size}} px (default)",
			fonts: { system: "System default", sans: "Microsoft YaHei", serif: "SimSun", mono: "Monospace" },
			themeHint: "Theme: {{theme}} · System → Light → Dark", themeAction: "Theme: {{theme}}, click to switch",
		},
	},
	shell: {
		appBar: "App bar", toggleSidebar: "Toggle sidebar", expandSidebar: "Expand sidebar ({{modifier}}+B)",
		tools: "Workspace tools", chats: "Chats", files: "Files", images: "Generate images", videos: "Generate video",
		collapseSidebar: "Collapse sidebar ({{modifier}}+B)", settingsShortcut: "Settings ({{modifier}}+,)",
		mode: "Workspace mode", codeWorkspace: "Code workspace", designWorkspace: "Design workspace", code: "Code", design: "Design",
		minimize: "Minimize", maximize: "Maximize or restore", maximizeHint: "Maximize/restore",
	},
} satisfies TranslationShape<typeof zhCN>;

export const resources = { "zh-CN": zhCN, en };
