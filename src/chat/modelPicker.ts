import { i18n } from "../i18n/core";
import type { ModelInfo } from "./types";

export const pickerModelName = (model: ModelInfo) => model.engine === "claude" && model.id === "" && !model.alias
	? i18n.t("runtimeContent:followClaudeConfiguration")
	: model.alias || model.modelId || model.name || model.id;

/** UI-only shortening: keep wire IDs and user aliases intact. */
export function modelChipName(model: ModelInfo): string {
	const name = pickerModelName(model);
	const compact = !model.alias && name === (model.modelId ?? model.id) ? name.split("/").filter(Boolean).pop() || name : name;
	if (model.engine !== "codex" || model.alias || !/^gpt[-\s]+\S/i.test(compact)) return compact;
	return compact.replace(/^gpt[-\s]+/i, "").replace(/-/g, " ").replace(/\b[a-z]/g, letter => letter.toUpperCase());
}

/** Favorites identify an exact API target, so identical models on different relays stay independent. */
export const modelFavoriteKey = (model: ModelInfo) => model.engine && model.engine !== "pi" ? JSON.stringify([model.engine, model.provider, model.id]) : JSON.stringify([model.provider, model.id]);

const providerKey = (model: ModelInfo) => model.relayId ?? model.provider;

export const FAVORITES_GROUP_KEY = "quick-favorites";
export const OTHER_MODEL_FAMILY = "other";

const matchesQuery = (model: ModelInfo, needle: string) => !needle || [model.id, model.name, model.alias, model.provider, model.providerName].join(" ").toLocaleLowerCase().includes(needle);

export function pickerGroups(models: ModelInfo[], query: string) {
	const needle = query.trim().toLocaleLowerCase();
	const groups = new Map<string, { key: string; name: string; models: ModelInfo[] }>();
	for (const model of models) {
		if (!matchesQuery(model, needle)) continue;
		const key = model.relayId ?? model.provider;
		let group = groups.get(key);
		if (!group) {
			group = { key, name: model.providerName ?? model.provider, models: [] };
			groups.set(key, group);
		}
		group.models.push(model);
	}
	return [...groups.values()];
}

/** Display families are inferred from model identities, never from a relay's name or configuration. */
export function modelFamily(model: ModelInfo): string {
	const identity = `${model.modelId ?? model.id} ${model.name ?? ""}`.toLowerCase();
	for (const [pattern, name] of [[/deepseek/, "DeepSeek"], [/kimi|moonshot/, "Kimi"], [/glm|zhipu/, "GLM"], [/qwen/, "Qwen"], [/gpt|(?:^|[\s/])o[134](?:\b|-)/, "GPT"], [/claude/, "Claude"], [/gemini/, "Gemini"], [/llama/, "Llama"], [/grok/, "Grok"]] as const) {
		if (pattern.test(identity)) return name;
	}
	return OTHER_MODEL_FAMILY;
}

export function catalogGroups(models: ModelInfo[], query: string) {
	const needle = query.trim().toLocaleLowerCase();
	const groups = new Map<string, { key: string; name: string; models: ModelInfo[] }>();
	for (const model of models) {
		if (!matchesQuery(model, needle)) continue;
		const name = modelFamily(model);
		if (!groups.has(name)) groups.set(name, { key: name, name, models: [] });
		groups.get(name)!.models.push(model);
	}
	return [...groups.values()];
}

/**
 * The quick popover leads with cross-provider favorites — one click moves the
 * session to their supplier — then lists the current provider in full. A
 * favorite inside that provider is already visible there, so it is not repeated.
 */
export function quickPickerGroups(models: ModelInfo[], current: ModelInfo | undefined, favorites: readonly string[]) {
	const active = current ? providerKey(current) : undefined;
	const favorite = (model: ModelInfo) => favorites.includes(modelFavoriteKey(model));
	const groups: { key: string; name: string; models: ModelInfo[] }[] = [];
	const outside = models.filter((model) => favorite(model) && providerKey(model) !== active);
	if (outside.length) groups.push({ key: FAVORITES_GROUP_KEY, name: i18n.t("flow:favorites"), models: outside });
	const inside = models.filter((model) => active !== undefined && providerKey(model) === active);
	if (current && !inside.some((model) => modelFavoriteKey(model) === modelFavoriteKey(current))) inside.unshift(current);
	return [...groups, ...pickerGroups(inside, "")];
}

export function formatPriceMultiplier(value: number | undefined): string | undefined {
	return value !== undefined && Number.isFinite(value) && value >= 0 && value !== 1 ? `${value}x` : undefined;
}
