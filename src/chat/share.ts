import { i18n } from "../i18n/core";
import type { ChatMessage, ContentBlock } from "./types";

function indentQuote(text: string): string {
	return text.split("\n").map((line) => `> ${line}`).join("\n");
}

function blockToMarkdown(block: ContentBlock): string {
	switch (block.kind) {
		case "text":
			return block.text;
		case "image":
			return `![${i18n.t("flow:shareImage")}](data:${block.mimeType};base64,${block.data})`;
		case "thinking":
			return `**${i18n.t("flow:shareThinking")}**\n\n${indentQuote(block.text)}`;
		case "tool":
			return `**${i18n.t("flow:shareTool", { name: block.name })}**\n\n\`\`\`json\n${block.argsText || "{}"}\n\`\`\``;
		case "toolResult":
			return `**${i18n.t("flow:shareResult", { name: block.name, failed: block.isError ? i18n.t("flow:shareFailed") : "" })}**\n\n${block.diff ? `${block.text}\n\n\`\`\`diff\n${block.diff}\n\`\`\`` : block.text}`;
	}
}

/** Convert one rendered message into the Markdown used by the share action. */
export function messageToShareMarkdown(message: ChatMessage): string {
	return message.blocks.map(blockToMarkdown).filter(Boolean).join("\n\n").trim();
}

/** Create a complete, portable transcript without exposing session file paths. */
export function conversationToShareMarkdown(title: string | undefined, messages: ChatMessage[]): string {
	const heading = title?.replace(/\s+/g, " ").trim() || i18n.t("flow:shareChat");
	const sections = messages.map((message) => {
		const content = messageToShareMarkdown(message);
		if (!content) return "";
		return `## ${message.role === "user" ? i18n.t("flow:shareYou") : "Skiff"}\n\n${content}`;
	}).filter(Boolean);
	return [`# ${heading}`, ...sections].join("\n\n").trim() + "\n";
}
