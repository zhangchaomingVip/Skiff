import { legacyNativeMessage, nativeDiagnosticParameter } from "./nativeMessages";
import type { ParseKeys } from "i18next";
import { i18n } from "./core";
import type { zhCN } from "./resources";

const prefix = "skiff-message:";
export interface ProductMessage {
	code: string;
	params?: Record<string, string | number>;
	detail?: string;
	original?: string;
}

/** String transport preserves existing error/state APIs without freezing a translation.
 * Decode only at product-message boundaries, never inside user/model content. */
export function message(code: ParseKeys<readonly (keyof typeof zhCN)[]>, params?: ProductMessage["params"], detail?: string): string {
	return prefix + JSON.stringify({ code, params, detail });
}

export function readMessage(value: unknown): ProductMessage | undefined {
	if (typeof value === "object" && value !== null && "code" in value && typeof value.code === "string" && value.code.includes(":")) return value as ProductMessage;
	if (typeof value !== "string") return undefined;
	const text = value.replace(/^Error: /, "");
	if (!text.startsWith(prefix)) return undefined;
	try {
		const parsed: unknown = JSON.parse(text.slice(prefix.length));
		if (parsed && typeof parsed === "object" && "code" in parsed && typeof parsed.code === "string") return parsed as ProductMessage;
	} catch { /* Legacy and third-party diagnostics remain readable. */ }
}

export function renderMessage(value: unknown, language = i18n.resolvedLanguage): string {
	const descriptor: ProductMessage | undefined = readMessage(value) ?? (typeof value === "string" ? legacyNativeMessage(value.replace(/^Error: /, "")) : undefined);
	if (!descriptor) return value == null ? "" : value instanceof Error ? renderMessage(value.message, language) : String(value);
	const params = Object.fromEntries(Object.entries(descriptor.params ?? {}).map(([key, item]) => [key,
		typeof item === "string" && (readMessage(item) || nativeDiagnosticParameter(descriptor.code, key)) ? renderMessage(item, language) : item]));
	const translate = i18n.getFixedT(language ?? "zh-CN") as (key: string, options?: Record<string, string | number>) => string;
	const summary = i18n.exists(descriptor.code, { ...params, lng: language }) ? translate(descriptor.code, params) : descriptor.code;
	return descriptor.detail ? `${summary}\n${renderMessage(descriptor.detail, language)}` : summary;
}
