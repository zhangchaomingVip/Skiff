export type SettingsCategory = "appearance" | "chat" | "harness" | "providers" | "websearch" | "browser" | "images" | "videos" | "statistics" | "archives" | "about";

// Order here is the order inside each navigation group.
export const settingsCategories = [
	{ id: "appearance", label: "外观", icon: "palette" },
	{ id: "chat", label: "对话", icon: "spark" },
	{ id: "harness", label: "对话引擎（Harness）", icon: "terminal" },
	{ id: "providers", label: "供应商", icon: "anchor" },
	{ id: "websearch", label: "联网搜索", icon: "search" },
	{ id: "browser", label: "AI 浏览器", icon: "monitor" },
	{ id: "images", label: "图片生成", icon: "imageSpark" },
	{ id: "videos", label: "视频生成", icon: "video" },
	{ id: "statistics", label: "对话统计", icon: "chart" },
	{ id: "archives", label: "已归档对话", icon: "archive" },
	{ id: "about", label: "关于", icon: "info" },
] as const;

// Keep leaf destinations stable for workspace shortcuts and remembered pages.
export const settingsSections = [
	{ label: "联网与浏览器", categories: ["websearch", "browser"] },
	{ label: "图片与视频", categories: ["images", "videos"] },
] as const;

export const settingsSectionFor = (category: SettingsCategory) => settingsSections.find((section) => (section.categories as readonly SettingsCategory[]).includes(category));

export type SettingsRestrictions = Partial<Record<SettingsCategory, string>>;
/** Deferred edits stay editable while a conversation runs; the note only hints that changes apply on the next session. */
export type SettingsDeferred = Partial<Record<SettingsCategory, string>>;
export const isMacPlatform = () => /Mac|iPhone|iPad/.test(navigator.platform);

/** Precise, in-dialog destination; never persisted as a routing preference. */
export type SettingsLocation = { relayId?: string; modelId?: string };
