import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { BatchOperation, RelayBatchPreview } from "./settingsManagement";
import { SETTINGS_METADATA_EVENT } from "./useSettingsMetadata";
import type { RuntimeOffer } from "./modelOffers";
import type { Currency } from "./types";
import type { DiscoveredModel } from "../rpc/modelDiscovery";

/** pi's thinking levels, lowest first; `off` is always available and implicit. */
export const THINKING_LEVELS = ["minimal", "low", "medium", "high", "xhigh", "max"] as const;
export type ThinkingLevel = (typeof THINKING_LEVELS)[number];

/** New models start with every level selected, so nothing is hidden after a save. */
export const DEFAULT_THINKING_LEVELS: ThinkingLevel[] = [...THINKING_LEVELS];

/** Keeps pi's order and drops duplicates or unknown values from stored data. */
export function normalizeThinkingLevels(levels: readonly string[] | undefined): ThinkingLevel[] {
	const accepted = new Set(levels ?? []);
	return THINKING_LEVELS.filter((level) => accepted.has(level));
}

export interface ModelSpec {
	modelId: string;
	/** Undefined falls back to image input being enabled. */
	vision?: boolean;
	/** Undefined falls back to every level being available. */
	thinkingLevels?: ThinkingLevel[];
	alias: string;
	inputCost: number;
	outputCost: number;
	cacheReadCost: number;
	cacheWriteCost: number;
	currency: Currency;
	maxTokens: number;
	contextWindow: number;
}

export const blankModel = (): ModelSpec => ({ modelId: "", alias: "", inputCost: 0, outputCost: 0, cacheReadCost: 0, cacheWriteCost: 0, currency: "CNY", maxTokens: 8192, contextWindow: 128000 });

export function validateModels(models: ModelSpec[]): string | undefined {
	if (!models.length) return "请至少添加一个模型，补全模型配置";
	const ids = new Set<string>();
	for (const model of models) {
		const id = model.modelId.trim();
		if (!id) return "模型 ID 不能为空";
		if (ids.has(id)) return "同一供应商内模型 ID 不能重复";
		ids.add(id);
		if (!Number.isSafeInteger(model.contextWindow) || model.contextWindow <= 0 || !Number.isSafeInteger(model.maxTokens) || model.maxTokens <= 0) return "上下文窗口和默认最大输出必须为正整数";
		if (model.maxTokens > model.contextWindow) return "默认最大输出不能超过上下文窗口";
		if (![model.inputCost, model.outputCost].every((cost) => Number.isFinite(cost) && cost >= 0)) return "模型单价必须为非负数";
		if (model.alias.length > 64 || [...model.alias].some((char) => /[\u0000-\u001f\u007f]/.test(char))) return "模型别名不能超过 64 个字符或包含控制字符";
		if (![model.cacheReadCost, model.cacheWriteCost].every((cost) => Number.isFinite(cost) && cost >= 0)) return "缓存单价必须为非负数";
	}
	return undefined;
}

/** Wire protocols Skiff can speak to a provider; each maps to pi's own API. */
export const RELAY_PROTOCOLS = [
	{ id: "kimi", label: "Kimi", hint: "Kimi / Moonshot 官方接口", api: "openai-completions" },
	{ id: "openai", label: "OpenAI", hint: "OpenAI Chat Completions 兼容接口", api: "openai-completions" },
	{ id: "openai-responses", label: "OpenAI Responses", hint: "OpenAI Responses 接口", api: "openai-responses" },
	{ id: "anthropic", label: "Anthropic", hint: "Anthropic Messages 接口", api: "anthropic-messages" },
	{ id: "google-genai", label: "Google GenAI", hint: "Google Gemini 生成式接口", api: "google-generative-ai" },
	{ id: "vertex", label: "Vertex AI", hint: "Google Vertex AI 接口", api: "google-vertex" },
] as const;

export type RelayProtocol = (typeof RELAY_PROTOCOLS)[number]["id"];

export const DEFAULT_RELAY_PROTOCOL: RelayProtocol = "openai";

/** A model and its capabilities belong directly to one provider. */
export interface ProviderModel extends ModelSpec {
	enabled: boolean;
	streaming: boolean;
	tools: boolean;
	reasoning: boolean;
	legacyRouteIds?: string[];
	legacyProviderKeys?: string[];
}

export const providerModel = (model: ModelSpec): ProviderModel => ({ enabled: true, streaming: true, tools: true, reasoning: true, vision: true, thinkingLevels: [...DEFAULT_THINKING_LEVELS], ...model });

export interface RelaySpec {
	models?: ProviderModel[];
	id: string;
	name: string;
	baseUrl: string;
	apiKey: string;
	/** Wire protocol; absent means the legacy OpenAI-compatible default. */
	protocol?: RelayProtocol;
	timeoutSeconds: number;
	enabled: boolean;
	billingAccountId: string;
	/** Official model prices are multiplied by this factor; absent keeps legacy prices. */
	priceMultiplier?: number;
	excludedModelIds?: string[];
	/** Legacy migration input; every configured model now lives in `models`. */
	unassignedModels?: ModelSpec[];
}

