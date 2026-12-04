import { message as productMessage } from "../i18n/message";
import type { Currency } from "./types";
import { modelIdMatchesCatalog } from "./priceIdentity";

/** A page fetched by the Rust side: final URL after redirects plus the raw body. */
export interface FetchedPage {
	url: string;
	contentType: string;
	body: string;
}

/** One model parsed out of a pricing source, normalised to per-1M-token costs. */
export interface PricedModel {
	modelId: string;
	inputCost: number;
	outputCost: number;
	/** Cache-hit input price; 0 when the source has no such column. */
	cacheReadCost: number;
	/** Cache-write/creation price; 0 when the source has no such column. */
	cacheWriteCost: number;
	currency: Currency;
	contextWindow: number | null;
	maxTokens: number | null;
	streaming: boolean;
	tools: boolean;
	vision: boolean;
	reasoning: boolean;
	note: string | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

const ID_KEYS = ["id", "modelId", "model_id", "model", "slug", "name"];
const INPUT_KEYS = ["inputPrice", "inputCost", "input", "input_cost", "inputPricePerMillion", "promptPrice", "prompt_price", "prompt", "inPrice"];
const OUTPUT_KEYS = ["outputPrice", "outputCost", "output", "output_cost", "outputPricePerMillion", "completionPrice", "completion_price", "completion", "outPrice"];
const CACHE_READ_KEYS = ["cacheRead", "cacheReadPrice", "cacheReadCost", "cache_read", "cachedInput", "cached_input", "cacheHit", "cache_hit", "inputCacheRead"];
const CACHE_WRITE_KEYS = ["cacheWrite", "cacheWritePrice", "cacheWriteCost", "cache_write", "cacheCreation", "cache_creation", "inputCacheWrite"];
const NESTED_PRICE_KEYS = ["pricing", "prices", "price", "cost", "costs"];
const CURRENCY_KEYS = ["currency", "currencyCode", "unitCurrency"];
const BILLING_UNIT_KEYS = ["billingUnit", "unitTokens", "tokensPerUnit"];
const CONTEXT_KEYS = ["contextWindow", "contextLength", "context_length", "maxContext", "context"];
const MAX_TOKENS_KEYS = ["maxOutputTokens", "max_output_tokens", "max_tokens", "maxCompletionTokens", "maxTokens", "maxOutput"];
const WRAP_KEYS = ["data", "models", "list", "items", "results", "records", "rows", "result"];
const NON_CHAT_TYPE = /embed|video|audio|image-gen|image_gen|tts|rerank|moderation|moderate|moderations/;

/** Headers that mark a cache-hit column, a cache-miss column, and cache prices. */
const CACHE_HIT_HEADER = /命中|\bhit\b|cached/i;
const CACHE_MISS_HEADER = /未命中|\bmiss\b|uncach/i;
const CACHE_READ_HEADER = /缓存(读取|读|命中)|cache[ _-]?(read|hit)|cached/i;
const CACHE_WRITE_HEADER = /缓存(写入|写|创建)|cache[ _-]?(write|creation)/i;

/**
 * Splits the input-ish price columns of a header row into the one billed as
 * normal input (the cache-miss column, when vendors split the two) and the
 * cache-hit column. -1 means the header has no such column.
 */
function inputColumnIndexes(header: string[]): { input: number; cacheRead: number } {
	const inputs = header.map((cell, index) => (/输入|input|prompt/.test(cell) ? index : -1)).filter((index) => index >= 0);
	const hit = inputs.find((index) => CACHE_HIT_HEADER.test(header[index]));
	const miss = inputs.find((index) => CACHE_MISS_HEADER.test(header[index])) ?? inputs.find((index) => !CACHE_HIT_HEADER.test(header[index]));
	// A lone cache-hit column still prices input; it is only a separate cache
	// tier when the header also splits out the cache-miss column.
	const input = miss ?? (inputs.length === 1 ? inputs[0] : -1);
	return { input, cacheRead: hit !== undefined && hit !== input ? hit : -1 };
}

const STATUS_NOTES: Record<string, string> = {
	testing: productMessage("conversation:statusTesting"),
	beta: productMessage("conversation:statusBeta"),
	alpha: productMessage("conversation:statusBeta"),
	preview: productMessage("conversation:statusPreview"),
	deprecated: productMessage("runtimeContent:deprecated"),
	retired: productMessage("conversation:statusRetired"),
	maintenance: productMessage("conversation:statusMaintenance"),
};

function firstString(record: Record<string, unknown>, keys: string[]): string | undefined {
	for (const key of keys) {
		const value = record[key];
		if (typeof value === "string" && value.trim()) return value.trim();
		if (typeof value === "number" && Number.isFinite(value)) return String(value);
	}
	return undefined;
}

/** Loose number parser for price fields: "8.00000000", "¥8/百万", "0.000008". */
function looseNumber(text: string): number | undefined {
	const cleaned = text.replace(/[^0-9.+-]/g, " ").trim();
	if (!cleaned) return undefined;
	const match = cleaned.match(/[+-]?\d+(?:\.\d+)?/);
	if (!match) return undefined;
	const value = Number(match[0]);
	return Number.isFinite(value) ? value : undefined;
}

function firstNumber(record: Record<string, unknown>, keys: string[]): number | undefined {
	for (const key of keys) {
		const value = record[key];
		if (typeof value === "number" && Number.isFinite(value)) return value;
		if (typeof value === "string") {
			const parsed = looseNumber(value);
			if (parsed !== undefined) return parsed;
		}
	}
	return undefined;
}

/** Count parser that understands K/M suffixes: "200K" → 200000, "1.5M" → 1500000. */
function countNumber(record: Record<string, unknown>, keys: string[]): number | undefined {
	for (const key of keys) {
		const value = record[key];
		if (typeof value === "number" && Number.isFinite(value) && value > 0) return Math.round(value);
		if (typeof value === "string") {
			const match = value.trim().match(/^(\d+(?:\.\d+)?)\s*([kKmM])?/);
			if (match) {
				const base = Number(match[1]);
				const scale = match[2]?.toLowerCase() === "m" ? 1_000_000 : match[2]?.toLowerCase() === "k" ? 1_000 : 1;
				const scaled = Math.round(base * scale);
				if (scaled > 0) return scaled;
			}
		}
	}
	return undefined;
}

function normalizeCurrency(text: string | undefined): Currency | undefined {
	if (!text) return undefined;
	if (/cny|rmb|¥|￥|元|人民币/i.test(text)) return "CNY";
	if (/usd|us\$|\$|美元|美金/i.test(text)) return "USD";
	return undefined;
}

function capability(entry: Record<string, unknown>, names: string[], fallback: boolean): boolean {
	const caps = entry["capabilities"];
	const source = isRecord(caps) ? caps : entry;
	for (const name of names) {
		const value = source[name];
		if (typeof value === "boolean") return value;
		if (typeof value === "string") return !/^(false|0|no|off)$/i.test(value.trim());
	}
	return fallback;
}

function hasNestedPricing(entry: Record<string, unknown>): boolean {
	return NESTED_PRICE_KEYS.some((key) => isRecord(entry[key]) && (firstNumber(entry[key], INPUT_KEYS) !== undefined || firstNumber(entry[key], OUTPUT_KEYS) !== undefined));
}

function entryToModel(entry: Record<string, unknown>): PricedModel | undefined {
	const modelId = firstString(entry, ID_KEYS);
	if (!modelId || modelId.length > 120 || /\s/.test(modelId)) return undefined;
	const type = firstString(entry, ["type", "kind", "modelType"])?.toLowerCase() ?? "";
	if (NON_CHAT_TYPE.test(type)) return undefined;
	const modalities = entry["modalities"];
	if (Array.isArray(modalities) && !modalities.some((item) => String(item).toLowerCase() === "text")) return undefined;

	let input = firstNumber(entry, INPUT_KEYS);
	let output = firstNumber(entry, OUTPUT_KEYS);
	let cacheRead = firstNumber(entry, CACHE_READ_KEYS);
	let cacheWrite = firstNumber(entry, CACHE_WRITE_KEYS);
	let currency: Currency | undefined;
	for (const key of NESTED_PRICE_KEYS) {
		if (input !== undefined && output !== undefined && currency !== undefined) break;
		const nested = entry[key];
		if (!isRecord(nested)) continue;
		input ??= firstNumber(nested, INPUT_KEYS);
		output ??= firstNumber(nested, OUTPUT_KEYS);
		cacheRead ??= firstNumber(nested, CACHE_READ_KEYS);
		cacheWrite ??= firstNumber(nested, CACHE_WRITE_KEYS);
		currency ??= normalizeCurrency(firstString(nested, CURRENCY_KEYS));
	}
	currency ??= normalizeCurrency(firstString(entry, CURRENCY_KEYS)) ?? "CNY";

	if (input === undefined && output === undefined) return undefined;
	// Normalise to per-1M-token costs. Explicit billingUnit wins (tokenrhythm
	// reports per billingUnit tokens); otherwise per-token prices (OpenRouter
	// style, e.g. 0.000008) get scaled up.
	const unit = firstNumber(entry, BILLING_UNIT_KEYS);
	const scale = (value: number) => (unit && unit > 0 ? (value / unit) * 1_000_000 : value);
	let inputCost = input === undefined ? 0 : scale(input);
	let outputCost = output === undefined ? 0 : scale(output);
	let cacheReadCost = cacheRead === undefined ? 0 : scale(cacheRead);
	let cacheWriteCost = cacheWrite === undefined ? 0 : scale(cacheWrite);
	if (!(unit && unit > 0)) {
		const present = [inputCost, outputCost].filter((value) => value > 0);
		if (present.length && present.every((value) => value < 0.01)) {
			inputCost *= 1_000_000;
			outputCost *= 1_000_000;
			cacheReadCost *= 1_000_000;
			cacheWriteCost *= 1_000_000;
		}
	}
	const money = (value: number) => Math.max(0, Number(value.toFixed(6)));
	inputCost = money(inputCost);
	outputCost = money(outputCost);
	cacheReadCost = money(cacheReadCost);
	cacheWriteCost = money(cacheWriteCost);

	const status = firstString(entry, ["status", "state"])?.toLowerCase() ?? "";
	const note = status && !/online|active|stable|live/.test(status) ? STATUS_NOTES[status] ?? status : null;
	return {
		modelId,
		inputCost,
		outputCost,
		cacheReadCost,
		cacheWriteCost,
		currency,
		contextWindow: countNumber(entry, CONTEXT_KEYS) ?? null,
		maxTokens: countNumber(entry, MAX_TOKENS_KEYS) ?? null,
		streaming: capability(entry, ["streaming", "stream", "supportsStream"], true),
		tools: capability(entry, ["tools", "functionCall", "supportsTools"], true),
		vision: capability(entry, ["vision", "image", "supportsVision", "multimodal"], false),
		reasoning: capability(entry, ["reasoning", "think", "supportsReasoning"], false),
		note,
	};
}

function dedupe(models: PricedModel[]): PricedModel[] {
	const seen = new Set<string>();
	return models.filter((model) => {
		const id = model.modelId.toLowerCase();
		if (seen.has(id)) return false;
		seen.add(id);
		return true;
	});
}

/** Scores candidate arrays by how many entries carry both prices; best wins. */
function parseModelArray(candidates: unknown[][]): PricedModel[] {
	let best: PricedModel[] = [];
	let bestScore = -1;
	for (const candidate of candidates) {
		const models = dedupe(candidate.filter(isRecord).map(entryToModel).filter((model): model is PricedModel => !!model));
		if (!models.length) continue;
		const score = models.filter((model) => model.inputCost > 0 && model.outputCost > 0).length;
		if (score > bestScore) {
			best = models;
			bestScore = score;
		}
	}
	return best;
}

function findModelArrays(value: unknown, depth: number, found: unknown[][]): void {
	if (depth > 5) return;
	if (Array.isArray(value)) {
		const records = value.filter(isRecord).length;
		if (value.length && value.length <= 5000 && records / value.length > 0.8 && value.some((item) => isRecord(item) && firstString(item, ID_KEYS) !== undefined && (firstNumber(item, INPUT_KEYS) !== undefined || hasNestedPricing(item)))) {
			found.push(value);
			return;
		}
		for (const item of value) if (isRecord(item)) findModelArrays(item, depth + 1, found);
		return;
	}
	if (isRecord(value)) {
		for (const key of WRAP_KEYS) {
			if (Array.isArray(value[key])) findModelArrays(value[key], depth + 1, found);
		}
		if (!found.length) {
			for (const child of Object.values(value)) if (isRecord(child) || Array.isArray(child)) findModelArrays(child, depth + 1, found);
		}
	}
}

/** Parses any JSON body into priced models; empty array when nothing matches. */
export function parseJsonModels(text: string): PricedModel[] {
	let value: unknown;
	try {
		value = JSON.parse(text);
	} catch {
		return [];
	}
	const found: unknown[][] = [];
	findModelArrays(value, 0, found);
	return parseModelArray(found);
}

const TABLE_ID_LIKE = /^[a-zA-Z][a-zA-Z0-9]*[-_.:/][a-zA-Z0-9._:/-]+$/;
const QUOT = String.fromCodePoint(34);
const APOS = String.fromCodePoint(39);

function decodeEntities(text: string): string {
	const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: QUOT, apos: APOS, nbsp: " " };
	return text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (all, entity: string) => {
		if (entity[0] === "#") {
			const code = entity[1]?.toLowerCase() === "x" ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
			return Number.isFinite(code) ? String.fromCodePoint(code) : all;
		}
		return named[entity] ?? all;
	});
}

