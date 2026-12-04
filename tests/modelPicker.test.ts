import test from "node:test";
import assert from "node:assert/strict";
import { FAVORITES_GROUP_KEY, catalogGroups, modelFamily, modelChipName, modelFavoriteKey, pickerGroups, pickerModelName, formatPriceMultiplier, quickPickerGroups } from "../src/chat/modelPicker.ts";
import { modelsFromOffers } from "../src/chat/modelOffers.ts";
import type { ModelInfo } from "../src/chat/types.ts";
import { i18n } from "../src/i18n/core";

test("Claude follow-config display switches language without changing the model identity", async () => {
	const model: ModelInfo = { engine: "claude", provider: "claude", id: "", name: "Claude" };
	const key = modelFavoriteKey(model);
	try {
		await i18n.changeLanguage("en");
		assert.equal(modelChipName(model), "Follow Claude configuration");
		await i18n.changeLanguage("zh-CN");
		assert.equal(modelChipName(model), "跟随 Claude 配置");
		assert.equal(modelFavoriteKey(model), key);
		assert.equal(model.id, "");
		assert.equal(pickerModelName({ ...model, alias: "用户别名" }), "用户别名");
	} finally { await i18n.changeLanguage("zh-CN"); }
});

test("catalog families group model identities across providers without merging their targets", () => {
	const models = [{ provider: "relay-a", providerName: "Kimi relay", id: "deepseek-chat" }, { provider: "relay-b", id: "deepseek-chat" }, { provider: "relay-a", id: "kimi-k3" }, { provider: "relay-a", id: "private-model" }];
	assert.deepEqual(catalogGroups(models, "").map(group => [group.name, group.models.length]), [["DeepSeek", 2], ["Kimi", 1], ["other", 1]]);
	assert.deepEqual(catalogGroups(models, "relay-b")[0].models, [models[1]]);
	assert.equal(modelFamily({ provider: "pi", id: "vendor/Qwen3-27B" }), "Qwen");
	assert.equal(modelFamily({ provider: "openai", id: "o3-mini" }), "GPT");
	assert.equal(modelFamily({ provider: "Kimi", id: "private-model" }), "other");
});

test("compact model labels retain custom aliases and do not change model identity", () => {
	const model = { provider: "siliconflow", id: "siliconflow/deepseek-ai/DeepSeek-V4.1-Flash" };
	assert.equal(modelChipName(model), "DeepSeek-V4.1-Flash");
	assert.equal(pickerModelName(model), model.id);
	assert.equal(modelChipName({ ...model, alias: "主力 / 快速" }), "主力 / 快速");
	assert.equal(modelChipName({ ...model, name: "DeepSeek / Flash" }), "DeepSeek / Flash");
});

test("Codex picker labels omit GPT prefixes while pi labels and request identities stay intact", () => {
	for (const [name, expected] of [["GPT-6-Astra", "6 Astra"], ["gpt-6.2-astra", "6.2 Astra"], ["GPT-5.6-Sol", "5.6 Sol"], ["GPT-6 Astra", "6 Astra"], ["gpt-5.4-mini", "5.4 Mini"], ["kimi-k3", "kimi-k3"]]) {
		const model = { engine: "codex" as const, provider: "openai", id: name.toLowerCase(), name };
		assert.equal(modelChipName(model), expected);
		assert.equal(pickerModelName(model), name);
		assert.equal(modelFavoriteKey(model), JSON.stringify(["codex", "openai", name.toLowerCase()]));
		assert.equal(modelChipName({ ...model, engine: "pi" }), name);
		assert.equal(modelChipName({ ...model, alias: "GPT-我的常用模型" }), "GPT-我的常用模型");
	}
});

test("picker retains distinct custom IDs with the same alias", () => {
	const models = [
		{ id: "deepseek-v4-1-flash-1017-uncensored", provider: "r1", alias: "Flash" },
		{ id: "deepseek-v4.1-flash-uncensored", provider: "r1", alias: "Flash" },
		{ id: "personal-model", provider: "r1" },
		{ id: "unlisted-model", provider: "r1" },
		{ id: "auto", provider: "r2" },
	];
	assert.deepEqual(pickerGroups(models, "").flatMap((group) => group.models), models);
	assert.deepEqual(pickerGroups(models, "uncensored")[0].models, models.slice(0, 2));
});

test("picker groups one relay's models together while retaining exact provider identities", () => {
	const models = [
		{ provider: "r1", relayId: "r1", providerName: "中转 A", id: "deepseek-chat" },
		{ provider: "r2", relayId: "r2", providerName: "中转 B", id: "deepseek-chat" },
		{ provider: "r1", relayId: "r1", providerName: "中转 A", id: "kimi-k3", alias: "月之暗面" },
	];
	const modelsById: ModelInfo[] = models;
	assert.deepEqual(pickerGroups(models, "").map((group) => group.models.map((model) => model.id)), [["deepseek-chat", "kimi-k3"], ["deepseek-chat"]]);
	for (const query of ["kimi", "月之暗面", " KIMI "]) assert.equal(pickerGroups(modelsById, query)[0].models[0], modelsById[2]);
	assert.equal(pickerGroups(models, "中转 B")[0].models[0], models[1]);
	assert.equal(pickerGroups(models, "不存在").length, 0);
});

