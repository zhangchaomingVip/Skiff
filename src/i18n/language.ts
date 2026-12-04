export type LanguagePreference = "system" | "zh-CN" | "en";
export type Language = Exclude<LanguagePreference, "system">;
export const LANGUAGE_STORAGE_KEY = "skiff.language.v1";
type LanguageStorage = Pick<Storage, "getItem" | "setItem">;

export function isLanguagePreference(value: unknown): value is LanguagePreference {
	return value === "system" || value === "zh-CN" || value === "en";
}

export function resolveLanguage(preference: LanguagePreference, systemLanguage?: string): Language {
	if (preference !== "system") return preference;
	return /^zh(?:[-_]|$)/i.test(systemLanguage ?? "") ? "zh-CN" : "en";
}

function readJson(storage: LanguageStorage, key: string): unknown {
	try { return JSON.parse(storage.getItem(key) ?? "null"); }
	catch { return undefined; }
}

/** Recognize actual legacy settings, not arbitrary keys or corrupt workspace data. */
function hasLegacySettings(storage: LanguageStorage): boolean {
	const workspace = readJson(storage, "skiff.workspace.v1");
	if (workspace && typeof workspace === "object" && "version" in workspace && workspace.version === 1
		&& "projects" in workspace && Array.isArray(workspace.projects)
		&& "chats" in workspace && Array.isArray(workspace.chats)
		&& "activeId" in workspace && typeof workspace.activeId === "string") return true;
	const typography = readJson(storage, "skiff.typography.v1");
	if (typography && typeof typography === "object" && "family" in typography && "size" in typography
		&& ["system", "sans", "serif", "mono"].includes(String(typography.family))
		&& typeof typography.size === "number" && Number.isInteger(typography.size) && typography.size >= 12 && typography.size <= 20) return true;
	return ["system", "light", "dark"].includes(storage.getItem("skiff.theme") ?? "");
}

export function saveLanguagePreference(preference: LanguagePreference, storage?: LanguageStorage): void {
	try { storage?.setItem(LANGUAGE_STORAGE_KEY, preference); }
	catch { /* The current window can still change language without persistent storage. */ }
}

/** Idempotent migration; writes only the language key, never the workspace catalogue. */
export function readLanguagePreference(storage?: LanguageStorage): LanguagePreference {
	let preference: LanguagePreference = "system";
	try {
		const stored = storage?.getItem(LANGUAGE_STORAGE_KEY);
		if (isLanguagePreference(stored)) return stored;
		if (storage && hasLegacySettings(storage)) preference = "zh-CN";
	} catch { /* Unavailable storage behaves like a fresh installation. */ }
	saveLanguagePreference(preference, storage);
	return preference;
}