function stripTags(html: string): string {
	return decodeEntities(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function priceFromCell(text: string): { cost: number; currency: Currency } | undefined {
	const cost = looseNumber(text.replace(/[,，]/g, ""));
	if (cost === undefined) return undefined;
	const currency = /usd|\$|美元|美金/i.test(text) && !/cny|¥|￥|元/i.test(text) ? "USD" : "CNY";
	return { cost, currency };
}

/** Fallback for static pricing sites: scans HTML tables for an id column plus price columns. */
export function parseHtmlTables(html: string): PricedModel[] {
	const models: PricedModel[] = [];
	const tables = html.match(/<table[^>]*>[\s\S]*?<\/table>/gi) ?? [];
	for (const table of tables) {
		const rows = table.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) ?? [];
		const matrix = rows.map((row) => (row.match(/<t[dh][^>]*>[\s\S]*?<\/t[dh]>/gi) ?? []).map((cell) => stripTags(cell)));
		if (matrix.length < 2) continue;
		const header = matrix[0].map((cell) => cell.toLowerCase());
		const idIdx = header.findIndex((cell) => /模型|model|^id$|名称/.test(cell));
		const { input: inIdx, cacheRead: hitIdx } = inputColumnIndexes(header);
		const outIdx = header.findIndex((cell) => /输出|output|completion/.test(cell));
		const readIdx = hitIdx >= 0 ? hitIdx : header.findIndex((cell) => CACHE_READ_HEADER.test(cell));
		const writeIdx = header.findIndex((cell) => CACHE_WRITE_HEADER.test(cell));
		const hasHeader = idIdx >= 0 && (inIdx >= 0 || outIdx >= 0);
		const dataRows = hasHeader ? matrix.slice(1) : matrix;
		const guess = !hasHeader;
		for (const cells of dataRows) {
			const modelId = cells[guess ? 0 : idIdx];
			if (!modelId || !TABLE_ID_LIKE.test(modelId)) continue;
			const inCell = cells[guess ? 1 : inIdx];
			const outCell = cells[guess ? 2 : outIdx];
			const input = inCell ? priceFromCell(inCell) : undefined;
			const output = outCell ? priceFromCell(outCell) : undefined;
			if (!input && !output) continue;
			const readCell = readIdx >= 0 ? cells[readIdx] : undefined;
			const writeCell = writeIdx >= 0 ? cells[writeIdx] : undefined;
			const cacheRead = readCell ? priceFromCell(readCell) : undefined;
			const cacheWrite = writeCell ? priceFromCell(writeCell) : undefined;
			models.push({
				modelId,
				inputCost: input?.cost ?? output?.cost ?? 0,
				outputCost: output?.cost ?? input?.cost ?? 0,
				cacheReadCost: cacheRead?.cost ?? 0,
				cacheWriteCost: cacheWrite?.cost ?? 0,
				currency: input?.currency ?? output?.currency ?? "CNY",
				contextWindow: null,
				maxTokens: null,
				streaming: true,
				tools: true,
				vision: false,
				reasoning: false,
				note: null,
			});
		}
	}
	return dedupe(models);
}

function extractNextData(html: string): PricedModel[] {
	const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
	return match ? parseJsonModels(match[1]) : [];
}

function parseFetchedPage(page: FetchedPage): PricedModel[] {
	if (page.contentType.includes("json")) return parseJsonModels(page.body);
	const fromJson = parseJsonModels(page.body);
	if (fromJson.length) return fromJson;
	const fromNext = extractNextData(page.body);
	if (fromNext.length) return fromNext;
	return parseHtmlTables(page.body);
}

/** Derives likely JSON endpoints from a human-facing page URL (`/models` → `/api/models`). */
export function candidateApiUrls(raw: string): string[] {
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		return [];
	}
	const path = url.pathname.replace(/\/+$/, "");
	if (!/^\/[a-zA-Z0-9][a-zA-Z0-9/_-]*$/.test(path)) return [];
	const candidates: string[] = [];
	if (!path.toLowerCase().endsWith(".json")) candidates.push(`${url.origin}${path}.json`);
	if (!path.startsWith("/api")) {
		candidates.push(`${url.origin}/api${path}`);
		candidates.push(`${url.origin}/api/v1${path}`);
	}
	return [...new Set(candidates)].filter((candidate) => candidate !== `${url.origin}${url.pathname}`);
}

