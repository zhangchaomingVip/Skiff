export type HarnessKind = "pi" | "codex" | "claude";
export interface HarnessConfig { defaultEngine: HarnessKind; piPath: string; codexPath: string; claudePath: string }
export const HARNESS_CONFIG_EVENT = "skiff:harness-config-changed";
const STORAGE_KEY = "skiff.harness.v1";

export function readHarnessConfig(): HarnessConfig {
	let value: Partial<HarnessConfig> = {};
	try { const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}"); if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) value = parsed; } catch { /* Older or damaged preferences fall back to the installed CLI. */ }
	let legacyPath = "";
	try { legacyPath = localStorage.getItem("skiff.codex.path")?.trim() ?? ""; } catch { /* Storage may be unavailable in a restricted WebView. */ }
	return {
		defaultEngine: value.defaultEngine === "claude" ? "claude" : value.defaultEngine === "codex" ? "codex" : "pi",
		claudePath: typeof value.claudePath === "string" ? value.claudePath.trim() : "",
		piPath: typeof value.piPath === "string" ? value.piPath.trim() : "",
		codexPath: typeof value.codexPath === "string" ? value.codexPath.trim() : legacyPath,
	};
}

export function harnessPath(engine: HarnessKind): string | undefined {
	const config = readHarnessConfig();
	return (engine === "claude" ? config.claudePath : engine === "pi" ? config.piPath : config.codexPath) || undefined;
}

export function writeHarnessConfig(config: HarnessConfig): void {
	localStorage.setItem(STORAGE_KEY, JSON.stringify({ defaultEngine: config.defaultEngine === "claude" ? "claude" : config.defaultEngine === "codex" ? "codex" : "pi", claudePath: config.claudePath?.trim() ?? "", piPath: config.piPath.trim(), codexPath: config.codexPath.trim() }));
	window.dispatchEvent(new Event(HARNESS_CONFIG_EVENT));
}
