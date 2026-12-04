import type { Language } from "./language";

export const formatLocale = (language: Language) => language === "en" ? "en-US" : "zh-CN";

export function formatNumber(value: number, language: Language, options?: Intl.NumberFormatOptions): string {
	return new Intl.NumberFormat(formatLocale(language), options).format(value);
}

export function formatPercent(value: number, language: Language, options?: Intl.NumberFormatOptions): string {
	return formatNumber(value, language, { style: "percent", maximumFractionDigits: 1, ...options });
}

export function formatDate(value: number | Date, language: Language, options?: Intl.DateTimeFormatOptions): string {
	return new Intl.DateTimeFormat(formatLocale(language), options).format(value);
}

export function formatRelativeTime(value: number, unit: Intl.RelativeTimeFormatUnit, language: Language): string {
	return new Intl.RelativeTimeFormat(formatLocale(language), { numeric: "auto" }).format(value, unit);
}
