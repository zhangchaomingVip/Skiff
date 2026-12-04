import catalog from "./nativeCatalog.json" with { type: "json" };

export const nativeZh = { operationFailed: "操作失败", ...Object.fromEntries(catalog.map(entry => [entry.code, entry.zh])) };
export const nativeEn = { operationFailed: "Operation failed", ...Object.fromEntries(catalog.map(entry => [entry.code, entry.en])) };
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const patterns = [...catalog].sort((a, b) => b.zh.replace(/{{value\d+}}/g, "").length - a.zh.replace(/{{value\d+}}/g, "").length).map(entry => {
	const names = [...entry.zh.matchAll(/{{(value\d+)}}/g)].map(match => match[1]);
	return { code: `native:${entry.code}`, names, pattern: new RegExp(`^${entry.zh.split(/{{value\d+}}/).map(escape).join("([\\s\\S]*?)")}$`) };
});

/** Compatibility adapter for older native strings and persisted task diagnostics.
 * Matching is confined to product-message boundaries and never drives actions. */
export function legacyNativeMessage(value: string): { code: string; params: Record<string, string> } | undefined {
	for (const entry of patterns) {
		const match = entry.pattern.exec(value);
		if (match) return { code: entry.code, params: Object.fromEntries(entry.names.map((name, index) => [name, match[index + 1]])) };
	}
}

/** Only diagnostic/context placeholders may contain another product message.
 * Paths, names, URLs, IDs and other user data must remain byte-for-byte intact. */
export function nativeDiagnosticParameter(code: string, parameter: string): boolean {
	const entry = catalog.find(item => `native:${item.code}` === code);
	if (!entry) return false;
	const names: string[] = [];
	for (const match of entry.source.matchAll(/{([^{}]*)}/g)) {
		const name = match[1].split(":")[0];
		if (!names.includes(name) || !name) names.push(name);
	}
	return ["error", "e", "context", "noun", "reason"].includes(names[Number(parameter.replace("value", ""))]);
}
