import { i18n as uiI18n } from "../i18n/core";
import type { ChatMessage, Currency, ModelInfo } from "./types";
import { summarizeUsage } from "./usage";

export interface CostSummary {
	totals: Partial<Record<Currency, number>>;
	unconfigured: boolean;
	/** True when any message's cost came straight from the provider (e.g. Claude CLI), not a local per-token price table. */
	direct?: boolean;
}

/** Resolve historical messages by channel; never price them using another channel. */
export function summarizeCosts(messages: ChatMessage[], models: ModelInfo[], current?: ModelInfo): CostSummary {
	const result: CostSummary = { totals: {}, unconfigured: false };
	for (const message of messages) {
		if (message.role !== "assistant" || message.streaming) continue;
		if (!message.usage) { result.unconfigured = true; continue; }
		// A provider that already reports its own true cost (Claude CLI's
		// modelUsage/total_cost_usd) is authoritative; never re-derive it from a
		// local per-token price table, which could easily disagree or be absent.
		if (message.provider === "claude" && typeof message.usage.cost?.total === "number" && Number.isFinite(message.usage.cost.total) && message.usage.cost.total >= 0) {
			result.totals.USD = (result.totals.USD ?? 0) + message.usage.cost.total;
			result.direct = true;
			continue;
		}
		if (message.routeSnapshot) {
			const snapshot = message.routeSnapshot;
			const cacheReadPrice = snapshot.cacheReadCost ?? snapshot.inputCost;
			const cacheWritePrice = snapshot.cacheWriteCost ?? snapshot.inputCost;
			const prices = [snapshot.inputCost, snapshot.outputCost, cacheReadPrice, cacheWritePrice];
			if (prices.some((price) => !Number.isFinite(price) || price < 0) || prices.every((price) => price === 0)) { result.unconfigured = true; continue; }
			const usage = summarizeUsage([message]);
			const cost = usage.input / 1e6 * snapshot.inputCost + usage.cacheRead / 1e6 * cacheReadPrice + usage.cacheWrite / 1e6 * cacheWritePrice + usage.output / 1e6 * snapshot.outputCost;
			result.totals[snapshot.currency] = (result.totals[snapshot.currency] ?? 0) + cost;
			continue;
		}
		const matches = (model: ModelInfo) => (!message.provider || message.provider === model.provider) && (!message.model || message.model === model.id);
		const candidates = models.filter(matches);
		const model = message.provider ? candidates[0] ?? (current && matches(current) ? current : undefined)
			: candidates.length === 1 ? candidates[0] : !candidates.length && current && matches(current) ? current : undefined;
		const inputPrice = model?.cost?.input;
		const outputPrice = model?.cost?.output;
		const cacheReadPrice = model?.cost?.cacheRead ?? inputPrice;
		const cacheWritePrice = model?.cost?.cacheWrite ?? inputPrice;
		if (inputPrice === undefined || outputPrice === undefined || !Number.isFinite(inputPrice) || !Number.isFinite(outputPrice) || inputPrice < 0 || outputPrice < 0 || (inputPrice === 0 && outputPrice === 0)) {
			result.unconfigured = true;
			continue;
		}
		if (cacheReadPrice === undefined || cacheWritePrice === undefined || !Number.isFinite(cacheReadPrice) || !Number.isFinite(cacheWritePrice) || cacheReadPrice < 0 || cacheWritePrice < 0) { result.unconfigured = true; continue; }
		const usage = summarizeUsage([message]);
		const currency = model?.currency ?? "CNY";
		const cost = (usage.input * inputPrice + usage.cacheRead * cacheReadPrice + usage.cacheWrite * cacheWritePrice + usage.output * outputPrice) / 1e6;
		result.totals[currency] = (result.totals[currency] ?? 0) + cost;
	}
	return result;
}

export function formatCost(amount: number, currency: Currency): string {
	const symbol = currency === "USD" ? "$" : "¥";
	if (amount >= 0.01 || amount === 0) return symbol + amount.toFixed(2);
	// Convert significant digits back to fixed notation so tiny costs stay
	// readable and never round to a string such as $0.0000.
	const rounded = Number(amount.toPrecision(4));
	const decimals = Math.max(0, 3 - Math.floor(Math.log10(rounded)));
	return symbol + rounded.toFixed(Math.min(100, decimals)).replace(/0+$/, "");
}

/** Compare the same turn with cache reads charged as fresh input. Never add currencies. */
export function cacheSavingsRatio(messages: ChatMessage[], models: ModelInfo[], current?: ModelInfo): number | undefined {
	const actual = summarizeCosts(messages, models, current);
	const full = summarizeCosts(messages.map((message) => message.usage ? { ...message, usage: {
		...message.usage, input: message.usage.input + message.usage.cacheRead, cacheRead: 0,
	} } : message), models, current);
	const currencies = Object.keys(full.totals) as Currency[];
	// A directly reported total (Claude CLI) cannot be recomputed under a
	// hypothetical token mix, so no savings percentage can be derived from it.
	if (actual.unconfigured || full.unconfigured || actual.direct || full.direct || currencies.length !== 1) return undefined;
	const currency = currencies[0];
	const baseline = full.totals[currency];
	if (!baseline || actual.totals[currency] === undefined) return undefined;
	return Math.max(0, Math.min(1, 1 - actual.totals[currency]! / baseline));
}

export function formatCosts(summary?: CostSummary, fractionDigits?: number): string {
	if (!summary || summary.unconfigured) return "—";
	const parts = (["CNY", "USD"] as const).flatMap((currency) => {
		const amount = summary.totals[currency];
		return amount === undefined ? [] : [fractionDigits === undefined ? formatCost(amount, currency) : `${currency === "USD" ? "$" : "¥"}${amount.toFixed(fractionDigits)}`];
	});
	return parts.join(" + ") || "—";
}

export function costTooltip(summary?: CostSummary): string {
	if (summary?.unconfigured) return uiI18n.t("telemetryContent:pricesNotConfigured");
	return summary && Object.keys(summary.totals).length ? summary.direct ? uiI18n.t("telemetryContent:reportedDirectlyByTheCliCurrenciesAreTotaledSeparately") : uiI18n.t("telemetryContent:calculatedLocallyFromModelPricesCurrenciesAreTotaledSeparately") : uiI18n.t("telemetryContent:noCostData");
}