export interface ProvidersConfig {
	version: number;
	relays: RelaySpec[];
	usdCnyRate: number;
}

export interface TestResult {
	ok: boolean;
	latencyMs: number;
	status: number | null;
	error: string | null;
}

export function blankRelay(): RelaySpec {
	return { id: "", name: "", baseUrl: "", apiKey: "", protocol: DEFAULT_RELAY_PROTOCOL, timeoutSeconds: 300, enabled: true, billingAccountId: "", excludedModelIds: [] };
}

/** Keeps the last four characters visible, the way API keys are shown elsewhere. */
export function maskKey(key: string): string {
	if (!key) return "";
	return key.length <= 4 ? "…" + key : "…" + key.slice(-4);
}

/** Hides the credential and the path shape in list rows. */
export function maskBaseUrl(baseUrl: string): string {
	try {
		const url = new URL(baseUrl);
		const path = url.pathname.replace(/\/+$/, "");
		return url.host + (path && path !== "/v1" ? "/…" : path);
	} catch {
		return baseUrl;
	}
}

/**
 * Owns provider/model configuration. The picker and settings page share
 * this state so both stay in sync without extra invokes.
 */
export function useProviders() {
	const mutationPending = useRef(false);
	const [config, setConfig] = useState<ProvidersConfig>();
	const [offers, setOffers] = useState<RuntimeOffer[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string>();

	const refresh = useCallback(async () => {
		setLoading(true); setError(undefined);
		try {
			const [next, runtime] = await Promise.all([
				invoke<ProvidersConfig>("list_providers"),
				invoke<RuntimeOffer[]>("list_model_runtime"),
			]);
			setConfig(next); setOffers(runtime);
		} catch (e) { setError(String(e)); }
		finally { setLoading(false); }
	}, []);

	useEffect(() => { void refresh(); }, [refresh]);

	const run = useCallback(async (command: string, args: Record<string, unknown>) => {
		if (mutationPending.current) return false;
		mutationPending.current = true;
		setError(undefined);
		try {
			const next = await invoke<ProvidersConfig>(command, args);
			// Provider keys come from Rust's sanitiser, so re-read the runtime view
			// instead of rebuilding it here.
			const runtime = await invoke<RuntimeOffer[]>("list_model_runtime");
			setConfig(next); setOffers(runtime);
			return true;
		} catch (e) {
			if (command === "batch_relays") await refresh();
			setError(String(e)); return false;
		} finally { mutationPending.current = false; }
	}, []);

	return {
		config, relays: config?.relays ?? [], offers, loading, error,
		fallback: false,
		usdCnyRate: config?.usdCnyRate ?? 7.2,
		refresh,
		clearError: () => setError(undefined),
		// Resolves to the saved relay (its id is minted server-side) so the
		// settings page can point model editing at it.
		saveRelay: async (relay: RelaySpec, testRequestIds: string[] = []) => {
			setError(undefined);
			try {
				const next = await invoke<ProvidersConfig>("save_relay", { relay, testRequestIds });
				const runtime = await invoke<RuntimeOffer[]>("list_model_runtime");
				setConfig(next); setOffers(runtime);
				return next.relays.find((item) => item.name.trim().toLowerCase() === relay.name.trim().toLowerCase());
			} catch (e) { setError(String(e)); return undefined; }
		},
		previewRelayBatch: (relayIds: string[]) => invoke<RelayBatchPreview>("preview_relay_batch", { relayIds }),
		batchRelays: (relayIds: string[], operation: BatchOperation, expectedToken: string) => run("batch_relays", { relayIds, operation, expectedToken }),
		deleteRelay: (relayId: string) => run("delete_relay", { relayId }),
		setRelayEnabled: (relayId: string, enabled: boolean) => run("set_relay_enabled", { relayId, enabled }),
		setUsdCnyRate: (rate: number) => run("set_usd_cny_rate", { rate }),
		test: async (baseUrl: string, apiKey: string, modelId: string, timeoutSeconds: number, requestId?: string, protocol?: RelayProtocol, relay?: RelaySpec, draft = false) => {
			const result = relay
				? await invoke<TestResult>("test_settings_connection", { relay: { ...relay, baseUrl, apiKey, timeoutSeconds, protocol }, modelId, requestId: requestId ?? crypto.randomUUID(), draft })
				: await invoke<TestResult>("test_provider_connection", { baseUrl, apiKey, modelId, protocol, timeoutSeconds, requestId });
			window.dispatchEvent(new Event(SETTINGS_METADATA_EVENT));
			return result;
		},
		cancelTest: (requestId: string) => invoke("cancel_provider_test", { requestId }),
		discover: (baseUrl: string, apiKey: string, protocol?: RelayProtocol) => invoke<DiscoveredModel[]>("discover_relay_models", { baseUrl, apiKey, protocol }),
	};
}

