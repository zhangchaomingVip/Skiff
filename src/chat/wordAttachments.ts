import { message as productMessage } from "../i18n/message";
import { MAX_WORD_BYTES, MAX_TEXT_BYTES } from "./attachmentLimits";

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export function isWordFile(file: Pick<File, "name" | "type">): boolean {
	return /\.docx$/i.test(file.name) || file.type === DOCX_MIME;
}

export function validateWordFile(file: File): void {
	if (!file.size || file.size > MAX_WORD_BYTES) throw new Error(productMessage("flow:wordSize", { name: file.name }));
}

/** Read document text locally; the original binary and embedded images are not sent. */
export async function readWordText(file: File): Promise<string> {
	validateWordFile(file);
	let text: string;
	try {
		// Use the browser build in both WebView and tests; load it only for Word files.
		const { default: mammoth } = await import("mammoth/mammoth.browser.js");
		const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
		text = result.value.trim();
	} catch {
		throw new Error(productMessage("flow:wordRead", { name: file.name }));
	}
	if (!text || text.includes("\0")) throw new Error(productMessage("flow:wordEmpty", { name: file.name }));
	if (new TextEncoder().encode(text).byteLength > MAX_TEXT_BYTES) throw new Error(productMessage("flow:wordTextSize", { name: file.name }));
	return text;
}
