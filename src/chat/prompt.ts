/** User-editable instructions; the built-in identity lives in the prompt extension. */
export const DEFAULT_APPEND_PROMPT = "";

const STORAGE_KEY = "skiff.prompt.append";

const storage = (): Storage | undefined => {
	try {
		return globalThis.localStorage;
	} catch {
		return undefined;
	}
};

/** An explicitly empty value disables only user-authored additional instructions. */
export function loadAppendPrompt(): string {
	const stored = storage()?.getItem(STORAGE_KEY);
	return stored === null || stored === undefined ? DEFAULT_APPEND_PROMPT : stored;
}

/** Compose at startup without persisting built-in instructions into the user's editor. */
export function buildAppendPrompt(): string {
	return loadAppendPrompt();
}

export function saveAppendPrompt(text: string): void {
	const store = storage();
	if (!store) return;
	store.setItem(STORAGE_KEY, text.trim() ? text : "");
}
