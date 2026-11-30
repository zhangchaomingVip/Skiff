import type { VoyageTimeline } from "./voyageTimeline";
import type { TurnPerformance } from "./turnPerformance";
import type { ExtensionDialog, QueueSnapshot } from "./interactions";

/** Model descriptor as reported by pi's `get_available_models` / `get_state`. */
export type Currency = "CNY" | "USD";

export interface ModelInfo {
	engine?: "pi" | "codex" | "claude";
	defaultThinkingLevel?: string;
	provider: string;
	id: string;
	/** Product identity from Skiff; provider/id remain pi compatibility fields. */
	offerId?: string;
	routeId?: string;
	modelId?: string;
	relayId?: string;
	billingAccountId?: string;
	name?: string;
	alias?: string;
	priceMultiplier?: number;
	providerName?: string;
	contextWindow?: number;
	maxTokens?: number;
	reasoning?: boolean;
	/** Thinking levels this route's model supports, as declared in settings. */
	thinkingLevels?: string[];
	streaming?: boolean;
	tools?: boolean;
	vision?: boolean;
	input?: string[];
	cost?: { input?: number; output?: number; cacheRead?: number; cacheWrite?: number };
	currency?: Currency;
}

export interface Usage {
	input: number;
	output: number;
	cacheRead: number;
	cacheWrite: number;
	totalTokens: number;
	reasoning?: number;
	cost?: { total?: number };
}

/** Immutable provider and price metadata captured for a completed assistant reply. */
export interface RouteSnapshot {
	offerId?: string;
	/** Legacy v6 metadata: new snapshots no longer record a route. */
	routeId?: string;
	providerKey: string;
	modelId: string;
	alias?: string;
	relayId: string;
	relayName: string;
	billingAccountId?: string;
	currency: Currency;
	inputCost: number;
	outputCost: number;
	cacheReadCost?: number;
	cacheWriteCost?: number;
}

export type ContentBlock =
	| { kind: "text"; text: string }
	| { kind: "image"; data: string; mimeType: string }
	| { kind: "thinking"; text: string }
	| { kind: "tool"; id: string; name: string; argsText: string; done: boolean }
	| { kind: "toolResult"; id?: string; name: string; text: string; isError: boolean; diff?: string; browser?: import("../browser/toolDetails").BrowserToolDetails; images?: { data: string; mimeType: string }[] };

export interface ChatMessage {
	entryId?: string;
	id: string;
	role: "user" | "assistant";
	blocks: ContentBlock[];
	streaming?: boolean;
	provider?: string;
	model?: string;
	usage?: Usage;
	routeSnapshot?: RouteSnapshot;
	/** pi finish reason, e.g. `stop`, `length`, `toolUse`, `aborted`. */
	stopReason?: string;
	/** Preserve provider failures beside their attempt, including after history restore. */
	errorMessage?: string;
	/** Client result retained for a manual stop, including a turn with no assistant. */
	turnResult?: string;
	/** Wall-clock duration of the turn, attached when the agent run settles. */
	durationMs?: number;
	/** Completed-turn performance survives navigation and transcript restoration. */
	performance?: TurnPerformance;
	/** pi message time in ms; for the settling assistant message it is the turn's completion time. */
	timestamp?: number;
}

export interface Notice {
	id: string;
	kind: "info" | "warning" | "error";
	text: string;
}

export type ContextUsageSource = "pi" | "codex" | "claude" | "last-request" | "local-estimate" | "unknown";

/** A snapshot of the current context, deliberately separate from cumulative usage. */
export interface ContextUsage {
	/** null means pi knows the context but has no usable reading yet. */
	tokens: number | null;
	contextWindow?: number;
	source: ContextUsageSource;
	/** pi may estimate its projection; this flag is independent of source. */
	estimated: boolean;
	/** Monotonically increasing within one session owner. */
	version: number;
}

export interface SessionState {
	engine?: "pi" | "codex" | "claude";
	/** Retry events stay beside the failed attempt for the current run. */
	retryAttempts?: { id: string; afterMessageId?: string; attempt: number; maxAttempts: number; error: string; status?: "retrying" | "retried" | "recovered" | "failed" | "cancelled" }[];
	retrying?: boolean;
	queue?: QueueSnapshot;
	withdrawn?: QueueSnapshot;
	steeringMode?: string;
	followUpMode?: string;
	dialogs?: ExtensionDialog[];
	stopping?: boolean;
	lastOutcome?: { reason: string; turnId?: string };
	messages: ChatMessage[];
	isStreaming: boolean;
	/** Ephemeral event ledger for the current run; reset on every prompt/session. */
	voyageTimeline?: VoyageTimeline;
	/** Ephemeral run timing; message durations are written only when the run settles. */
	activeRun?: { startedAt: number; turnId?: string; promptId?: string };
	/** Optimistic display only; pi events remain the source of transcript messages. */
	pendingPrompt?: { id: string; userMessage?: ChatMessage };
	model?: ModelInfo;
	/** Last confirmed runtime model, separate from the next-turn selection. */
	runtimeModel?: ModelInfo;
	codexSelection?: { model?: string; effort?: string };
	claudeSelection?: import("./claudeState").ClaudeSelection;
	codexPermissions?: import("./codexPermissions").CodexPermissionsState;
	modelCatalogError?: string;
	availableModels: ModelInfo[];
	thinkingLevel?: string;
	thinkingLevels?: string[];
	notices: Notice[];
	lastError?: string;
	/** Current context snapshot. This is never the cumulative usage total. */
	contextUsage?: ContextUsage;
}

export const initialSessionState: SessionState = {
	messages: [],
	isStreaming: false,
	availableModels: [],
	notices: [],
};

export interface ImageAttachment {
	id: string;
	name: string;
	type: "image";
	data: string;
	mimeType: string;
}