/**
 * Imports priced models from a user-supplied page: parse the page itself, then
 * probe a few derived JSON endpoints. Throws when nothing parses.
 */
export async function importPricedModels(pageUrl: string, fetchPage: (url: string) => Promise<FetchedPage>): Promise<PricedModel[]> {
	let first: FetchedPage;
	try {
		first = await fetchPage(pageUrl);
	} catch (error) {
		throw new Error(String(error).replace(/^Error: /, ""));
	}
	const direct = parseFetchedPage(first);
	if (direct.length) return direct;
	for (const candidate of candidateApiUrls(first.url)) {
		try {
			const page = await fetchPage(candidate);
			const models = parseJsonModels(page.body);
			if (models.length) return models;
		} catch {
			// Try the next candidate endpoint.
		}
	}
	throw new Error(productMessage("flow:pricingFailed"));
}

/**
 * Canonical prompt for the screenshot flow: the user copies it (with their
 * screenshot) to any AI, then pastes the TSV back. Kept next to the parser so
 * the column spec stays in sync with `parsePricedTable`.
 */
export const PRICING_IMPORT_PROMPT = `请把模型价格截图转成制表符分隔的表格（TSV），输出在一个代码块中，不要输出任何解释或其他文字。

表头必须恰好是：
模型ID\t输入单价\t输出单价\t缓存读取单价\t缓存写入单价\t币种\t上下文窗口\t最大输出

规则：
1. 单价必须是「每百万令牌」的价格，只填数字，禁止千分位逗号；
2. 输入单价填「缓存未命中」那一列；表格里分「缓存命中 / 缓存未命中」两个输入价时，命中价填到缓存读取单价；
3. 缓存读取单价填「缓存命中」价，缓存写入单价填「缓存写入/创建」价；截图里没有这一列就留空，不要用输入价顶替；
4. 币种只填 CNY 或 USD，认不出就留空；
5. 模型 ID 逐字符照抄（大小写、点、横线都要保留），每个模型一行，不要遗漏、不要编造；
6. 上下文窗口和最大输出支持 200K 这种写法，认不出就留空；
7. 看不清的行把对应字段留空，不要猜测数字。`;

