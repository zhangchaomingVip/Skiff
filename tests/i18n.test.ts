import test from "node:test";
import assert from "node:assert/strict";
import { createInstance } from "i18next";
import { LANGUAGE_STORAGE_KEY, readLanguagePreference, resolveLanguage, saveLanguagePreference } from "../src/i18n/language.ts";
import { formatDate, formatNumber, formatPercent, formatRelativeTime } from "../src/i18n/format.ts";
import { resources, zhCN, en } from "../src/i18n/resources.ts";
import { validateTranslations } from "../src/i18n/validate.ts";

const memory = (initial: Record<string, string> = {}) => {
	const values = new Map(Object.entries(initial));
	const writes: string[] = [];
	return { values, writes, getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { writes.push(key); values.set(key, value); } };
};

test("new installs follow the primary system language and explicit preferences win", () => {
	const store = memory();
	assert.equal(readLanguagePreference(store), "system");
	assert.equal(store.values.get(LANGUAGE_STORAGE_KEY), "system");
	for (const language of ["zh", "zh-CN", "zh-TW", "zh-Hant-HK", "ZH_cn"]) assert.equal(resolveLanguage("system", language), "zh-CN");
	for (const language of ["en", "en-GB", "ja-JP", "fr", "", undefined, "zho"]) assert.equal(resolveLanguage("system", language), "en");
	assert.equal(resolveLanguage("en", "zh-CN"), "en");
	assert.equal(resolveLanguage("zh-CN", "en-US"), "zh-CN");
	saveLanguagePreference("en", store);
	assert.equal(readLanguagePreference(store), "en");
});

test("legacy initialization is idempotent and never edits existing settings or titles", () => {
	const workspace = JSON.stringify({ version: 1, projects: [], chats: [{ title: "新对话", customTitle: true }], activeId: "chat" });
	for (const initial of [
		{ "skiff.workspace.v1": workspace },
		{ "skiff.theme": "dark" },
		{ "skiff.typography.v1": JSON.stringify({ family: "serif", size: 16 }) },
	]) {
		const store = memory(initial);
		assert.equal(readLanguagePreference(store), "zh-CN");
		assert.equal(readLanguagePreference(store), "zh-CN");
		assert.deepEqual(store.writes, [LANGUAGE_STORAGE_KEY]);
		for (const [key, value] of Object.entries(initial)) assert.equal(store.getItem(key), value);
		saveLanguagePreference("system", store);
		assert.equal(readLanguagePreference(store), "system", "An explicit system preference must survive legacy detection");
	}
});

test("corrupt and unavailable storage do not prevent language selection", () => {
	for (const initial of [
		{ [LANGUAGE_STORAGE_KEY]: "fr" },
		{ "skiff.workspace.v1": "{" },
		{ "skiff.workspace.v1": JSON.stringify({ version: 2, projects: [], chats: [], activeId: "" }) },
		{ "skiff.typography.v1": JSON.stringify({ family: "serif", size: 99 }), "skiff.theme": "invalid" },
	]) assert.equal(readLanguagePreference(memory(initial)), "system");
	assert.equal(readLanguagePreference(memory({ [LANGUAGE_STORAGE_KEY]: "invalid", "skiff.theme": "light" })), "zh-CN");
	const blocked = { getItem: () => { throw Error("blocked"); }, setItem: () => { throw Error("quota"); } };
	assert.equal(readLanguagePreference(blocked), "system");
	assert.doesNotThrow(() => saveLanguagePreference("en", blocked));
	const readOnly = { getItem: (key: string) => key === "skiff.theme" ? "dark" : null, setItem: blocked.setItem };
	assert.equal(readLanguagePreference(readOnly), "zh-CN");
});

test("formatting uses explicit locale and preserves numeric values, currency and timezone", () => {
	assert.equal(formatNumber(1234.5, "en"), "1,234.5");
	assert.equal(formatPercent(0.125, "en"), "12.5%");
	assert.equal(formatNumber(12.5, "en", { style: "currency", currency: "CNY" }), "CN¥12.50");
	const date = Date.UTC(2026, 11, 4, 23, 30);
	assert.equal(formatDate(date, "en", { month: "long", timeZone: "UTC" }), "December");
	assert.equal(formatDate(date, "zh-CN", { month: "long", timeZone: "UTC" }), "十二月");
	assert.equal(formatDate(date, "en", { day: "numeric", timeZone: "Asia/Shanghai" }), "5");
	assert.equal(formatRelativeTime(-1, "day", "en"), "yesterday");
	assert.equal(formatRelativeTime(-1, "day", "zh-CN"), "昨天");
});

test("resource validation catches missing keys, empty strings and mismatched interpolation", () => {
	assert.deepEqual(validateTranslations(zhCN, en), []);
	assert.ok(validateTranslations({ name: "名称" }, {}).some((error) => error.includes("missing")));
	assert.ok(validateTranslations({}, { name: "Name" }).some((error) => error.includes("unexpected")));
	assert.ok(validateTranslations({ name: "名称" }, { name: " " }).some((error) => error.includes("empty")));
	assert.ok(validateTranslations({ message: "{{name}}" }, { message: "{{title}}" }).some((error) => error.includes("interpolation")));
	assert.deepEqual(validateTranslations({ files_other: "{{count}} 个文件" }, { files_one: "{{count}} file", files_other: "{{count}} files" }), []);
	assert.ok(validateTranslations({ files_other: "{{count}} 个文件" }, { files_other: "{{count}} files" }).some((error) => error.includes("missing plural form one")));
	assert.ok(validateTranslations({ files_other: "{{count}} 个文件" }, { files_one: "One file", files_other: "{{count}} files" }).some((error) => error.includes("plural interpolation")));
});

test("bundled resources switch synchronously and interpolate complete messages", async () => {
	const instance = createInstance();
	await instance.init({ resources, lng: "zh-CN", fallbackLng: "zh-CN", initAsync: false, interpolation: { escapeValue: false } });
	assert.equal(instance.t("settings:appearance.defaultSize", { size: 15 }), "15 px（默认）");
	const switching = instance.changeLanguage("en");
	assert.equal(instance.t("settings:appearance.defaultSize", { size: 15 }), "15 px (default)");
	assert.equal(instance.t("common:note", { label: "Name", message: "<original>" }), "Name: <original>");
	assert.equal(instance.t("preferences:prompt.characters", { count: 1, formatted: "1" }), "1 character");
	assert.equal(instance.t("preferences:prompt.characters", { count: 0, formatted: "0" }), "0 characters");
	assert.equal(instance.t("preferences:prompt.overview", { count: 1, size: "1 character" }), "1 section · 1 character");
	assert.equal(instance.t("preferences:prompt.overview", { count: 2, size: "2 characters" }), "2 sections · 2 characters");
	assert.equal(instance.t("media:workspace.seconds", { count: 1, seconds: "1.00" }), "1.00 second");
	assert.equal(instance.t("media:workspace.seconds", { count: 5, seconds: "5.00" }), "5.00 seconds");
	assert.equal(instance.t("media:workspace.videoCount", { count: 0 }), "0 videos");
	await switching;
});
