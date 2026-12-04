import { i18n as uiI18n } from "../i18n/core";

export function offerPrice(offer: { currency?: string; inputCost?: number; outputCost?: number }) {
	const price = (value?: number) => typeof value === "number" && Number.isFinite(value) && value >= 0 ? `${offer.currency === "USD" ? "$" : "¥"}${value}` : uiI18n.t("flow:configurePrice");
	return uiI18n.t("flow:offerPrice", { currency: offer.currency ?? uiI18n.t("flow:configureCurrency"), input: price(offer.inputCost), output: price(offer.outputCost) });
}
export const offerAccount = (account?: string | null) => uiI18n.t("flow:offerAccount", { account: account?.trim() || uiI18n.t("flow:unknownAccount") });

/** Compact one-line price for dense rows: `输入 ¥1.5 · 输出 ¥4.5`. */
export function offerPriceCompact(offer: { currency?: string; inputCost?: number; outputCost?: number }) {
	const symbol = offer.currency === "USD" ? "$" : "¥";
	const price = (value?: number) => typeof value === "number" && Number.isFinite(value) && value >= 0 ? `${symbol}${value}` : uiI18n.t("flow:configurePrice");
	return uiI18n.t("flow:compactPrice", { input: price(offer.inputCost), output: price(offer.outputCost) });
}