test("picker keeps aliases compact and preserves multiplier precision", () => {
	const model = modelsFromOffers([{ relayId: "r1", relayName: "中转 A", providerKey: "r1", modelId: "kimi-k3", alias: "月之暗面", priceMultiplier: 0.25, inputCost: 1, outputCost: 4, currency: "CNY", maxTokens: 8192, contextWindow: 128000 }])[0];
	assert.equal(pickerModelName(model), "月之暗面");
	assert.equal(model.priceMultiplier, 0.25);
	assert.equal(model.cost?.input, 1, "runtime costs are already scaled and must not be discounted twice");
	assert.equal(formatPriceMultiplier(0.25), "0.25x");
	assert.equal(formatPriceMultiplier(0), "0x");
	assert.equal(formatPriceMultiplier(1.5), "1.5x");
	for (const multiplier of [undefined, 1, -1, NaN, Infinity]) assert.equal(formatPriceMultiplier(multiplier), undefined);
});

test("the quick list leads with cross-provider favorites and keeps the current provider whole", () => {
	const models = [
		{ id: "glm-5.3", provider: "magpie-glm", relayId: "magpie", providerName: "magpie" },
		{ id: "glm-5.3-flash", provider: "magpie-glm", relayId: "magpie", providerName: "magpie" },
		{ id: "deepseek-chat", provider: "relay-a", relayId: "a", providerName: "中转 A" },
		{ id: "kimi-k3", provider: "relay-b", relayId: "b", providerName: "中转 B" },
	];
	const outsider = modelFavoriteKey(models[3]);
	const groups = quickPickerGroups(models, models[1], [outsider, modelFavoriteKey(models[1])]);
	assert.deepEqual(groups.map((group) => [group.name, group.models.map((model) => model.id)]), [
		["收藏", ["kimi-k3"]],
		["magpie", ["glm-5.3", "glm-5.3-flash"]],
	], "A favorite inside the current provider is already in its full list");
	assert.equal(groups[0].key, FAVORITES_GROUP_KEY);
	assert.deepEqual(quickPickerGroups(models, undefined, [outsider]).map((group) => group.name), ["收藏"]);
	assert.deepEqual(quickPickerGroups(models, { id: "unlisted", provider: "relay-z" }, [outsider]).at(-1)?.models.map((model) => model.id), ["unlisted"], "A current model missing from the catalog stays recognizable");
	assert.deepEqual(quickPickerGroups([], undefined, []), []);
});

test("picker keeps exact model targets apart when two relays serve the same ID", () => {
	const models: ModelInfo[] = [
		{ id: "shared-model", provider: "p1", relayId: "p1", providerName: "渠道 A" },
		{ id: "kimi-k3", provider: "p1", relayId: "p1", providerName: "渠道 A" },
		{ id: "shared-model", provider: "p2", relayId: "p2", providerName: "渠道 B" },
	];
	const groups = pickerGroups(models, "");
	assert.deepEqual(groups.map(({ key, models }) => [key, models.map((model) => `${model.provider}/${model.id}`)]), [
		["p1", ["p1/shared-model", "p1/kimi-k3"]],
		["p2", ["p2/shared-model"]],
	]);
	assert.deepEqual(groups.map(({ name }) => name), ["渠道 A", "渠道 B"]);
});

test("provider and search filters intersect while retaining source order", () => {
	const models: ModelInfo[] = [
		{ id: "private-flash", provider: "pi-a", relayId: "a", providerName: "渠道 A", alias: "闪电" },
		{ id: "kimi-k3", provider: "pi-a", relayId: "a", providerName: "渠道 A" },
		{ id: "private-flash", provider: "pi-b", relayId: "b", providerName: "渠道 B" },
	];
	const scoped = models.filter((model) => (model.relayId ?? model.provider) === "a");
	for (const query of [" FLASH ", "闪电"]) assert.deepEqual(pickerGroups(scoped, query)[0].models, [models[0]]);
	assert.deepEqual(pickerGroups(scoped, "渠道 A")[0].models, [models[0], models[1]]);
	assert.equal(pickerGroups(scoped, "relay-z").length, 0, "a query only finds models inside the selected provider");
	assert.equal(pickerGroups(models.filter((model) => (model.relayId ?? model.provider) === "missing"), "").length, 0);
	assert.equal(pickerGroups([], "").length, 0);
});
