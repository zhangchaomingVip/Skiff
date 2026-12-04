import type { ChatMessage, RouteSnapshot } from "./types";
import type { Conversation } from "./workspace";
import { splitAttachments } from "./textAttachments";
import { currentLanguage, i18n } from "../i18n/core";
import { formatDate, formatLocale } from "../i18n/format";

/** Beyond this length `deriveTitle` truncates, so only longer first messages benefit from an AI summary title. */
export const DERIVE_TITLE_MAX_LENGTH = 32;

export function deriveTitle(messages: readonly ChatMessage[]): string {
	return deriveTitleMetadata(messages).title;
}

export function deriveTitleMetadata(messages: readonly ChatMessage[]): Pick<Conversation, "title" | "titleSource"> {
	const first = messages.find((message) => message.role === "user");
	const text = first?.blocks.filter((block) => block.kind === "text").map((block) => splitAttachments(block.text).text).join(" ").replace(/\s+/gu, " ").trim();
	return text ? { title: Array.from(text).slice(0, DERIVE_TITLE_MAX_LENGTH).join(""), titleSource: "derived" } : first?.blocks.some((block) => block.kind === "image") ? { title: "图片对话", titleSource: "image" } : { title: "新对话", titleSource: "default" };
}

export function conversationRoute(chat: Conversation): RouteSnapshot | undefined { return [...(chat.routeSnapshots ?? [])].reverse().find((snapshot) => snapshot !== null) ?? undefined; }
export function conversationLabel(chat: Conversation, language = currentLanguage()): string {
	if (!chat.customTitle && (chat.titleSource === "default" || (!chat.titleSource && !chat.hasMessages && !chat.sessionFile && !chat.codexThreadId && !chat.claudeSessionId && chat.title === "新对话"))) return i18n.getFixedT(language, "conversation")("newChat");
	if (!chat.customTitle && chat.titleSource === "image") return i18n.getFixedT(language, "conversation")("imageChat");
	return chat.title;
}

export function conversationTime(chat: Conversation, now = Date.now(), language = currentLanguage()): string {
	const date = new Date(chat.createdAt ?? chat.updatedAt);
	const today = new Date(now);
	const time = date.toLocaleTimeString(formatLocale(language), { hour: "2-digit", minute: "2-digit", hour12: false });
	if (date.toDateString() === today.toDateString()) return time;
	const day = `${date.getMonth() + 1}/${date.getDate()}`;
	return day;
}

export function conversationTooltip(chat: Conversation, language = currentLanguage()): string {
	const route = conversationRoute(chat);
	const t = i18n.getFixedT(language, "conversation");
	return [conversationLabel(chat, language), ...(chat.createdAt === undefined ? [] : [t("created", { date: new Date(chat.createdAt).toLocaleString(formatLocale(language)) })]), t("updated", { date: new Date(chat.updatedAt).toLocaleString(formatLocale(language)) }), route ? `${route.relayName} · ${route.modelId} · ${t("account", { account: route.billingAccountId?.trim() || t("unlabelled") })}` : t("providerPending")].join("\n");
}

export function calendarGroup(timestamp: number, now = Date.now(), language = currentLanguage()): string {
	const t = i18n.getFixedT(language, "conversation");
	const date = new Date(timestamp), today = new Date(now);
	// UTC day numbers of local calendar dates avoid 23/25 hour DST days.
	const day = (value: Date) => Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()) / 86400000;
	const days = day(today) - day(date);
	if (days <= 0) return t("today");
	if (days === 1) return t("yesterday");
	if (days <= 30) return `${formatDate(date, language, { weekday: "long" })} ${date.getMonth() + 1}/${date.getDate()}`;
	return formatDate(date, language, { year: "numeric", month: "long" });
}
