import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { HighlightStyle } from "@codemirror/language";
import { tags } from "@lezer/highlight";
import type { Language } from "../i18n/language";

/** Both native input and command transactions are read-only, including paste/cut/drop. */
export const readOnlyCode = [
	EditorState.readOnly.of(true),
	EditorView.editable.of(false),
	EditorState.changeFilter.of(() => false),
	EditorView.contentAttributes.of({ tabindex: "0", role: "textbox", "aria-readonly": "true", "aria-multiline": "true" }),
];

export const codeHighlight = HighlightStyle.define([
	{ tag: [tags.keyword, tags.modifier, tags.operatorKeyword], class: "code-token-keyword" },
	{ tag: [tags.string, tags.special(tags.string), tags.regexp], class: "code-token-string" },
	{ tag: [tags.number, tags.bool, tags.null], class: "code-token-number" },
	{ tag: [tags.comment, tags.docComment], class: "code-token-comment" },
	{ tag: [tags.typeName, tags.className], class: "code-token-type" },
	{ tag: [tags.function(tags.variableName), tags.function(tags.propertyName), tags.definition(tags.variableName)], class: "code-token-function" },
	{ tag: tags.constant(tags.variableName), class: "code-token-constant" },
	{ tag: tags.operator, class: "code-token-operator" },
	{ tag: [tags.propertyName, tags.attributeName], color: "var(--syn-attr)" },
	{ tag: tags.annotation, class: "code-token-annotation" },
	{ tag: [tags.meta, tags.processingInstruction], color: "var(--syn-meta)" },
	{ tag: [tags.tagName, tags.standard(tags.variableName)], color: "var(--syn-builtin)" },
	{ tag: tags.heading, color: "var(--syn-title)", fontWeight: "600" },
	{ tag: tags.link, color: "var(--accent)", textDecoration: "underline" },
	{ tag: tags.strong, fontWeight: "600" },
	{ tag: tags.emphasis, fontStyle: "italic" },
]);

// CodeMirror inserts unlayered styles. Its theme API applies the same Skiff tokens
// without relying on layered CSS to override the editor's default rules.
export const codeTheme = EditorView.theme({
	".code-token-function": { color: "var(--syn-title)" },
	".code-token-type": { color: "var(--syn-builtin)" },
	".code-token-constant": { color: "var(--syn-attr)" },
	".code-token-operator": { color: "var(--syn-keyword)" },
	".code-token-annotation": { color: "var(--syn-number)" },
	".code-token-comment": { color: "var(--syn-comment)", fontStyle: "italic" },
	".code-token-number": { color: "var(--syn-number)" },
	".code-token-string": { color: "var(--syn-string)" },
	".code-token-keyword": { color: "var(--syn-keyword)" },
	"&": { height: "100%", color: "var(--text)", backgroundColor: "var(--bg)", fontSize: "var(--font-size-md)" },
	"&.cm-focused": { outline: "none" },
	".cm-scroller": { overflow: "auto", fontFamily: "var(--font-family-mono)", lineHeight: "1.65", overscrollBehavior: "contain" },
	".cm-content": { padding: "var(--space-3) 0", caretColor: "transparent" },
	".cm-line": { padding: "0 var(--space-4)" },
	".cm-content:focus-visible": { outline: "none" },
	".cm-gutters": { backgroundColor: "var(--panel-2)", color: "var(--muted)", borderRight: "1px solid var(--border)" },
	".cm-lineNumbers .cm-gutterElement": { minWidth: "3em", padding: "0 var(--space-2) 0 var(--space-3)" },
	".cm-foldGutter .cm-gutterElement": { padding: "0 var(--space-1)", cursor: "pointer" },
	".cm-activeLine, .cm-activeLineGutter": { backgroundColor: "var(--selected)" },
	"&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": { backgroundColor: "var(--selection)" },
	".cm-cursor, .cm-dropCursor": { borderLeftColor: "transparent" },
	".cm-matchingBracket": { backgroundColor: "var(--selected)", outline: "1px solid var(--accent)" },
	".cm-nonmatchingBracket": { outline: "1px solid var(--danger)" },
	".cm-foldPlaceholder": { color: "var(--secondary)", backgroundColor: "var(--panel-2)", border: "1px solid var(--border)", borderRadius: "var(--radius-base)", padding: "0 var(--space-2)", cursor: "pointer" },
	".cm-panels": { backgroundColor: "var(--panel-2)", color: "var(--text)", fontFamily: "var(--font-family-base)" },
	".cm-panels-top": { borderBottom: "1px solid var(--border)" },
	".cm-panels-bottom": { borderTop: "1px solid var(--border)" },
	".cm-search": { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "var(--space-2)", padding: "var(--space-2) var(--space-8) var(--space-2) var(--space-3)", fontSize: "var(--font-size-sm)" },
	".cm-search label": { display: "inline-flex", alignItems: "center", gap: "var(--space-1)", whiteSpace: "nowrap" },
	".cm-search input[type=checkbox]": { accentColor: "var(--accent)", margin: "0" },
	".cm-searchMatch": { backgroundColor: "var(--selection)", outline: "1px solid var(--border)" },
	".cm-searchMatch-selected": { backgroundColor: "var(--accent)", color: "var(--action-foreground)" },
	".cm-textfield": { background: "var(--bg)", color: "var(--text)", border: "1px solid var(--border)", borderRadius: "var(--radius-base)", font: "inherit", padding: "var(--space-1) var(--space-2)", maxWidth: "100%", minWidth: "0" },
	".cm-button": { background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)", borderRadius: "var(--radius-base)", font: "inherit", textTransform: "none", padding: "var(--space-1) var(--space-2)", cursor: "pointer" },
	".cm-button:hover": { background: "var(--hover)" },
	".cm-button:focus-visible, .cm-textfield:focus-visible": { outline: "2px solid var(--accent)", outlineOffset: "2px" },
	".cm-panel.cm-goto-line": { padding: "var(--space-2) var(--space-3)", fontSize: "var(--font-size-sm)" },
	".cm-panel.cm-goto-line form": { display: "flex", alignItems: "center", flexWrap: "wrap", gap: "var(--space-2)" },
});

