export type HarnessKind = "pi" | "codex" | "claude";
export interface HarnessConfig { defaultEngine: HarnessKind; piPath: string; codexPath: string; claudePath: string; enabled: Record<HarnessKind, boolean>; order: HarnessKind[] }
export const HARNESS_CONFIG_EVENT = "skiff:harness-config-changed";
const STORAGE_KEY = "skiff.harness.v1";

const kinds: HarnessKind[] = ["pi", "codex", "claude"];

function normalizeOrder(value: unknown): HarnessKind[] {
	const saved = Array.isArray(value) ? value.filter((engine): engine is HarnessKind => kinds.includes(engine)) : [];
	return [...new Set([...saved, ...kinds])];
}

function normalizeEnabled(value: unknown, order: HarnessKind[]): Record<HarnessKind, boolean> {
	const saved = value && typeof value === "object" ? value as Partial<Record<HarnessKind, boolean>> : {};
	const enabled: Record<HarnessKind, boolean> = { pi: saved.pi !== false, codex: saved.codex !== false, claude: saved.claude !== false };
	if (!order.some(engine => enabled[engine])) enabled.pi = true;
	return enabled;
}

function normalizeDefault(value: unknown, enabled: Record<HarnessKind, boolean>, order: HarnessKind[]): HarnessKind {
	const requested = kinds.includes(value as HarnessKind) ? value as HarnessKind : "pi";
	return enabled[requested] ? requested : order.find(engine => enabled[engine]) ?? "pi";
}

export function readHarnessConfig(): HarnessConfig {
	let value: Partial<HarnessConfig> = {};
	try { const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}"); if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) value = parsed; } catch { /* Older or damaged preferences fall back to the installed CLI. */ }
	let legacyPath = "";
	try { legacyPath = localStorage.getItem("skiff.codex.path")?.trim() ?? ""; } catch { /* Storage may be unavailable in a restricted WebView. */ }
	const order = normalizeOrder(value.order);
	const enabled = normalizeEnabled(value.enabled, order);
	return {
		order,
		defaultEngine: normalizeDefault(value.defaultEngine, enabled, order),
		claudePath: typeof value.claudePath === "string" ? value.claudePath.trim() : "",
		piPath: typeof value.piPath === "string" ? value.piPath.trim() : "",
		codexPath: typeof value.codexPath === "string" ? value.codexPath.trim() : legacyPath,
		enabled,
	};
}

export function harnessPath(engine: HarnessKind): string | undefined {
	const config = readHarnessConfig();
	return (engine === "claude" ? config.claudePath : engine === "pi" ? config.piPath : config.codexPath) || undefined;
}

export function writeHarnessConfig(config: Omit<HarnessConfig, "order"> & { order?: HarnessKind[] }): void {
	const order = normalizeOrder(config.order ?? readHarnessConfig().order);
	const enabled = normalizeEnabled(config.enabled, order);
	localStorage.setItem(STORAGE_KEY, JSON.stringify({ defaultEngine: normalizeDefault(config.defaultEngine, enabled, order), claudePath: config.claudePath?.trim() ?? "", piPath: config.piPath.trim(), codexPath: config.codexPath.trim(), enabled, order }));
	window.dispatchEvent(new Event(HARNESS_CONFIG_EVENT));
}
