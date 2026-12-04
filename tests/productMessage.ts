import assert from "node:assert/strict";
import { renderMessage } from "../src/i18n/message";

/** Existing behavior assertions deliberately inspect Chinese display text,
 * while message identity and English switching have dedicated coverage. */
export const matchesMessage = (pattern: RegExp) => (error: unknown): boolean => {
	assert.match(renderMessage(error, "zh-CN"), pattern);
	return true;
};