export interface TableRowError {
	/** 1-based line number in the pasted text. */
	line: number;
	text: string;
	reason: string;
}

const HEADER_PATTERNS = {
	id: /模型|^id$|model|名称/i,
	input: /输入|input|prompt/i,
	output: /输出|output|completion/i,
	cacheRead: CACHE_READ_HEADER,
	cacheWrite: CACHE_WRITE_HEADER,
	currency: /币种|currency/i,
	context: /上下文|context/i,
	maxTokens: /最大输出|max[ _-]?tokens|输出上限/i,
};

function tableCells(line: string): string[] | undefined {
	const trimmed = line.trim();
	if (!trimmed) return undefined;
	if (trimmed.startsWith("|")) {
		const cells = trimmed.split("|").slice(1, -1).map((cell) => cell.trim());
		if (cells.every((cell) => /^:?-{2,}:?$/.test(cell))) return undefined;
		return cells;
	}
	if (trimmed.includes("\t")) return trimmed.split("\t").map((cell) => cell.trim());
	return trimmed.split(/\s{2,}/).map((cell) => cell.trim());
}

function countFromCell(text: string | undefined): number | null {
	if (!text) return null;
	// Vendor tables write "262,144 tokens" / "1M tokens"; take the leading count.
	const match = text.replace(/[,，]/g, "").trim().match(/^(\d+(?:\.\d+)?)\s*([kKmM])?/);
	if (!match) return null;
	const base = Number(match[1]);
	const scale = match[2]?.toLowerCase() === "m" ? 1_000_000 : match[2]?.toLowerCase() === "k" ? 1_000 : 1;
	const value = Math.round(base * scale);
	return value > 0 ? value : null;
}

