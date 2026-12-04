import { i18n, currentLanguage } from "../i18n/core";
export interface BrowserToolDetails { requestId: string; operation: string; target?: string; durationMs?: number; outcome: string }
const browserActionKeys = { open: "openPage", snapshot: "readPage", click: "clickElement", fill: "fillField", press: "pressKey", scroll: "scrollPage", wait: "waitPage", screenshot: "screenshot", drag: "dragElement", mouse: "moveMouse", get: "getInfo" } as const;
export const browserActionLabel = (action: string, language = currentLanguage()) => i18n.getFixedT(language, "tools")(browserActionKeys[action as keyof typeof browserActionKeys] ?? "browser");
export function parseBrowserDetails(raw: unknown): BrowserToolDetails | undefined {
	const value = (raw as { skiffBrowser?: BrowserToolDetails } | undefined)?.skiffBrowser;
	if (!value || typeof value.requestId !== "string" || typeof value.operation !== "string" || !Object.prototype.hasOwnProperty.call(browserActionKeys, value.operation) || typeof value.outcome !== "string") return undefined;
	return { requestId: value.requestId.slice(0, 128), operation: value.operation, target: typeof value.target === "string" ? value.target.slice(0, 8192) : undefined, durationMs: typeof value.durationMs === "number" && Number.isFinite(value.durationMs) && value.durationMs >= 0 ? value.durationMs : undefined, outcome: value.outcome };
}
const outcomeKeys = { success: "success", cancelled: "cancelled", humanControl: "humanControl", timeout: "timeout", revoked: "revoked", closed: "closed", disconnected: "disconnected", invalidArguments: "invalidArguments", unavailable: "unavailable", snapshotRequired: "snapshotRequired" } as const;
export const browserOutcomeLabel = (outcome: string, language = currentLanguage()) => i18n.getFixedT(language, "tools")(outcomeKeys[outcome as keyof typeof outcomeKeys] ?? "failed");
