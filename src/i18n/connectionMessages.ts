import { renderMessage } from "./message";
import type { ParseKeys } from "i18next";
import { useTranslation } from "./react";
import type { connectionsZh } from "./connections";

/** Store message identity and values so async feedback follows the current language. */
export type ConnectionMessage = { key: ParseKeys<"connections">; values?: Record<string, string | number> };
export type ConnectionText = string | ConnectionMessage;
type ResourceAt<K extends string, T = typeof connectionsZh> = K extends `${infer Head}.${infer Tail}` ? Head extends keyof T ? ResourceAt<Tail, T[Head]> : never : K extends keyof T ? T[K] : `${K}_other` extends keyof T ? T[`${K}_other`] : never;
type ParametersIn<S> = S extends `${string}{{${infer P}}}${infer Rest}` ? P | ParametersIn<Rest> : never;
type MessageValues<K extends string> = { [P in ParametersIn<ResourceAt<K>>]: P extends "count" ? number : string | number };
export function connectionMessage<K extends ConnectionMessage["key"]>(key: K, ...[values]: [ParametersIn<ResourceAt<K>>] extends [never] ? [values?: never] : [values: MessageValues<K>]): ConnectionMessage {
	return { key, values };
}

export function useConnectionText() {
	const { t, i18n } = useTranslation("connections");
	// Parameters are checked when constructing a descriptor. Here its specific key is erased.
	const translate = t as (key: ConnectionMessage["key"], values?: ConnectionMessage["values"]) => string;
	const renderText = (value: ConnectionText | undefined): string | undefined => typeof value === "object" ? translate(value.key, Object.fromEntries(Object.entries(value.values ?? {}).map(([key, item]) => [key, typeof item === "string" ? renderMessage(item) : item]))) : value === undefined ? undefined : renderMessage(value);
	return { t, i18n, renderText };
}