/**
 * Vision-extracted "IDs" are often display names with spaces (e.g.
 * "DeepSeek V4 Flash 0731"); real API ids are lowercase-dashed. Keep genuine
 * ids untouched, slugify display names into an id-shaped guess, and reject
 * whatever carries no usable characters.
 */
function normalizeModelId(raw: string): { modelId: string; slugged: boolean } | null {
	const trimmed = raw.trim();
	if (!trimmed || trimmed.length > 120) return null;
	if (!/\s/.test(trimmed) && /[a-zA-Z0-9]/.test(trimmed)) return { modelId: trimmed, slugged: false };
	const slug = trimmed.toLowerCase()
		.replace(/\s+/g, "-")
		.replace(/[^a-z0-9._/-]+/g, "")
		.replace(/-{2,}/g, "-")
		.replace(/^[-.]+|[-.]+$/g, "");
	if (!slug || !/[a-z0-9]/.test(slug) || slug.length > 120) return null;
	return { modelId: slug, slugged: true };
}

/**
 * Parses pasted TSV / Markdown tables (from an AI or copied out of Excel).
 * Tolerates code fences, commentary lines, Chinese or English headers, K/M
 * suffixes and currency symbols; reports unusable rows with their line number.
 */
export function parsePricedTable(text: string): { models: PricedModel[]; errors: TableRowError[] } {
	const fenced = text.match(/```[\s\S]*?```/g);
	const body = fenced ? fenced.map((block) => block.replace(/```[a-zA-Z]*\s?/g, "")).join("\n") : text;
	const lines = body.split(/\r?\n/);
	const rows: { line: number; cells: string[] }[] = [];
	lines.forEach((raw, index) => {
		const cells = tableCells(raw);
		if (cells?.length) rows.push({ line: index + 1, cells });
	});
	if (!rows.length) return { models: [], errors: [] };

	const first = rows[0].cells.map((cell) => cell.toLowerCase());
	const indexOf = (pattern: RegExp) => first.findIndex((cell) => pattern.test(cell));
	let idIdx = indexOf(HEADER_PATTERNS.id);
	const inputIdx = inputColumnIndexes(first);
	const outIdx = indexOf(HEADER_PATTERNS.output);
	const hasHeader = idIdx >= 0 && (inputIdx.input >= 0 || outIdx >= 0);
	let start = 1;
	if (!hasHeader) {
		idIdx = 0;
		start = 0;
	}
	const inIdx = inputIdx.input;
	const readIdx = hasHeader ? (inputIdx.cacheRead >= 0 ? inputIdx.cacheRead : indexOf(HEADER_PATTERNS.cacheRead)) : -1;
	const writeIdx = hasHeader ? indexOf(HEADER_PATTERNS.cacheWrite) : -1;
	const currencyIdx = hasHeader ? indexOf(HEADER_PATTERNS.currency) : 3;
	const contextIdx = hasHeader ? indexOf(HEADER_PATTERNS.context) : 4;
	const maxIdx = hasHeader ? indexOf(HEADER_PATTERNS.maxTokens) : 5;

	const models: PricedModel[] = [];
	const errors: TableRowError[] = [];
	const seen = new Set<string>();
	for (const row of rows.slice(start)) {
		const at = (index: number) => (index >= 0 ? row.cells[index] : undefined);
		const normalized = row.cells[idIdx] ? normalizeModelId(row.cells[idIdx]) : null;
		if (!normalized) {
			errors.push({ line: row.line, text: row.cells.join(" | "), reason: productMessage("runtimeContent:modelIdIsMissingOrInvalid") });
			continue;
		}
		const { modelId, slugged } = normalized;
		const input = looseNumber(at(hasHeader ? inIdx : 1) ?? "");
		const output = looseNumber(at(hasHeader ? outIdx : 2) ?? "");
		if (input === undefined && output === undefined) {
			errors.push({ line: row.line, text: modelId, reason: productMessage("runtimeContent:noRecognizablePrice") });
			continue;
		}
		const key = modelId.toLowerCase();
		if (seen.has(key)) {
			errors.push({ line: row.line, text: modelId, reason: productMessage("runtimeContent:duplicateOfAnEarlierRowIgnored") });
			continue;
		}
		seen.add(key);
		models.push({
			modelId,
			inputCost: input ?? output ?? 0,
			outputCost: output ?? input ?? 0,
			cacheReadCost: looseNumber(at(readIdx) ?? "") ?? 0,
			cacheWriteCost: looseNumber(at(writeIdx) ?? "") ?? 0,
			currency: normalizeCurrency(at(currencyIdx)) ?? "CNY",
			contextWindow: countFromCell(at(contextIdx)),
			maxTokens: countFromCell(at(maxIdx)),
			streaming: true,
			tools: true,
			vision: false,
			reasoning: false,
			note: slugged ? productMessage("runtimeContent:idFormatted") : null,
		});
	}
	return { models: dedupe(models), errors };
}

/** Rough vision-token estimate per image (OpenAI-style tiling), for the pre-call cost preview. */
export function estimateVisionTokens(width: number, height: number): number {
	if (width <= 0 || height <= 0) return 0;
	const tiles = Math.min(32, Math.ceil(width / 512) * Math.ceil(height / 512));
	return 85 + 170 * tiles;
}

/** Minimal catalog entry shape (mirrors the Rust-pruned JSON). */
export interface CatalogEntryLike {
	provider: string;
	modelId: string;
	/** In `currency`: USD unless the entry is pinned to a CNY price list. */
	inputCost: number;
	outputCost: number;
	cacheReadCost?: number | null;
	cacheWriteCost?: number | null;
	currency?: string;
	contextWindow: number;
	maxTokens: number;
	vision: boolean;
	tools: boolean;
	reasoning: boolean;
	status: string | null;
}

/**
 * Official prices rendered in CNY. USD entries are converted at the user's
 * rate; CNY-pinned entries (vendors whose CNY list we ship, e.g. Kimi) pass
 * through untouched, because models.dev already converted that list to USD —
 * converting it back at our own rate double-counts the exchange and inflates
 * every price by ~7%.
 */
export function catalogEntryToPriced(entry: CatalogEntryLike, usdCnyRate: number): PricedModel {
	const native = entry.currency === "CNY";
	const convert = (value: number) => Math.max(0, Number((native ? value : value * usdCnyRate).toFixed(6)));
	return {
		modelId: entry.modelId,
		inputCost: convert(entry.inputCost),
		outputCost: convert(entry.outputCost),
		cacheReadCost: convert(entry.cacheReadCost ?? 0),
		cacheWriteCost: convert(entry.cacheWriteCost ?? 0),
		currency: "CNY",
		contextWindow: entry.contextWindow > 0 ? entry.contextWindow : null,
		maxTokens: entry.maxTokens > 0 ? entry.maxTokens : null,
		streaming: true,
		tools: entry.tools,
		vision: entry.vision,
		reasoning: entry.reasoning,
		note: entry.status && /deprecated|retired/i.test(entry.status) ? productMessage("runtimeContent:deprecated") : productMessage("runtimeContent:officialPrice"),
	};
}

/** The price fields a catalog sync is allowed to overwrite. */
export interface SyncableModel {
	modelId: string;
	inputCost: number;
	outputCost: number;
	cacheReadCost: number;
	cacheWriteCost: number;
	currency: Currency;
}

/**
 * Refills a provider's model prices from the official catalog, resolving each
 * row by its API ID, independently of display families. Ambiguous matches are
 * skipped. Only the four price fields move: context windows
 * and capability flags stay as configured, so a stale catalog entry can never
 * invalidate a route that already works. Reports the ids that matched and the
 * ones the catalog does not know.
 */
export function syncModelPrices<P extends SyncableModel>(
	entries: { model: P }[],
	catalog: CatalogEntryLike[],
	usdCnyRate: number,
): { entries: { model: P }[]; matched: string[]; missing: string[] } {
	const matched: string[] = [];
	const missing: string[] = [];
	const synced = entries.map((entry) => {
		const modelId = entry.model.modelId.trim();
		if (!modelId) return entry;
		const exact = catalog.filter((item) => item.modelId.trim().toLowerCase() === modelId.toLowerCase());
		const candidates = exact.length ? exact : catalog.filter((item) => modelIdMatchesCatalog(modelId, item));
		const found = candidates.length === 1 ? candidates[0] : undefined;
		if (!found) {
			missing.push(modelId);
			return entry;
		}
		const priced = catalogEntryToPriced(found, usdCnyRate);
		matched.push(modelId);
		return {
			...entry,
			model: {
				...entry.model, currency: priced.currency,
				inputCost: priced.inputCost, outputCost: priced.outputCost,
				cacheReadCost: priced.cacheReadCost, cacheWriteCost: priced.cacheWriteCost,
			},
		};
	});
	return { entries: synced, matched, missing };
}
