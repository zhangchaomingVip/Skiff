import { currentLanguage } from "./core";
import { formatDate, formatNumber, formatPercent } from "./format";

/** Resolve the locale at display time, including formatters shared outside React. */
export const displayNumber = (value: number, options?: Intl.NumberFormatOptions) => formatNumber(value, currentLanguage(), options);
export const displayPercent = (value: number, options?: Intl.NumberFormatOptions) => formatPercent(value, currentLanguage(), options);
export const displayDate = (value: number | Date, options?: Intl.DateTimeFormatOptions) => formatDate(value, currentLanguage(), options);
