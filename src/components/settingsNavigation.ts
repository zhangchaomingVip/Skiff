export type SettingsCategory = "appearance" | "chat" | "harness" | "providers" | "websearch" | "images" | "videos" | "statistics" | "archives" | "about";

// Order here is the order inside each navigation group.
export const settingsCategories = [
	{ id: "appearance", labelKey: "categories.appearance", icon: "palette" },
	{ id: "chat", labelKey: "categories.chat", icon: "spark" },
	{ id: "harness", labelKey: "categories.harness", icon: "grid" },
	{ id: "providers", labelKey: "categories.providers", icon: "anchor" },
	{ id: "websearch", labelKey: "categories.websearch", icon: "search" },
	{ id: "images", labelKey: "categories.images", icon: "imageSpark" },
	{ id: "videos", labelKey: "categories.videos", icon: "video" },
	{ id: "statistics", labelKey: "categories.statistics", icon: "chart" },
	{ id: "archives", labelKey: "categories.archives", icon: "archive" },
	{ id: "about", labelKey: "categories.about", icon: "info" },
] as const;

// Keep leaf destinations stable for workspace shortcuts and remembered pages.
export const settingsSections = [
	{ labelKey: "media", categories: ["images", "videos"] },
] as const;

export const settingsSectionFor = (category: SettingsCategory) => settingsSections.find((section) => (section.categories as readonly SettingsCategory[]).includes(category));

export type SettingsRestrictions = Partial<Record<SettingsCategory, string>>;
/** Deferred edits stay editable while a conversation runs; the note only hints that changes apply on the next session. */
export type SettingsDeferred = Partial<Record<SettingsCategory, string>>;
export const isMacPlatform = () => /Mac|iPhone|iPad/.test(navigator.platform);

/** Precise, in-dialog destination; never persisted as a routing preference. */
export type SettingsLocation = { relayId?: string; modelId?: string };