const chinesePhrases = {
	"Find": "查找代码", "Find next": "下一个匹配", "Find previous": "上一个匹配",
	"next": "下一个", "previous": "上一个", "all": "选择全部匹配", "match case": "区分大小写", "regexp": "正则", "by word": "全词", "close": "关闭",
	"Go to line": "跳转到行", "go": "跳转", "Fold line": "折叠此段", "Unfold line": "展开此段", "unfold": "展开代码",
	"No matches found": "没有找到匹配内容", "Selection deleted": "选择已清除",
	"current match": "当前匹配", "on line": "所在行",
};

/** Keep this facet's identity stable: replacing it makes CodeMirror rebuild all
 * panels and resolve an open goto dialog as cancelled. Phrase lookups stay live. */
export function codePhrases(language: () => Language) {
	const phrases: Record<string, string> = {};
	for (const [key, chinese] of Object.entries(chinesePhrases)) Object.defineProperty(phrases, key, { enumerable: true, get: () => language() === "zh-CN" ? chinese : key });
	return EditorState.phrases.of(phrases);
}

export const codeAccessibility = (language: Language) => EditorView.contentAttributes.of({ "aria-label": language === "zh-CN" ? "源码内容" : "Source code" });

/** CodeMirror localizes panels on creation only. Update their labels in place:
 * keep the input nodes, unsubmitted query/line, selection and keyboard focus. */
export function refreshCodePanelLabels(view: EditorView): void {
	const phrase = (key: string) => view.state.phrase(key);
	const search = view.dom.querySelector(".cm-search");
	const field = search?.querySelector<HTMLInputElement>('input[name="search"]');
	if (field) { field.placeholder = phrase("Find"); field.setAttribute("aria-label", phrase("Find")); }
	for (const [name, key] of [["next", "next"], ["prev", "previous"], ["select", "all"]]) {
		const button = search?.querySelector(`button[name="${name}"]`);
		if (button) button.textContent = phrase(key);
	}
	search?.querySelector('button[name="close"]')?.setAttribute("aria-label", phrase("close"));
	for (const [name, key] of [["case", "match case"], ["re", "regexp"], ["word", "by word"]]) {
		const label = search?.querySelector(`input[name="${name}"]`)?.parentElement;
		if (label?.lastChild?.nodeType === Node.TEXT_NODE) label.lastChild.textContent = phrase(key);
	}
	const line = view.dom.querySelector(".cm-goto-line");
	const label = line?.querySelector("label");
	if (label?.firstChild?.nodeType === Node.TEXT_NODE) label.firstChild.textContent = phrase("Go to line") + ": ";
	const button = line?.querySelector('button[type="submit"]');
	if (button) button.textContent = phrase("go");
	line?.querySelector(".cm-dialog-close")?.setAttribute("aria-label", phrase("close"));
}
