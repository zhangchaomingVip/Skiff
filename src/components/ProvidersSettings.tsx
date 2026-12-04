import { renderMessage } from "../i18n/message";
import { useConnectionText, connectionMessage as message, type ConnectionText, type ConnectionMessage } from "../i18n/connectionMessages";
import { formatLocale } from "../i18n/format";
import { forwardRef, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { invoke } from "../rpc/invoke";
import { latestSettingsTest, settingsTestSummary, sortSettingsProviders, providerBatchImpact, PROVIDER_GROUPS, type BatchOperation, type RelayBatchPreview } from "../chat/settingsManagement";
import { useSettingsMetadata } from "../chat/useSettingsMetadata";
import { ProviderBatchDialog } from "./ProviderBatchDialog";
import { ProviderModelConfigDialog } from "./ProviderModelConfigDialog";
import type { DiscoveredModel } from "../rpc/modelDiscovery";
import { probeRelayEndpoint } from "../rpc/modelDiscovery";
import { syncModelPrices } from "../chat/pricingPage";
import { modelFromDiscovery } from "../chat/modelDiscoveryDefaults";
import { slowOrFailedModels, testModelsConcurrently } from "../chat/providerConnection";
import { filterPresets, hostOf, matchPreset, PRESET_KINDS, type ProviderPreset } from "../chat/providerPresets";
import { fetchPublicCatalog } from "../rpc/pricingPage";
import { formatContextWindow } from "../chat/modelOffers";
import { blankModel, blankRelay, maskKey, RELAY_PROTOCOLS, validateModels, type ModelSpec, type RelayProtocol, type ProviderModel, providerModel, type RelaySpec, type TestResult } from "../chat/useProviders";
import { filterSettingsProviders, providerSourceKind, settingsProviderEndpointLabel, settingsProviderEndpointTitle } from "../chat/settingsModels";
import type { SettingsLocation } from "./settingsNavigation";
import { DisclosureLabel } from "./Disclosure";
import { ConfirmDialog } from "./ConfirmDialog";
import { Icon } from "./Icon";
import { ProviderIcon } from "./ProviderIcon";
import { useSettingsListFocus, useSettingsEditor, type SettingsEditorHandle } from "./settingsEditor";
import { Button, IconButton, Input, Select, Tooltip } from "./ui";

const openLink = (url: string) => void invoke("open_url", { url }).catch((error) => console.error(String(error)));

/** Saved-key fingerprint, shown in list rows and inside the advanced editor options. */
const keyHint = (key: string) => (key.length > 8 ? `${key.slice(0, 4)}•••${key.slice(-4)}` : maskKey(key));

type Draft =
	| { kind: "pick" }
	| { kind: "relay"; relay: RelaySpec; isNew: boolean; preset?: ProviderPreset };

type ProviderModelDraft = { model: ModelSpec & Partial<ProviderModel>; contextWindowText?: string };
const parseContextWindow = (text: string): number | undefined => {
	const match = /^\s*(\d+(?:\.\d+)?|\.\d+)\s*([km]?)\s*$/i.exec(text);
	if (!match) return undefined;
	const tokens = Number(match[1]) * (match[2].toLowerCase() === "m" ? 1_000_000 : match[2] ? 1000 : 1);
	const rounded = Math.round(tokens);
	return Number.isSafeInteger(rounded) && rounded > 0 && Math.abs(tokens - rounded) < 0.000001 ? rounded : undefined;
};
const resolvedProviderModel = (entry: ProviderModelDraft): ProviderModelDraft => {
	if (entry.contextWindowText === undefined) return entry;
	const contextWindow = parseContextWindow(entry.contextWindowText);
	return contextWindow === undefined ? entry : { model: { ...entry.model, contextWindow, maxTokens: Math.min(entry.model.maxTokens, contextWindow) } };
};
const providerEditorSnapshot = (relay: RelaySpec, models: ProviderModelDraft[]) => JSON.stringify([{ ...relay, excludedModelIds: [...(relay.excludedModelIds ?? [])].sort() }, models]);

type ProviderEditorSectionId = "connection" | "models" | "pricing" | "advanced";
const initialEditorSections = { connection: true, models: true, pricing: false, advanced: false };

function ProviderEditorSection({ id, title, status, open, onToggle, children }: { id: ProviderEditorSectionId; title: string; status?: string; open: boolean; onToggle: (open: boolean) => void; children: ReactNode }) {
	return <details className="family-card provider-editor-section" data-section={id} open={open} onToggle={(event) => {
		if (event.target === event.currentTarget) onToggle(event.currentTarget.open);
	}}>
		<summary className="process-disclosure provider-editor-section-heading"><DisclosureLabel status={status}>{title}</DisclosureLabel></summary>
		<div className="provider-editor-section-body">{children}</div>
	</details>;
}

type ProviderSourceTabId = "all" | "official" | "custom" | "local";
type ProviderSourceTab = { id: ProviderSourceTabId; labelKey: "provider.all" | "source.vendor" | "source.custom" | "source.local"; sources?: readonly string[] };
const PROVIDER_SOURCE_TABS: readonly ProviderSourceTab[] = [
	{ id: "all", labelKey: "provider.all", sources: undefined },
	{ id: "official", labelKey: "source.vendor", sources: [PROVIDER_GROUPS[0]] },
	{ id: "custom", labelKey: "source.custom", sources: [PROVIDER_GROUPS[1], PROVIDER_GROUPS[3]] },
	{ id: "local", labelKey: "source.local", sources: [PROVIDER_GROUPS[2]] },
];

/**
 * Providers alone: one access point per row (endpoint plus one API key, shared
 * by every model on it). Adding starts from a vendor directory (search + kind
 * sections); the editor asks for the key over the preset's endpoint and
 * allows saving before testing, including media-only connections. Models,
 * their capabilities and their prices belong to the provider itself.
 */
export type ProvidersSettingsProps = {
	relays: RelaySpec[];
	connectionUsage?: Record<string, string[]>;
	usdCnyRate: number;
	configError?: string;
	onSaveRelay: (relay: RelaySpec, testRequestIds?: string[]) => Promise<RelaySpec | undefined>;
	onPreviewBatch: (ids: string[]) => Promise<RelayBatchPreview>;
	onBatch: (ids: string[], operation: BatchOperation, token: string) => Promise<boolean>;
	onDeleteRelay: (relayId: string) => Promise<boolean>;
	onSetRelayEnabled: (relayId: string, enabled: boolean) => Promise<boolean>;
	onTest: (baseUrl: string, apiKey: string, modelId: string, timeoutSeconds: number, requestId?: string, protocol?: RelayProtocol, relay?: RelaySpec, draft?: boolean) => Promise<TestResult>;
	onCancelTest: (requestId: string) => Promise<unknown>;
	onDiscover: (baseUrl: string, apiKey: string, protocol?: RelayProtocol) => Promise<DiscoveredModel[]>;
	focusLocation?: SettingsLocation;
	onLockChange: (locked: boolean, pending: boolean) => void;
};

export const ProvidersSettingsContent = forwardRef<SettingsEditorHandle, ProvidersSettingsProps>(function ProvidersSettingsContent({ relays, connectionUsage = {}, usdCnyRate, configError, onPreviewBatch, onBatch, onSaveRelay, onDeleteRelay, onSetRelayEnabled, onTest, onCancelTest, onDiscover, focusLocation, onLockChange }, ref) {
	const { t, i18n, renderText } = useConnectionText();
	const language = i18n.resolvedLanguage === "en" ? "en" : "zh-CN";
	const locale = formatLocale(language);
	const joinNames = (names: string[]) => names.join(language === "en" ? ", " : "、");
	const presetName = (preset: ProviderPreset, lng?: "en" | "zh-CN") => {
		const id = preset.id;
		return id === "kimi" || id === "kimi-global" || id === "glm" || id === "bailian" || id === "siliconflow" || id === "modelscope" ? t(`presetNames.${id}`, { lng }) : preset.name;
	};
	const presetSearchNames = (preset: ProviderPreset) => `${presetName(preset, "en")} ${presetName(preset, "zh-CN")}`;
	const [syncingPrices, setSyncingPrices] = useState(false);
	const [query, setQuery] = useState("");
	const [listQuery, setListQuery] = useState("");
	const listSearchRef = useRef<HTMLInputElement>(null);
	const [sourceFilter, setSourceFilter] = useState<ProviderSourceTabId>("all");
	const [statusFilter, setStatusFilter] = useState<"all" | "enabled" | "disabled">("enabled");
	const [editorSections, setEditorSections] = useState(initialEditorSections);
	const setEditorSection = (id: ProviderEditorSectionId, open: boolean) => setEditorSections((previous) => ({ ...previous, [id]: open }));

	const metadata = useSettingsMetadata(relays);
	const [batch, setBatch] = useState(false);
	const [selected, setSelected] = useState<string[]>([]);
	const [batchAction, setBatchAction] = useState<BatchOperation>();
	useLayoutEffect(() => { setSelected([]); setBatchAction(undefined); }, [listQuery, sourceFilter, statusFilter]);
	const completedTests = useRef(new Set<string>());
	const matchedRelays = filterSettingsProviders(relays, listQuery);
	const currentSourceTab = PROVIDER_SOURCE_TABS.find((tab) => tab.id === sourceFilter)!;
	const sourceRelays = matchedRelays.filter((relay) => !currentSourceTab.sources || currentSourceTab.sources.includes(providerSourceKind(relay.baseUrl)));
	const shownRelays = sortSettingsProviders(sourceRelays.filter((relay) => statusFilter === "all" || relay.enabled === (statusFilter === "enabled")), "config", metadata.usage, true);
	const hasActiveProviderFilters = !!listQuery.trim() || statusFilter !== "all";
	const [notice, setNotice] = useState<ConnectionText>();
	const [reveal, setReveal] = useState(false);
	const [rowTestingRelayId, setRowTestingRelayId] = useState<string>();
	const [rowTestErrors, setRowTestErrors] = useState<Record<string, ConnectionText>>({});
	const [rowTestResults, setRowTestResults] = useState<Record<string, TestResult>>({});
	const rowTestRequest = useRef<string>();
	const [copyStatus, setCopyStatus] = useState<{ relayId: string; state: "copied" | "failed" }>();
	const copyFeedbackTimer = useRef<number>();
	const [providerModels, setProviderModels] = useState<ProviderModelDraft[]>([]);
	const [editingModelIndex, setEditingModelIndex] = useState<number | null>(null);
	const editingModel = editingModelIndex === null ? undefined : providerModels[editingModelIndex];
	const openModelConfig = (index: number) => setEditingModelIndex(index);
	const [priceSyncNotice, setPriceSyncNotice] = useState<{ matched: number; missing: number; stale: boolean }>();
	const originalEditorState = useRef<string>();
	const [discoveringModels, setDiscoveringModels] = useState(false);
	const [modelListNotice, setModelListNotice] = useState<ConnectionText>();
	const [testing, setTesting] = useState(false);
	const [probingEndpoint, setProbingEndpoint] = useState(false);
	const [endpointResult, setEndpointResult] = useState<TestResult>();
	const endpointProbeRequest = useRef(0);
	const [connectionTestError, setConnectionTestError] = useState<ConnectionText>();
	const [testResults, setTestResults] = useState<(TestResult & { modelId: string })[]>([]);
	const [discoveredModels, setDiscoveredModels] = useState<DiscoveredModel[]>([]);
	const testModels = useMemo(() => discoveredModels.map((model) => model.id), [discoveredModels]);
	const [testModel, setTestModel] = useState<string>();
	const [showTestModels, setShowTestModels] = useState(false);
	const [selectedTestModels, setSelectedTestModels] = useState<string[]>([]);
	const [testModelQuery, setTestModelQuery] = useState("");
	const [testBatch, setTestBatch] = useState<string[]>([]);
	const [completedTestModels, setCompletedTestModels] = useState<string[]>([]);
	const [testStopped, setTestStopped] = useState(false);
	const [runningTestModels, setRunningTestModels] = useState<string[]>([]);
	const [stoppedTestModels, setStoppedTestModels] = useState<string[]>([]);
	const [slowThreshold, setSlowThreshold] = useState(10);
	const [testSort, setTestSort] = useState<"latency" | "name">("latency");
	const testRequest = useRef(0);
	const modelDiscoveryRequest = useRef(0);
	const originalModelIds = useRef(new Set<string>());
	const activeTests = useRef(new Map<string, string>());
	const cancelActiveTest = () => {
		for (const requestId of activeTests.current.keys()) void onCancelTest(requestId).catch(() => {});
		activeTests.current.clear();
	};
	useEffect(() => () => { endpointProbeRequest.current += 1; testRequest.current += 1; modelDiscoveryRequest.current += 1; cancelActiveTest(); rowTestRequest.current = undefined; window.clearTimeout(copyFeedbackTimer.current); }, []);
	const resetConnectionTest = () => {
		setEditingModelIndex(null);
		endpointProbeRequest.current += 1;
		setProbingEndpoint(false); setEndpointResult(undefined);
		testRequest.current += 1;
		modelDiscoveryRequest.current += 1;
		cancelActiveTest();
		completedTests.current.clear();
		setTesting(false); setTestResults([]); setDiscoveredModels([]); setTestModel(undefined);
		setConnectionTestError(undefined);
		setDiscoveringModels(false);
		setShowTestModels(false); setSelectedTestModels([]); setTestModelQuery(""); setTestBatch([]);
		setCompletedTestModels([]); setTestStopped(false);
		setRunningTestModels([]); setStoppedTestModels([]);
	};
	const { draft, dirty, setDraft, pending, setPending, error, setError, removing, setRemoving, contentRef, closeDraft, mutate, rememberEditorTrigger } = useSettingsEditor<Draft, ConnectionMessage>({ ref, onLockChange, onClose: resetConnectionTest, isDirty: (current) => current.kind === "relay" && providerEditorSnapshot(current.relay, providerModels) !== originalEditorState.current });
	useSettingsListFocus(contentRef, !!draft);
	// Sync feedback belongs to the provider being edited; drop it when switching.
	const editingRelayId = draft?.kind === "relay" ? draft.relay.id : "";
	useEffect(() => { setPriceSyncNotice(undefined); }, [editingRelayId]);

	const excludedTestModels = draft?.kind === "relay" ? draft.relay.excludedModelIds ?? [] : [];
	const connectionPassed = testResults.some((item) => item.ok && !excludedTestModels.includes(item.modelId) && providerModels.some((entry) => entry.model.modelId.trim() === item.modelId));
	const selectableTestModels = testModels.filter((model) => !excludedTestModels.includes(model) && !testResults.some((item) => item.modelId === model && !item.ok));
	const allTestModelsSelected = selectableTestModels.length > 0 && selectableTestModels.length === selectedTestModels.length && selectableTestModels.every((model) => selectedTestModels.includes(model));
	const filteredTestModels = testModels.filter((model) => model.toLowerCase().includes(testModelQuery.trim().toLowerCase())).sort((a, b) => {
		const latency = (model: string) => { const tested = testResults.find((item) => item.modelId === model); return tested?.ok ? tested.latencyMs : Number.POSITIVE_INFINITY; };
		return (testSort === "latency" ? latency(a) - latency(b) : 0) || a.localeCompare(b);
	});

	const setModelExclusions = (models: string[], excluded: boolean) => {
		setDraft((current) => {
			if (!current || current.kind !== "relay") return current;
			const previous = current.relay.excludedModelIds ?? [];
			const excludedModelIds = excluded ? [...new Set([...previous, ...models])].sort() : previous.filter((model) => !models.includes(model));
			return { ...current, relay: { ...current.relay, excludedModelIds } };
		});
		setProviderModels((previous) => previous.map((entry) => models.includes(entry.model.modelId) ? { ...entry, model: { ...entry.model, enabled: !excluded } } : entry));
	};
	const updateModelIdExclusions = (previousId: string, nextId: string) => setDraft((current) => {
		if (!current || current.kind !== "relay") return current;
		const excludedModelIds = new Set(current.relay.excludedModelIds ?? []);
		if (previousId && previousId !== nextId && originalModelIds.current.has(previousId)) excludedModelIds.add(previousId);
		if (nextId && nextId !== previousId) excludedModelIds.delete(nextId);
		return { ...current, relay: { ...current.relay, excludedModelIds: [...excludedModelIds].sort() } };
	});

	const openPick = () => {
		rememberEditorTrigger();
		resetConnectionTest();
		setProviderModels([]); originalModelIds.current = new Set(); setModelListNotice(undefined);
		setNotice(undefined);
		setError(undefined); setReveal(false); setQuery("");
		setDraft({ kind: "pick" });
	};
	const openPickFromEmpty = () => {
		setBatch(false);
		setSelected([]);
		openPick();
	};
	// Toggling a row's switch is a list action: failures surface as `error`, and
	// the alert below is scrolled into view so the reason is actually seen.
	const toggleRelay = async (relayId: string, enabled: boolean) => {
		setNotice(undefined);
		setError(undefined);
		const ok = await onSetRelayEnabled(relayId, enabled);
		if (ok && statusFilter !== "all") requestAnimationFrame(() => contentRef.current?.querySelector<HTMLElement>(".settings-toolbar input")?.focus());
		if (!ok) contentRef.current?.querySelector<HTMLElement>(".provider-error")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
		return ok;
	};
	const openRelay = (relay?: RelaySpec, preset?: ProviderPreset) => {
		rememberEditorTrigger();
		resetConnectionTest();
		setNotice(undefined);
		setError(undefined); setReveal(false); setEditorSections(initialEditorSections);
		if (relay) {
			const configured = (relay.models ?? []).map((model) => ({ model: { ...model } }));
			const models = configured;
			originalEditorState.current = providerEditorSnapshot(relay, models);
			setProviderModels(models);
			originalModelIds.current = new Set(configured.map((entry) => entry.model.modelId));
			setDraft({ kind: "relay", relay: { ...relay }, isNew: false, preset: preset ?? matchPreset(relay.baseUrl) });
		} else if (preset) {
			setProviderModels([]); originalModelIds.current = new Set();
			const relay = { ...blankRelay(), name: presetName(preset), baseUrl: preset.baseUrl, protocol: preset.protocol ?? "openai" };
			originalEditorState.current = providerEditorSnapshot(relay, []);
			setDraft({ kind: "relay", relay, isNew: true, preset });
		} else {
			setProviderModels([]); originalModelIds.current = new Set();
			const relay = blankRelay();
			originalEditorState.current = providerEditorSnapshot(relay, []);
			setDraft({ kind: "relay", relay, isNew: true });
		}
		setModelListNotice(undefined);
	};
	const patchRelay = (value: Partial<RelaySpec>) => {
		if (value.baseUrl !== undefined || value.apiKey !== undefined || value.protocol !== undefined || value.timeoutSeconds !== undefined) resetConnectionTest();
		setDraft((current) => current && current.kind === "relay" ? { ...current, relay: { ...current.relay, ...value } } : current);
	};
	const testEndpointLatency = async () => {
		if (!draft || draft.kind !== "relay" || probingEndpoint) return;
		const { baseUrl, apiKey, protocol } = draft.relay;
		const request = ++endpointProbeRequest.current;
		setProbingEndpoint(true); setEndpointResult(undefined);
		try {
			const result = await probeRelayEndpoint(baseUrl, apiKey, protocol);
			if (request === endpointProbeRequest.current) setEndpointResult(result);
		} catch (cause) {
			if (request === endpointProbeRequest.current) setEndpointResult({ ok: false, latencyMs: 0, status: null, error: String(cause) });
		} finally {
			if (request === endpointProbeRequest.current) setProbingEndpoint(false);
		}
	};
	const focused = useRef<string>();
	useEffect(() => {
		if (!focusLocation?.relayId || focused.current === focusLocation.relayId) return;
		const relay = relays.find((item) => item.id === focusLocation.relayId);
		if (relay) { focused.current = relay.id; openRelay(relay); }
	}, [focusLocation, relays]);
	useLayoutEffect(() => {
		if (!focusLocation?.modelId || editingRelayId !== focusLocation.relayId) return;
		const row = [...(contentRef.current?.querySelectorAll<HTMLElement>("[data-model-id]") ?? [])].find((element) => element.dataset.modelId === focusLocation.modelId);
		row?.querySelector<HTMLInputElement>("input")?.focus();
		row?.scrollIntoView({ block: "center" });
	}, [editingRelayId, focusLocation?.relayId, focusLocation?.modelId]);

	const syncCatalogPrices = async () => {
		if (pending || testing || syncingPrices || !providerModels.length) return;
		setSyncingPrices(true); setPriceSyncNotice(undefined);
		try {
			await mutate(async () => {
				const { models: prices, stale } = await fetchPublicCatalog(true);
				const { entries, matched, missing } = syncModelPrices(providerModels, prices, usdCnyRate);
				setProviderModels(entries);
				setPriceSyncNotice({ matched: matched.length, missing: missing.length, stale });
				return true;
			});
		} finally { setSyncingPrices(false); }
	};

	const mergeDiscoveredModels = (models: DiscoveredModel[], relay: RelaySpec) => {
		const seen = new Set(providerModels.map((entry) => entry.model.modelId));
		const excluded = new Set(relay.excludedModelIds ?? []);
		const fresh = models.filter((model) => { const id = model.id.trim(); return id && !seen.has(id) && !excluded.has(id); });
		setProviderModels((previous) => {
			const merged = [...previous];
			const mergedIds = new Set(merged.map((entry) => entry.model.modelId));
			for (const discovered of fresh) {
				const modelId = discovered.id.trim();
				if (!modelId || mergedIds.has(modelId) || excluded.has(modelId)) continue;
				merged.push({ model: modelFromDiscovery(discovered) });
				mergedIds.add(modelId);
			}
			return merged;
		});
		setModelListNotice(message("provider.discovered", { total: models.length, added: fresh.length }));
	};

	const discoverProviderModels = async () => {
		if (draft?.kind !== "relay" || discoveringModels || pending) return;
		const current = draft;
		const request = ++modelDiscoveryRequest.current;
		setDiscoveringModels(true); setError(undefined); setModelListNotice(undefined);
		try {
			const models = await onDiscover(current.relay.baseUrl, current.relay.apiKey, current.relay.protocol);
			if (request !== modelDiscoveryRequest.current) return;
			if (!models.length) { setError(message("provider.noModels")); return; }
			setDiscoveredModels(models);
			mergeDiscoveredModels(models, current.relay);
		} catch (e) {
			if (request === modelDiscoveryRequest.current) setError(String(e));
		} finally {
			if (request === modelDiscoveryRequest.current) setDiscoveringModels(false);
		}
	};

	const patchProviderModel = (index: number, value: Partial<ProviderModel>) => {
		const current = providerModels[index];
		if (!current) return;
		if (value.modelId !== undefined) updateModelIdExclusions(current.model.modelId, value.modelId.trim());
		setProviderModels((previous) => previous.map((entry, row) => {
			if (row !== index) return entry;
			const model = { ...entry.model, ...value };
			if (value.contextWindow !== undefined && model.maxTokens > value.contextWindow) model.maxTokens = value.contextWindow;
			return { ...entry, model };
		}));
	};

	const removeProviderModel = (index: number) => {
		setEditingModelIndex((current) => current === null || current === index ? null : current > index ? current - 1 : current);
		setProviderModels((previous) => previous.filter((_, row) => row !== index));
	};

	// Connection tests are optional; stopping preserves completed results.
	const stopConnectionTest = () => {
		testRequest.current += 1;
		setStoppedTestModels([...activeTests.current.values()]);
		cancelActiveTest();
		setRunningTestModels([]);
		setTesting(false); setTestStopped(true);
	};
	const testRelay = async (selected?: string[], all = false) => {
		if (!draft || draft.kind !== "relay" || testing) return;
		const relay = draft.relay;
		const request = ++testRequest.current;
		setTesting(true); setTestStopped(false); setError(undefined); setConnectionTestError(undefined); setCompletedTestModels([]);
		setRunningTestModels([]); setStoppedTestModels([]);
		if (all) setShowTestModels(true);
		try {
			const models = discoveredModels.length && !all ? discoveredModels : await onDiscover(relay.baseUrl, relay.apiKey, relay.protocol);
			if (request !== testRequest.current) return;
			if (!models.length) { setConnectionTestError(message("provider.noTestModels")); return; }
			setDiscoveredModels(models);
			mergeDiscoveredModels(models, relay);
			const available = models.filter((model) => !excludedTestModels.includes(model.id));
			const preferred = testModel && available.some((m) => m.id === testModel) ? testModel : available[0]?.id;
			const batch = all ? available.map((m) => m.id) : selected ? available.filter((m) => selected.includes(m.id)).map((m) => m.id) : [preferred].filter((id): id is string => !!id);
			if (!batch.length) { setConnectionTestError(message("provider.chooseModel")); return; }
			setTestBatch(batch);
			await testModelsConcurrently(batch, {
				concurrency: 5,
				isCancelled: () => request !== testRequest.current,
				onStart: (model, requestId) => {
					activeTests.current.set(requestId, model);
					setTestModel(model);
					setRunningTestModels((previous) => [...previous, model]);
				},
				test: async (model, requestId) => {
					try { const result = await onTest(relay.baseUrl, relay.apiKey, model, relay.timeoutSeconds, requestId, relay.protocol, relay, true); if (request === testRequest.current) completedTests.current.add(requestId); return result; }
					finally {
						activeTests.current.delete(requestId);
						if (request === testRequest.current) setRunningTestModels((previous) => previous.filter((item) => item !== model));
					}
				},
				onResult: (model, tested) => {
					setTestModel(model);
					setTestResults((previous) => [...previous.filter((item) => item.modelId !== model), { ...tested, modelId: model }]);
					setCompletedTestModels((previous) => [...previous, model]);
					if (!tested.ok) setShowTestModels(true);
				},
			});
		} catch (e) {
			if (request === testRequest.current) setConnectionTestError(String(e));
		} finally {
			if (request === testRequest.current) setTesting(false);
		}
	};

	// One model of this relay, tested exactly like the batch run so its result
	// lands in the same list the speed panel reads.
	const testProviderModel = async (modelId: string) => {
		if (!draft || draft.kind !== "relay" || testing) return;
		const relay = draft.relay;
		const requestId = crypto.randomUUID();
		activeTests.current.set(requestId, modelId);
		setRunningTestModels((previous) => [...previous, modelId]);
		setTestModel(modelId);
		const started = Date.now();
		try {
			const result = await onTest(relay.baseUrl, relay.apiKey, modelId, relay.timeoutSeconds, requestId, relay.protocol, relay, true);
			if (activeTests.current.has(requestId)) { completedTests.current.add(requestId); setTestResults((previous) => [...previous.filter((item) => item.modelId !== modelId), { ...result, modelId }]); }
		} catch (cause) {
			if (activeTests.current.has(requestId)) setTestResults((previous) => [...previous.filter((item) => item.modelId !== modelId), { ok: false, latencyMs: Date.now() - started, status: null, error: String(cause), modelId }]);
		} finally {
			activeTests.current.delete(requestId);
			setRunningTestModels((previous) => previous.filter((item) => item !== modelId));
		}
	};
	const stopProviderModelTest = (modelId: string) => {
		for (const [requestId, model] of activeTests.current) if (model === modelId) {
			activeTests.current.delete(requestId);
			void onCancelTest(requestId).catch(() => {});
		}
		setRunningTestModels((previous) => previous.filter((item) => item !== modelId));
	};
	/** Status plus action for a model row; the cell stays one line, while a failure reason gets its own full-width line below. */
	const providerModelTest = (entry: ProviderModelDraft, relay: RelaySpec, preset?: ProviderPreset) => {
		const modelId = entry.model.modelId.trim();
		const running = runningTestModels.includes(modelId) || testBatch.includes(modelId) && testing && !completedTestModels.includes(modelId);
		const tested = testResults.find((item) => item.modelId === modelId);
		const text = running ? t("provider.testing") : tested ? `${tested.ok ? t("provider.success") : t("provider.failure")} · ${tested.latencyMs} ms${!tested.ok && tested.status ? ` · HTTP ${tested.status}` : ""}${tested.error ? ` · ${tested.error}` : ""}` : "";
		return <>
			<div className="provider-model-test">
				{tested && <span className={`test-result ${running ? "muted" : tested.ok ? "ok" : "bad"}`} role="status" title={`${modelId} · ${text}`}>{text}</span>}
				{running
					? <Button type="button" variant="secondary" size="compact" onClick={() => stopProviderModelTest(modelId)}>{t("provider.stop")}</Button>
					: <Button type="button" variant="secondary" size="compact" disabled={pending || !modelId || !relay.baseUrl.trim() || (!relay.apiKey && !preset?.keyOptional)} onClick={() => void testProviderModel(modelId)}>{t("provider.test")}</Button>}
			</div>
			{tested && !tested.ok && tested.error && <div className={`test-result provider-model-test-error ${running ? "muted" : "bad"}`} aria-hidden="true">{renderMessage(tested.error)}</div>}
		</>;
	};

	const submitRelay = async (event: FormEvent) => {
		event.preventDefault();
		if (!draft || draft.kind !== "relay" || pending || testing) return;
		if (providerModels.some((entry) => entry.contextWindowText !== undefined && parseContextWindow(entry.contextWindowText) === undefined)) { setError(message("provider.invalidContext")); return; }
		const models = providerModels.map(resolvedProviderModel);
		const relay = draft.relay;
		if (!relay.name.trim()) { setError(message("provider.nameRequired")); return; }
		if (relay.priceMultiplier !== undefined && (!Number.isFinite(relay.priceMultiplier) || relay.priceMultiplier < 0)) { setError(message("provider.invalidMultiplier")); return; }
		if (!/^https?:\/\//i.test(relay.baseUrl.trim())) { setError(message("provider.invalidUrl")); return; }
		if (relays.some((item) => item.id !== relay.id && item.name.trim().toLowerCase() === relay.name.trim().toLowerCase())) { setError(message("provider.duplicateName")); return; }
		const modelError = models.length ? validateModels(models.map((entry) => entry.model)) : undefined;
		if (modelError) { setError(message(`validation.${modelError}`)); return; }
		setPending(true); setError(undefined);
		try {
			const saved = await onSaveRelay({ ...relay, excludedModelIds: [], unassignedModels: [], models: models.map((entry) => providerModel(entry.model)) }, [...completedTests.current]);
			if (saved) {
				setNotice(message("provider.saved", { name: saved.name, count: models.length }));

				setDraft(undefined);
			} else {
				setError(message("provider.saveFailed"));
			}
		} finally { setPending(false); }
	};

	// Count the models configured on each provider.
	const relayModelCount = (relayId: string) => relays.find((relay) => relay.id === relayId)?.models?.length ?? 0;
	const relayTestModels = useMemo(() => new Map(relays.flatMap((relay) => relay.models?.[0] ? [[relay.id, relay.models[0].modelId] as const] : [])), [relays]);
	const testRelayFromRow = async (relay: RelaySpec) => {
		if (rowTestingRelayId || pending || batch) return;
		const requestId = crypto.randomUUID();
		rowTestRequest.current = requestId;
		setRowTestingRelayId(relay.id);
		setRowTestErrors((previous) => { const next = { ...previous }; delete next[relay.id]; return next; });
		setRowTestResults((previous) => { const next = { ...previous }; delete next[relay.id]; return next; });
		try {
			const excluded = new Set(relay.excludedModelIds ?? []);
			const discovered = relayTestModels.has(relay.id) ? undefined : await onDiscover(relay.baseUrl, relay.apiKey, relay.protocol);
			if (rowTestRequest.current !== requestId) return;
			const modelId = relayTestModels.get(relay.id) ?? discovered?.map((model) => model.id.trim()).find((id) => id && !excluded.has(id));
			if (!modelId) { setRowTestErrors((previous) => ({ ...previous, [relay.id]: message("provider.noRunnableModels") })); return; }
			activeTests.current.set(requestId, modelId);
			const result = await onTest(relay.baseUrl, relay.apiKey, modelId, relay.timeoutSeconds, requestId, relay.protocol, relay, false);
			if (rowTestRequest.current === requestId) setRowTestResults((previous) => ({ ...previous, [relay.id]: result }));
		} catch (cause) {
			if (rowTestRequest.current === requestId) setRowTestErrors((previous) => ({ ...previous, [relay.id]: String(cause) }));
		} finally {
			activeTests.current.delete(requestId);
			if (rowTestRequest.current === requestId) {
				rowTestRequest.current = undefined;
				setRowTestingRelayId((current) => current === relay.id ? undefined : current);
			}
		}
	};
	const copyRelayKey = async (relay: RelaySpec) => {
		try {
			await navigator.clipboard.writeText(relay.apiKey);
			setCopyStatus({ relayId: relay.id, state: "copied" });
		} catch {
			setCopyStatus({ relayId: relay.id, state: "failed" });
		}
		window.clearTimeout(copyFeedbackTimer.current);
		copyFeedbackTimer.current = window.setTimeout(() => setCopyStatus((current) => current?.relayId === relay.id ? undefined : current), 2000);
	};

	const batchImpact = providerBatchImpact(relays, selected);
	return <div ref={contentRef} className={`settings-editor providers-settings ${draft ? "is-editing" : ""}`}>
		{draft?.kind === "pick" ? (
			<div className="provider-sheet">
				<div className="dialog-heading provider-sheet-head">
					<h2 id="providers-title">{relays.length ? t("provider.addProvider") : t("provider.addFirst")}</h2>
					<span className="provider-sheet-search"><Icon name="search" size={15} /><Input appearance="plain" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("provider.searchPlaceholder")} aria-label={t("provider.search")} autoFocus /></span>
					<IconButton type="button"  onClick={closeDraft} aria-label={t("provider.back")}><Icon name="close" /></IconButton>
				</div>
				<div className="provider-sheet-body">
					{PRESET_KINDS.map(({ kind }) => {
						const list = filterPresets(query, presetSearchNames).filter((preset) => preset.kind === kind);
						if (!list.length) return null;
						return <section key={kind}>
							<h3 className="preset-kind-title">{t(`presetTitles.${kind}`)}<span>{t(`presetHints.${kind}`)}</span></h3>
							<div className="preset-grid">
								{list.map((preset) => {
									const addedPreset = relays.some((relay) => matchPreset(relay.baseUrl)?.id === preset.id);
									return <button key={preset.id} type="button" className="preset-tile" onClick={() => openRelay(undefined, preset)}>
										<ProviderIcon id={preset.id} name={preset.name} size={18} />
										<span className="preset-tile-name">{presetName(preset)}</span>
										{addedPreset && <span className="preset-tile-added">{t("provider.added")}</span>}
									</button>;
								})}
							</div>
						</section>;
					})}
					{filterPresets(query, presetSearchNames).length === 0 && <p className="family-empty">{t("provider.unknownPreset", { query: query.trim() })}</p>}
					<button type="button" className="preset-custom" onClick={() => openRelay()}>
						<Icon name="plus" size={14} />
						<span>{t("provider.customProvider")}</span>
						<small>{t("provider.customHint")}</small>
					</button>
				</div>
			</div>
		) : draft?.kind === "relay" ? (
			(() => {
				const relay = draft.relay;
				const preset = draft.preset;
				const site = preset?.website;
				const savedKey = draft.isNew ? undefined : relays.find((item) => item.id === relay.id)?.apiKey;
				const priceCurrencies = [...new Set(providerModels.map(({ model }) => model.currency))];
				return <form className="preset-editor" onInvalidCapture={(event) => {
					const section = (event.target as HTMLElement).closest<HTMLElement>(".provider-editor-section")?.dataset.section as ProviderEditorSectionId | undefined;
					if (section) {
						setEditorSection(section, true);
						const field = event.target as HTMLElement;
						requestAnimationFrame(() => field.focus());
					}
				}} onSubmit={(event) => void submitRelay(event)}>
					<div className="provider-editor-scroll">
						<div className="editor-head">
							<ProviderIcon id={preset?.id ?? ""} name={relay.name} size={20} />
							<h2 id="providers-title">{draft.isNew ? (preset ? presetName(preset) : t("provider.customProvider")) : relay.name}</h2>
							<span className="grow" />
							{site && <button type="button" className="editor-site" onClick={() => openLink(site)} title={site}>{hostOf(site)} ↗</button>}
							<IconButton type="button"  onClick={closeDraft} disabled={pending} aria-label={t("provider.back")}><Icon name="close" /></IconButton>
						</div>
						<div className="provider-editor-toolbar">
							<Button type="button" variant="ghost" size="compact" onClick={() => setEditorSections({ connection: true, models: true, pricing: true, advanced: true })}>{t("provider.expand")}</Button>
							<Button type="button" variant="ghost" size="compact" onClick={() => setEditorSections({ connection: false, models: false, pricing: false, advanced: false })}>{t("provider.collapse")}</Button>
						</div>
						{!!connectionUsage[relay.id]?.length && <p className="muted">{t("provider.shared", { services: joinNames(connectionUsage[relay.id]) })}</p>}
						<ProviderEditorSection id="connection" title={t("provider.connection")} status={`${RELAY_PROTOCOLS.find((protocol) => protocol.id === (relay.protocol ?? "openai"))?.label} · ${relay.baseUrl || t("provider.noEndpoint")}`} open={editorSections.connection} onToggle={(open) => setEditorSection("connection", open)}>
							<div className="editor-field">
								<label htmlFor="relay-name">{t("provider.name")}</label>
								<div className="editor-control">
									<Input id="relay-name" required maxLength={32} placeholder={t("provider.namePlaceholder")} value={relay.name} onChange={(event) => patchRelay({ name: event.target.value })} disabled={pending} />
								</div>
							</div>
							<div className="editor-field">
								<label htmlFor="relay-protocol">{t("provider.protocol")}</label>
								<div className="editor-control">
									<Select id="relay-protocol" required value={relay.protocol ?? "openai"} onChange={(event) => patchRelay({ protocol: event.target.value as RelayProtocol })} disabled={pending}>
										{RELAY_PROTOCOLS.map((protocol) => <option key={protocol.id} value={protocol.id}>{protocol.label}</option>)}
									</Select>
									<small>{t("provider.protocolHint", { hint: t(`protocolHints.${relay.protocol ?? "openai"}`) })}</small>
								</div>
							</div>
							<div className="editor-field">
								<label htmlFor="relay-key">{t("provider.apiKey")}</label>
								<div className="editor-control">
									<span className="editor-key-row">
										<Input id="relay-key" type={reveal ? "text" : "password"} autoComplete="off" placeholder={draft.isNew ? (preset?.keyOptional ? t("provider.optionalKey") : t("provider.pasteKey")) : t("provider.keepKey")} value={relay.apiKey} onChange={(event) => patchRelay({ apiKey: event.target.value })} disabled={pending} />
										<Tooltip text={reveal ? t("provider.hideKey") : t("provider.showKey")}>
											<IconButton type="button" variant="ghost" size="compact" aria-label={reveal ? t("provider.hideKey") : t("provider.showKey")} aria-controls="relay-key" aria-pressed={reveal} onClick={() => setReveal((value) => !value)} disabled={pending}><Icon name={reveal ? "eye-off" : "eye"} /></IconButton>
										</Tooltip>
									</span>
									<small>{savedKey ? t("provider.keyStoredFingerprint", { fingerprint: keyHint(savedKey) }) : t("provider.keyStored")}</small>
									{preset?.keysUrl && <Button type="button" variant="ghost" size="compact" className="editor-key-link" onClick={() => openLink(preset.keysUrl)}>{t("provider.getKey")}</Button>}
								</div>
							</div>
							<div className="editor-field">
								<label htmlFor="relay-base">{t("provider.endpoint")}</label>
								<div className="editor-control">
									<Input id="relay-base" required placeholder={relay.protocol === "anthropic" ? "https://api.anthropic.com/v1" : relay.protocol === "google-genai" ? "https://generativelanguage.googleapis.com/v1beta" : relay.protocol === "vertex" ? "https://{region}-aiplatform.googleapis.com/v1/projects/{project}/locations/{region}" : relay.protocol === "openai-responses" ? "https://api.openai.com/v1" : "https://api.example.com/v1"} value={relay.baseUrl} onChange={(event) => patchRelay({ baseUrl: event.target.value })} disabled={pending} />
									<div className="provider-connection-check">
										<Button type="button" variant="secondary" title={t("provider.probeHint")} onClick={() => void testEndpointLatency()} disabled={pending || probingEndpoint || !relay.baseUrl.trim()}>{probingEndpoint ? t("provider.probing") : t("provider.latency")}</Button>
										{endpointResult && <span className={`test-result provider-endpoint-result ${endpointResult.ok ? "ok" : "bad"}`} role="status">{endpointResult.ok ? t("provider.latencyResult", { latency: endpointResult.latencyMs, status: t(relay.apiKey.trim() ? "provider.keyValid" : "provider.reachable") }) : `✗ ${endpointResult.status ? `${endpointResult.status} · ` : ""}${endpointResult.error ?? t("provider.connectionFailed")}`}</span>}
									</div>
									<small>{relay.protocol === "anthropic" ? t("provider.anthropicHint") : relay.protocol === "google-genai" ? t("provider.googleHint") : relay.protocol === "vertex" ? t("provider.vertexHint") : t("provider.openaiHint")}</small>
								</div>
							</div>

						</ProviderEditorSection>
						<ProviderEditorSection id="models" title={t("provider.models")} status={`${t("provider.modelCount", { count: providerModels.length })}${relay.excludedModelIds?.length ? t("provider.excludedCount", { count: relay.excludedModelIds.length }) : ""}`} open={editorSections.models} onToggle={(open) => setEditorSection("models", open)}>
							<div className="provider-model-editor">
								<div className="provider-model-editor-heading">
									<small className="muted">{t("provider.testCost")}{draft.isNew && !connectionPassed ? t("provider.saveBeforeTest") : ""}</small>
									<div className="provider-section-actions">
										<Button type="button" variant="secondary" size="compact" onClick={() => void testRelay(undefined, true)} disabled={pending || testing || !relay.baseUrl || (!relay.apiKey && !preset?.keyOptional)}>{t("provider.testAll")}</Button>
										<Button type="button" variant="secondary" size="compact" disabled={pending || testing || discoveringModels || !relay.baseUrl || (!relay.apiKey && !preset?.keyOptional)} onClick={() => void discoverProviderModels()}><Icon name="refresh" size={14} />{discoveringModels ? t("provider.fetching") : t("provider.fetchModels")}</Button>
									</div>
								</div>
								{testing && <span className="test-result" role="status">{runningTestModels.length ? t("provider.runningTests", { running: runningTestModels.length, completed: completedTestModels.length, total: testBatch.length }) : t("provider.fetchingModels")}</span>}
								{testStopped && <span className="test-result" role="status">{t("provider.stoppedNotice")}</span>}
								{connectionTestError && <span className="test-result bad" role="alert">{t("provider.modelTestError", { error: renderText(connectionTestError)! })}</span>}
								<div className="provider-model-table">
									<div className="provider-model-editor-columns" aria-hidden="true"><span>{t("provider.modelColumn")}</span><span>{t("provider.context")}</span><span>{t("provider.alias")}</span><span>{t("provider.test")}</span><span>{t("provider.enabled")}</span><span>{t("provider.configure")}</span><span>{t("provider.delete")}</span></div>
								{providerModels.map((entry, index) => <div className="provider-model-editor-row" data-model-id={entry.model.modelId} key={index}>
									<div className="provider-model-id-cell">
										<Input aria-label={t("provider.modelIdLabel", { index: index + 1 })} value={entry.model.modelId} maxLength={256} placeholder={t("provider.modelId")} onChange={(event) => patchProviderModel(index, { modelId: event.target.value })} disabled={pending || testing} />
										<div className="provider-model-meta">{([["vision", t("provider.vision")], ["reasoning", t("provider.reasoning")], ["tools", t("provider.tools")]] as const).map(([key, label]) => (entry.model[key] ?? true) && <span className="provider-model-capability-badge" key={key}>{label}</span>)}</div>
									</div>
									<Input aria-label={t("provider.modelContext", { index: index + 1 })} title={t("provider.contextHint")} type="text" required pattern={"\\s*(?:\\d+(?:\\.\\d+)?|\\.\\d+)\\s*[kKmM]?\\s*"} placeholder="128k / 1M" value={entry.contextWindowText ?? formatContextWindow(entry.model.contextWindow)} onChange={(event) => {
										const text = event.target.value;
										setProviderModels((previous) => previous.map((item, row) => row === index ? { ...item, contextWindowText: text } : item));
									}} onBlur={() => setProviderModels((previous) => previous.map((item, row) => row === index ? resolvedProviderModel(item) : item))} disabled={pending || testing} />
									<Input aria-label={t("provider.modelAlias", { index: index + 1 })} value={entry.model.alias} maxLength={64} placeholder={t("provider.optional")} onChange={(event) => patchProviderModel(index, { alias: event.target.value })} disabled={pending || testing} />
									{providerModelTest(entry, relay, preset)}
									<label className="switch"><input type="checkbox" aria-label={t("provider.enableModel", { model: entry.model.modelId })} checked={entry.model.enabled !== false} disabled={pending || testing} onChange={(event) => patchProviderModel(index, { enabled: event.target.checked } as Partial<ProviderModel>)} /><span className="slider" /></label>
									<IconButton title={t("provider.advancedModel")} aria-label={t("provider.configureModel", { model: entry.model.modelId })} variant="ghost" size="compact" onClick={() => openModelConfig(index)} disabled={pending || testing}><Icon name="sliders" size={14} /></IconButton>
									<IconButton type="button" variant="ghost" size="compact" aria-label={t("provider.deleteModel", { index: index + 1 })} title={t("provider.removeModel")} onClick={() => removeProviderModel(index)} disabled={pending || testing}><Icon name="trash" size={14} /></IconButton>
									</div>)}
									</div>
									{modelListNotice && <small className="provider-model-list-notice" role="status">{renderText(modelListNotice)}</small>}
								<Button type="button" variant="ghost" size="compact" className="provider-model-add" disabled={pending || testing} onClick={() => setProviderModels((previous) => [...previous, { model: blankModel() }])}><Icon name="plus" size={14} />{t("provider.addModel")}</Button>
							</div>
							{!!relay.excludedModelIds?.length && <div className="connection-exclusions"><span>{t("provider.excludedNotice", { count: relay.excludedModelIds.length })}</span><Button type="button" variant="ghost" size="compact" disabled={pending || testing} onClick={() => setModelExclusions(relay.excludedModelIds ?? [], false)}>{t("provider.restoreAll")}</Button><details><summary>{t("provider.excludedList")}</summary>{relay.excludedModelIds.map((model) => <div key={model}><span>{model}</span><Button type="button" variant="ghost" size="compact" disabled={pending || testing} onClick={() => setModelExclusions([model], false)}>{t("provider.restore")}</Button></div>)}</details></div>}
							{showTestModels && <section className="connection-models" aria-label={t("provider.selectTest")}>
								<div className="connection-models-heading">
									<strong>{t("provider.connectionSpeed")}</strong>
									<span className="muted">{t("provider.selectedTests", { selected: selectedTestModels.length, total: testModels.length })}</span>
								<Button type="button" variant="ghost" size="compact" disabled={pending || testing || !selectableTestModels.length} onClick={() => setSelectedTestModels(allTestModelsSelected ? [] : [...selectableTestModels])}>{allTestModelsSelected ? t("provider.deselect") : t("provider.selectAll")}</Button>
								</div>
								<div className="connection-models-actions connection-speed-controls">
									<label>{t("provider.slowThreshold")}<Input type="number" min={1} max={600} value={slowThreshold} onChange={(event) => setSlowThreshold(Math.max(1, Math.min(600, Number(event.target.value) || 1)))} /></label>
									<Button type="button" variant="ghost" size="compact" disabled={pending || testing || !slowOrFailedModels(testResults, slowThreshold * 1000).some((model) => !excludedTestModels.includes(model))} onClick={() => setModelExclusions(slowOrFailedModels(testResults, slowThreshold * 1000), true)}>{t("provider.excludeSlow")}</Button>
									<Select aria-label={t("provider.sortTests")} value={testSort} onChange={(event) => setTestSort(event.target.value as "latency" | "name")}><option value="latency">{t("provider.byLatency")}</option><option value="name">{t("provider.byName")}</option></Select>
								</div>
								{testModels.length > 10 && <Input type="search" aria-label={t("provider.searchTests")} placeholder={t("provider.searchModels")} value={testModelQuery} onChange={(event) => setTestModelQuery(event.target.value)} />}
								<div className="connection-models-list">
									{filteredTestModels.map((model) => {
										const tested = testResults.find((item) => item.modelId === model);
										const waiting = testing && testBatch.includes(model) && !completedTestModels.includes(model);
										const stopped = stoppedTestModels.includes(model);
										const status = waiting ? runningTestModels.includes(model) ? t("provider.testing") : t("provider.waiting") : stopped ? t("provider.stopped") : tested ? `${tested.ok ? t("provider.success") : t("provider.failure")} · ${tested.latencyMs} ms${!tested.ok && tested.status ? ` · HTTP ${tested.status}` : ""}${tested.error ? ` · ${tested.error}` : ""}` : t("provider.untested");
										return <div className="connection-model" key={model}>
											<label><input type="checkbox" checked={selectedTestModels.includes(model)} disabled={pending || testing} onChange={(event) => setSelectedTestModels((previous) => event.target.checked ? [...previous, model] : previous.filter((item) => item !== model))} /><span>{model}{excludedTestModels.includes(model) ? t("provider.excludedSuffix") : ""}</span></label>
											<span className={`test-result ${waiting || stopped ? "muted" : tested ? tested.ok ? "ok" : "bad" : "muted"}`}>{status}</span>
											<Button type="button" variant="ghost" size="compact" disabled={pending || testing} onClick={() => setModelExclusions([model], !excludedTestModels.includes(model))}>{excludedTestModels.includes(model) ? t("provider.restore") : t("provider.exclude")}</Button>
										</div>;
									})}
									{!filteredTestModels.length && <p className="muted">{t("provider.noMatch")}</p>}
								</div>
								<div className="connection-models-actions">
									<Button type="button" variant="ghost" disabled={pending || testing || !selectedTestModels.length} onClick={() => void testRelay(selectedTestModels)}>{t("provider.testSelected", { count: selectedTestModels.length })}</Button>
									<Button type="button" variant="ghost" disabled={pending || testing || !selectedTestModels.some((model) => !excludedTestModels.includes(model))} onClick={() => setModelExclusions(selectedTestModels, true)}>{t("provider.excludeSelected")}</Button>
									{testing && <Button type="button" variant="ghost" onClick={stopConnectionTest}>{t("provider.stopTests")}</Button>}
									{testBatch.length > 1 && <span className="muted" role="status">{t("provider.roundProgress", { completed: completedTestModels.length, total: testBatch.length, passed: testResults.filter((item) => completedTestModels.includes(item.modelId) && item.ok).length })}</span>}
								</div>
								<small className="muted">{t("provider.selectHint")}</small>
							</section>}
						</ProviderEditorSection>
						<ProviderEditorSection id="pricing" title={t("provider.pricing")} status={`${relay.priceMultiplier === undefined ? t("provider.noMultiplier") : t("provider.multiplierValue", { value: relay.priceMultiplier })} · ${t("provider.modelCount", { count: providerModels.length })}`} open={editorSections.pricing} onToggle={(open) => setEditorSection("pricing", open)}>
							<div className="provider-price-toolbar">
								<div className="provider-price-multiplier">
									<label htmlFor="relay-price-multiplier">{t("provider.multiplier")}</label>
									<Input id="relay-price-multiplier" type="number" min={0} step="any" placeholder={t("provider.defaultOne")} value={relay.priceMultiplier ?? ""} onChange={(event) => patchRelay({ priceMultiplier: event.target.value === "" ? undefined : Number(event.target.value) })} disabled={pending} aria-describedby="relay-price-multiplier-hint" />
								</div>
								<Button type="button" variant="secondary" size="compact" onClick={() => void syncCatalogPrices()} disabled={pending || testing || syncingPrices || !providerModels.length}>{syncingPrices ? t("provider.syncing") : t("provider.syncPrices")}</Button>
							</div>
							<p className="provider-price-note" id="relay-price-multiplier-hint">{t("provider.multiplierHint")}</p>
							{priceSyncNotice && <small className="provider-price-sync-notice" role="status">{priceSyncNotice.matched ? t("provider.synced", { count: priceSyncNotice.matched, skipped: priceSyncNotice.missing ? t("provider.skippedPrices", { count: priceSyncNotice.missing }) : "", cached: priceSyncNotice.stale ? t("provider.cachedPrices") : "" }) : t("provider.unmatchedPrices", { cached: priceSyncNotice.stale ? t("provider.cachedPrices") : "" })}</small>}
							{providerModels.length > 0 ? priceCurrencies.map((currency) => <div className="provider-price-table-wrap" key={currency}><table className="provider-price-table"><caption><span>{t("provider.pricePreview")}</span><span>{t("provider.perMillion", { currency })}</span></caption><thead><tr><th>{t("provider.models")}</th><th>{t("provider.input")}</th><th>{t("provider.output")}</th><th>{t("provider.cache")}</th></tr></thead><tbody>{providerModels.filter(({ model }) => model.currency === currency).map(({ model }, index) => {
								const multiplier = relay.priceMultiplier ?? 1;
								const hasPrice = [model.inputCost, model.outputCost, model.cacheWriteCost, model.cacheReadCost].some((value) => value > 0);
								const price = (value: number) => hasPrice ? (value * multiplier).toLocaleString(locale, { maximumFractionDigits: 4 }) : "—";
								return <tr key={`${model.modelId}:${index}`}><th scope="row" title={model.modelId}>{model.alias || model.modelId || t("provider.unnamedModel")}{!hasPrice && <small className="provider-price-missing">{t("provider.unconfigured")}</small>}</th><td>{price(model.inputCost)}</td><td>{price(model.outputCost)}</td><td>{price(model.cacheWriteCost)} / {price(model.cacheReadCost)}</td></tr>;
							})}</tbody></table></div>) : <p className="family-empty">{t("provider.noPrices")}</p>}
							<details className="provider-price-help">
								<summary>{t("provider.billingHelp")}</summary>
								<p>{t("provider.priceFormula")}</p>
								<p>{t("provider.priceHelp")}</p>
							</details>
						</ProviderEditorSection>
						<ProviderEditorSection id="advanced" title={t("provider.advanced")} status={[relay.billingAccountId ? t("provider.accountSet") : "", t("provider.timeoutValue", { seconds: relay.timeoutSeconds })].filter(Boolean).join(" · ")} open={editorSections.advanced} onToggle={(open) => setEditorSection("advanced", open)}>
							<div className="editor-field">
								<label htmlFor="relay-account">{t("provider.account")}</label>
								<div className="editor-control">
									<Input id="relay-account" maxLength={128} placeholder={t("provider.accountPlaceholder")} value={relay.billingAccountId} onChange={(event) => patchRelay({ billingAccountId: event.target.value })} disabled={pending} />
									<small>{t("provider.accountHint")}</small>
								</div>
							</div>
							<div className="editor-field">
								<label htmlFor="relay-timeout">{t("provider.timeout")}</label>
								<div className="editor-control">
									<Input id="relay-timeout" type="number" min={5} max={600} value={relay.timeoutSeconds} onChange={(event) => patchRelay({ timeoutSeconds: Number(event.target.value) })} disabled={pending} />
									<small>{t("provider.timeoutHint")}</small>
								</div>
							</div>
						</ProviderEditorSection>
						{(configError || error) && <p className="form-error" role="alert">{configError || renderText(error)}</p>}
					</div>
					<div className="dialog-actions editor-actions">
						{!draft.isNew && <Button type="button" variant="danger" title={connectionUsage[relay.id]?.length ? t("provider.unlinkFirst") : undefined} onClick={() => setRemoving({ title: message("provider.deleteProvider"), description: message("provider.deleteDescription", { name: relay.name }), action: async () => { const ok = await onDeleteRelay(relay.id); if (ok) setDraft(undefined); return ok; } })} disabled={pending || !!connectionUsage[relay.id]?.length}>{t("provider.delete")}</Button>}
						{dirty && <span className="provider-editor-dirty" role="status">{t("provider.dirty")}</span>}
						<span className="grow" />
						<Button type="button" variant="secondary" onClick={closeDraft} disabled={pending}>{t("provider.cancel")}</Button>
						<Button type="submit" variant="primary" size="primary" disabled={pending || testing}>{pending ? t("provider.saving") : draft.isNew ? t("provider.add") : t("provider.save")}</Button>
					</div>
				</form>;
			})()
		) : (
			<>
				<h2 id="providers-title">{t("provider.title")}</h2>
				{notice && <div className="family-added-hint" role="status">{renderText(notice)}</div>}
				<div className="settings-toolbar providers-toolbar" role="group" aria-label={t("provider.filters")}>
					<div className="providers-toolbar-filters">
						<div className="provider-search">
							<Icon name="search" size={14} />
							<Input ref={listSearchRef} className="provider-search-input" aria-label={t("provider.searchConfigured")} placeholder={t("provider.filterPlaceholder")} value={listQuery} onChange={(event) => setListQuery(event.target.value)} />
							{listQuery && <IconButton className="provider-search-clear" variant="ghost" size="compact" aria-label={t("provider.clearSearch")} onClick={() => { setListQuery(""); listSearchRef.current?.focus(); }}><Icon name="close" size={12} /></IconButton>}
						</div>
						<Select className="provider-source-select" aria-label={t("provider.source")} aria-controls="provider-list" value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value as ProviderSourceTabId)}>
							{PROVIDER_SOURCE_TABS.map((tab) => {
								const count = tab.sources ? matchedRelays.filter((relay) => tab.sources!.includes(providerSourceKind(relay.baseUrl))).length : matchedRelays.length;
								return <option key={tab.id} value={tab.id}>{t(tab.labelKey)} ({count})</option>;
							})}
						</Select>
						<div className="settings-filter-group provider-status-group" role="group" aria-label={t("provider.status")}>{([ ["enabled", t("provider.enabled")], ["disabled", t("provider.disabled")] ] as const).map(([value, label]) => <Button key={value} className="provider-status-filter" variant="ghost" aria-pressed={statusFilter === value} onClick={() => setStatusFilter((current) => current === value ? "all" : value)}>{label} <span className="provider-filter-count">{sourceRelays.filter((relay) => relay.enabled === (value === "enabled")).length}</span></Button>)}</div>
					</div>
					<div className="settings-toolbar-extras">
						<Button variant="secondary" disabled={pending} aria-pressed={batch} onClick={() => { setBatch(!batch); setSelected([]); }}>{batch ? t("provider.exitBatch") : t("provider.batch")}</Button>
						<Button variant="primary" data-settings-focus="providers:add" onClick={openPick} disabled={pending || batch}><Icon name="plus" size={14} />{t("provider.addProvider")}</Button>
					</div>
				</div>
				{batch && <div className="settings-toolbar settings-batch-bar" role="group" aria-label={t("provider.batchActions")}>
					<label className="provider-toggle inline"><input type="checkbox" aria-label={t("provider.selectResults")} checked={!!shownRelays.length && shownRelays.every((relay) => selected.includes(relay.id))} disabled={pending || !shownRelays.length} onChange={(event) => setSelected(event.target.checked ? shownRelays.map((relay) => relay.id) : [])} />{t("provider.selectResults")}</label><span role="status">{t("provider.selected", { count: selected.length })}</span>
					{([ ["enable", t("provider.batchEnable")], ["disable", t("provider.batchDisable")], ["delete", t("provider.batchDelete")] ] as const).map(([action, label]) => <Button key={action} variant={action === "delete" ? "danger" : "secondary"} disabled={pending || !selected.length} onClick={() => setBatchAction(action)}>{label}</Button>)}
				</div>}
				<section className="provider-list family-card" id="provider-list" aria-label={t("provider.list")}>
					{!shownRelays.length && (hasActiveProviderFilters
						? <p className="family-empty">{t("provider.noProvidersMatch")}</p>
						: <div className="provider-empty-state"><p className="family-empty">{sourceFilter === "all" ? t("provider.empty") : t("provider.emptySource")}</p><Button variant="primary" disabled={pending} onClick={openPickFromEmpty}><Icon name="plus" size={14} />{t("provider.addProvider")}</Button></div>)}
					{shownRelays.map((relay) => {
						const preset = matchPreset(relay.baseUrl);
						const sourceKind = providerSourceKind(relay.baseUrl);
						const sourceLabel = t(`source.${sourceKind}`);
						const protocol = RELAY_PROTOCOLS.find((item) => item.id === (relay.protocol ?? "openai"));
						const lastTest = latestSettingsTest(metadata.tests, relay.id);
						const testModel = relayTestModels.get(relay.id);
						const rowTestError = renderText(rowTestErrors[relay.id]);
						const rowTestResult = rowTestResults[relay.id];
						const rowTestRunning = rowTestingRelayId === relay.id;
						const rowTestFailed = !!rowTestError || rowTestResult?.ok === false || (!rowTestResult && lastTest?.ok === false && !lastTest.configChanged);
						const rowTestFailure = rowTestError ?? (rowTestResult ? rowTestResult.error : lastTest?.errorCategory) ?? "";
						const rowTestFailureStatus = rowTestError ? undefined : (rowTestResult ?? lastTest)?.status;
						const rowTestTimedOut = /timeout|timed\s*out|超时/i.test(rowTestFailure) || rowTestFailureStatus === 408 || rowTestFailureStatus === 504;
						const rowTestStatus = rowTestRunning ? { label: t("provider.testBusy"), tone: "running" } : rowTestFailed ? { label: rowTestTimedOut ? t("provider.timedOut") : t("provider.connectionFailed"), tone: "error" } : rowTestResult?.ok ? { label: `${rowTestResult.latencyMs} ms`, tone: "success" } : lastTest?.configChanged ? { label: t("provider.testPending"), tone: "warning" } : lastTest?.ok ? { label: `${lastTest.latencyMs} ms`, tone: "success" } : { label: t("provider.testPending"), tone: "warning" };
						const copied = copyStatus?.relayId === relay.id;
						const copyState = copied ? copyStatus?.state : undefined;
						const copyLabel = copyState === "copied" ? t("provider.keyCopiedLabel", { name: relay.name }) : copyState === "failed" ? t("provider.keyFailedLabel", { name: relay.name }) : t("provider.keyCopyLabel", { name: relay.name });
						const copyTitle = copyState === "copied" ? t("provider.keyCopied") : copyState === "failed" ? t("provider.keyCopyFailed") : t("provider.copyKey");
						const copyIcon = copyState === "copied" ? "check" : copyState === "failed" ? "alert" : "copy";
						const rowTestTitle = rowTestError || (rowTestResult ? `${rowTestResult.ok ? t("provider.connectionOk") : t("provider.connectionFailed")} · ${rowTestResult.latencyMs} ms${rowTestResult.status ? ` · HTTP ${rowTestResult.status}` : ""}${rowTestResult.error ? ` · ${rowTestResult.error}` : ""}` : settingsTestSummary(lastTest, Date.now(), language));
						return <div key={relay.id} className={`provider-row provider-relay-row ${batch ? "is-selecting" : ""} ${relay.enabled ? "" : "disabled"}`}>
							{batch && <input type="checkbox" aria-label={t("provider.selectProvider", { name: relay.name })} checked={selected.includes(relay.id)} disabled={pending} onChange={(event) => setSelected((ids) => event.target.checked ? [...ids, relay.id] : ids.filter((id) => id !== relay.id))} />}
							<div className="provider-relay-main">
								<span className="provider-avatar"><ProviderIcon id={preset?.id ?? ""} name={relay.name} size={32} /></span>
								<span className="provider-row-text">
										<span className="provider-row-title"><strong title={relay.name}>{relay.name}</strong>{protocol && protocol.id !== "openai" && <span className="provider-tag muted-tag provider-protocol-tag">{protocol.label}</span>}{(sourceKind === "vendor" || sourceKind === "local") && <span className="provider-tag provider-source-tag">{sourceLabel}</span>}</span>
										<small className="provider-row-meta" title={rowTestTitle}><span className="provider-row-endpoint" title={settingsProviderEndpointTitle(relay.baseUrl)}>{settingsProviderEndpointLabel(relay.baseUrl)}</span><span className="provider-row-tags"><span className="settings-badge" data-tone={relayModelCount(relay.id) ? undefined : "warn"}>{relayModelCount(relay.id) ? t("provider.modelCount", { count: relayModelCount(relay.id) }) : t("provider.noConfiguredModels")}</span>{relay.apiKey && <span className="settings-badge is-mono" title={t("provider.keyFingerprint")}>{keyHint(relay.apiKey)}</span>}<span className={`provider-row-test-status is-${rowTestStatus.tone}`} role="status" aria-live="polite" title={rowTestTitle}><span className="provider-test-dot" aria-hidden="true" />{rowTestStatus.label}</span></span></small>
								</span>
							</div>
							<div className="provider-row-side">
								<div className="provider-row-actions">
									<IconButton type="button" variant="ghost" size="compact" className="provider-test-button" aria-label={t("provider.testProvider", { name: relay.name })} aria-busy={rowTestRunning || undefined} title={rowTestRunning ? t("provider.rowTesting") : testModel ? t("provider.rowTestHint") : t("provider.discoverFirst")} disabled={pending || batch || !!rowTestingRelayId || !relay.baseUrl.trim() || (!relay.apiKey && !preset?.keyOptional)} onClick={() => void testRelayFromRow(relay)}>
										<span className={`provider-test-icon ${rowTestRunning ? "is-spinning" : ""}`}><Icon name={rowTestRunning ? "clock" : "gauge"} size={16} /></span>
									</IconButton>
									<IconButton type="button" variant="ghost" size="compact" className="provider-edit-button" data-settings-focus={`relay:${relay.id}`} aria-label={t("provider.editProvider", { name: relay.name })} title={t("provider.edit")} disabled={pending || batch} onClick={() => openRelay(relay, preset)}><Icon name="edit" size={15} /></IconButton>
									{relay.apiKey && <IconButton type="button" variant="ghost" size="compact" className="provider-copy-button" aria-label={copyLabel} title={copyTitle} disabled={pending || batch} onClick={() => void copyRelayKey(relay)}><Icon name={copyIcon} size={15} /></IconButton>}
								</div>
								<label className="switch" title={relay.enabled ? t("provider.disabled") : t("provider.enabled")}>
									<input type="checkbox" checked={relay.enabled} disabled={pending || batch || rowTestRunning} onChange={(event) => { const enabled = event.target.checked; void mutate(() => toggleRelay(relay.id, enabled)); }} aria-label={t(relay.enabled ? "provider.disableProvider" : "provider.enableProvider", { name: relay.name })} />
									<span className="slider" />
								</label>
							</div>
						</div>;
					})}
					{(configError || error) && <p className="form-error provider-error" role="alert">{configError || renderText(error)}</p>}
				</section>
			</>
		)}
		{draft?.kind === "relay" && editingModelIndex !== null && editingModel && <ProviderModelConfigDialog
			model={editingModel.model}
			providerEnabled={draft.relay.enabled}
			disabled={pending || testing}
			onPatch={(value) => patchProviderModel(editingModelIndex, value)}
			onClose={() => setEditingModelIndex(null)}
		/>}
		{batchAction && <ProviderBatchDialog operation={batchAction} ids={selected} linkedServices={selected.flatMap((id) => connectionUsage[id] ?? [])} initialImpact={batchImpact} onPreview={onPreviewBatch} onCommit={async (ids, operation, token) => {
			let success = false;
			await mutate(async () => { success = await onBatch(ids, operation, token); return success; });
			if (success) { setSelected([]); setBatchAction(undefined); setNotice(message("provider.batchDone")); }
			return success;
		}} pending={pending} error={configError || renderText(error)} onClose={() => setBatchAction(undefined)} />}
		{removing && <ConfirmDialog title={renderText(removing.title)!} description={renderText(removing.description)!} onConfirm={() => void mutate(removing.action)} onClose={() => setRemoving(undefined)} />}
	</div>;
});
