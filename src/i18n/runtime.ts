import { initReactI18next } from "react-i18next";
import { useSyncExternalStore } from "react";
import { i18n } from "./core";
import { isLanguagePreference, LANGUAGE_STORAGE_KEY, readLanguagePreference, resolveLanguage, saveLanguagePreference, type LanguagePreference } from "./language";

export { i18n } from "./core";
initReactI18next.init(i18n);
i18n.options.react = { useSuspense: false };

let preference: LanguagePreference = "zh-CN";
const subscribers = new Set<() => void>();
let dispose: (() => void) | undefined;
const storage = () => {
	try { return window.localStorage; }
	catch { return undefined; }
};
const apply = () => {
	const language = resolveLanguage(preference, navigator.languages?.[0] || navigator.language);
	document.documentElement.lang = language;
	if (i18n.language !== language) void i18n.changeLanguage(language);
	for (const notify of subscribers) notify();
};

export function setLanguagePreference(next: LanguagePreference): void {
	if (!isLanguagePreference(next)) return;
	preference = next;
	saveLanguagePreference(next, storage());
	apply();
}

/** Resolve the saved preference before React mounts in development and production. */
export function initLanguage(): () => void {
	dispose?.();
	preference = readLanguagePreference(storage());
	apply();
	const onSystemLanguage = () => { if (preference === "system") apply(); };
	const onStorage = (event: StorageEvent) => {
		if (event.storageArea && event.storageArea !== storage()) return;
		if (event.key !== LANGUAGE_STORAGE_KEY && event.key !== null) return;
		preference = readLanguagePreference(storage());
		apply();
	};
	window.addEventListener("languagechange", onSystemLanguage);
	window.addEventListener("storage", onStorage);
	dispose = () => {
		window.removeEventListener("languagechange", onSystemLanguage);
		window.removeEventListener("storage", onStorage);
	};
	return dispose;
}

const subscribe = (notify: () => void) => {
	subscribers.add(notify);
	return () => { subscribers.delete(notify); };
};
export function useLanguagePreference(): LanguagePreference {
	return useSyncExternalStore(subscribe, () => preference);
}

if (import.meta.hot) import.meta.hot.dispose(() => dispose?.());
