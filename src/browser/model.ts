import { i18n as uiI18n } from "../i18n/core";
import type { BrowserControl, BrowserStatus, BrowserTab, BrowserTarget } from "./native";
import { isNewTab } from "./history";

export const sameBrowser = (a: BrowserTarget | undefined | null, b: BrowserTarget | undefined | null) => !!a && !!b && a.chatId === b.chatId && a.generation === b.generation;
export const canWatchBrowser = (status?: BrowserStatus | null) => !!status && ["ai", "human", "takingOver", "returning", "stopping", "stopped"].includes(status.control);
export const browserControlLabels: Record<BrowserControl, string> = {
	get starting() { return uiI18n.t("runtimeContent:starting"); }, get ai() { return uiI18n.t("runtimeContent:aiControl"); }, get human() { return uiI18n.t("runtimeContent:humanControl"); }, get takingOver() { return uiI18n.t("runtimeContent:takingOver"); }, get returning() { return uiI18n.t("runtimeContent:returningControl"); }, get stopping() { return uiI18n.t("runtimeContent:stopping"); }, get stopped() { return uiI18n.t("runtimeContent:stopped"); }, get closing() { return uiI18n.t("runtimeContent:closing"); }, get closed() { return uiI18n.t("runtimeContent:closed"); }, get disconnected() { return uiI18n.t("runtimeContent:browserDisconnected"); }, get faulted() { return uiI18n.t("runtimeContent:browserError"); },
};
/** A tab shows its page title, then the host, then a neutral new-tab label. */
export function browserHost(url?: string | null) {
	try {
		if (!url || url === "about:blank" || url === "chrome://newtab/") return "";
		return new URL(url).host;
	} catch { return ""; }
}
export function browserTabLabel(tab: Pick<BrowserTab, "title" | "url">) {
	if (isNewTab(tab.url) && (tab.url || !tab.title.trim() || tab.title === "about:blank")) return uiI18n.t("runtimeContent:newTab");
	return tab.title.trim() || browserHost(tab.url) || uiI18n.t("runtimeContent:newTab");
}
const validTab = (tab: unknown): tab is BrowserTab => {
	if (!tab || typeof tab !== "object") return false;
	const value = tab as BrowserTab;
	return typeof value.id === "string" && typeof value.title === "string" && typeof value.url === "string" && typeof value.active === "boolean";
};
export function isBrowserStatus(value: unknown): value is BrowserStatus {
	if (!value || typeof value !== "object") return false;
	const status = value as BrowserStatus;
	return typeof status.chatId === "string" && typeof status.generation === "string" && Object.prototype.hasOwnProperty.call(browserControlLabels, status.control) && Number.isSafeInteger(status.controlVersion) && status.controlVersion >= 0 && (status.url === null || typeof status.url === "string") && (status.title === null || typeof status.title === "string") && typeof status.canGoBack === "boolean" && typeof status.canGoForward === "boolean" && (status.activeTabId === null || typeof status.activeTabId === "string") && Array.isArray(status.tabs) && status.tabs.every(validTab) && (status.error === null || typeof status.error === "string");
}
export function mergeBrowserStatus(current: BrowserStatus | undefined | null, next: BrowserStatus): BrowserStatus {
	if (!sameBrowser(current, next)) return next;
	if (current!.controlVersion > next.controlVersion || (next.control === "starting" && current!.control !== "starting")) return current!;
	return next;
}
export interface BrowserPanelRecord {
	expanded: boolean;
	status?: BrowserStatus | null;
	seenGeneration?: string;
	error?: string;
}
export function observeBrowser(record: BrowserPanelRecord, status: BrowserStatus | null): BrowserPanelRecord {
	const next = status ? mergeBrowserStatus(record.status, status) : null;
	const first = !!next && next.generation !== record.seenGeneration && !["closed", "closing"].includes(next.control);
	return { ...record, status: next, error: undefined, expanded: first || record.expanded, seenGeneration: next?.generation ?? record.seenGeneration };
}
