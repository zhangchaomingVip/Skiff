import { message as productMessage } from "../i18n/message";
import { isWordFile, readWordText, validateWordFile } from "./wordAttachments";
import { MAX_TEXT_BYTES, MAX_TEXT_FILES } from "./attachmentLimits";

export interface TextAttachment { id: string; name: string; text: string }

export async function readTextFiles(files: File[], currentCount: number): Promise<TextAttachment[]> {
	if (currentCount + files.length > MAX_TEXT_FILES) throw new Error(productMessage("flow:fileLimit", { count: MAX_TEXT_FILES }));
	for (const file of files) {
		if (isWordFile(file)) validateWordFile(file);
		else {
			if (/\.doc$/i.test(file.name) || file.type === "application/msword") throw new Error(productMessage("flow:legacyWord", { name: file.name }));
			if (!file.size || file.size > MAX_TEXT_BYTES) throw new Error(productMessage("runtimeContent:textFilesMustBeNonemptyAndNoLarger"));
		}
	}
	return Promise.all(files.map(async (file) => {
		if (isWordFile(file)) return { id: crypto.randomUUID(), name: file.name, text: await readWordText(file) };
		const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
		if (text.includes("\0")) throw new Error(productMessage("flow:binaryFile", { name: file.name }));
		return { id: crypto.randomUUID(), name: file.name, text };
	}));
}

export interface ParsedAttachment { name: string; content: string }

/** Split a sent prompt back into prose and its appended text attachments. */
export function splitAttachments(text: string): { text: string; attachments: ParsedAttachment[] } {
	const block = /^附件：(.+)\n(`{3,})text\n([\s\S]*?)\n\2$/gm;
	const attachments: ParsedAttachment[] = [];
	let prose = "";
	let cursor = 0;
	for (const match of text.matchAll(block)) {
		prose += text.slice(cursor, match.index);
		attachments.push({ name: match[1], content: match[3] });
		cursor = (match.index ?? 0) + match[0].length;
	}
	prose += text.slice(cursor);
	return { text: prose.replace(/\n{3,}/g, "\n\n").trim(), attachments };
}

export function appendTextFiles(text: string, files: TextAttachment[]): string {
	return [text, ...files.map((file) => {
		const fence = "`".repeat(Math.max(3, ...Array.from(file.text.matchAll(/`+/g), (match) => match[0].length + 1)));
		return `附件：${file.name}\n${fence}text\n${file.text}\n${fence}`;
	})].filter(Boolean).join("\n\n");
}
