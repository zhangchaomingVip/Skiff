import { i18n } from "../i18n/core";
import type { Extension } from "@codemirror/state";
import { StreamLanguage } from "@codemirror/language";

/** Grammars load on demand; related variants and embedded languages may share chunks. */
export const codeLanguages: { id: string; label: string; load: () => Promise<Extension> }[] = [
	{ id: "text", get label() { return i18n.t("readers:plainText"); }, load: async () => [] },
	{ id: "java", label: "Java", load: () => import("@codemirror/lang-java").then((m) => m.javaLanguage) },
	{ id: "python", label: "Python", load: () => import("@codemirror/lang-python").then((m) => m.pythonLanguage) },
	{ id: "javascript", label: "JavaScript", load: () => import("@codemirror/lang-javascript").then((m) => m.javascriptLanguage) },
	{ id: "jsx", label: "JSX", load: () => import("@codemirror/lang-javascript").then((m) => m.jsxLanguage) },
	{ id: "typescript", label: "TypeScript", load: () => import("@codemirror/lang-javascript").then((m) => m.typescriptLanguage) },
	{ id: "tsx", label: "TSX", load: () => import("@codemirror/lang-javascript").then((m) => m.tsxLanguage) },
	{ id: "json", label: "JSON", load: () => import("@codemirror/lang-json").then((m) => m.jsonLanguage) },
	{ id: "html", label: "HTML", load: () => import("@codemirror/lang-html").then((m) => m.htmlLanguage) },
	{ id: "css", label: "CSS", load: () => import("@codemirror/lang-css").then((m) => m.cssLanguage) },
	{ id: "markdown", label: "Markdown", load: () => import("@codemirror/lang-markdown").then((m) => m.markdownLanguage) },
	{ id: "rust", label: "Rust", load: () => import("@codemirror/lang-rust").then((m) => m.rustLanguage) },
	{ id: "go", label: "Go", load: () => import("@codemirror/lang-go").then((m) => m.goLanguage) },
	{ id: "cpp", label: "C / C++", load: () => import("@codemirror/lang-cpp").then((m) => m.cppLanguage) },
	{ id: "sql", label: "SQL", load: () => import("@codemirror/lang-sql").then((m) => m.StandardSQL.language) },
	{ id: "yaml", label: "YAML", load: () => import("@codemirror/lang-yaml").then((m) => m.yamlLanguage) },
	{ id: "csharp", label: "C#", load: async () => {
		const mode = await import("@codemirror/legacy-modes/mode/clike");
		return StreamLanguage.define(mode.csharp);
	} },
	{ id: "shell", label: "Shell", load: async () => {
		const mode = await import("@codemirror/legacy-modes/mode/shell");
		return StreamLanguage.define(mode.shell);
	} },
	{ id: "powershell", label: "PowerShell", load: async () => {
		const mode = await import("@codemirror/legacy-modes/mode/powershell");
		return StreamLanguage.define(mode.powerShell);
	} },
	{ id: "toml", label: "TOML", load: async () => {
		const mode = await import("@codemirror/legacy-modes/mode/toml");
		return StreamLanguage.define(mode.toml);
	} },
];

const extensions: Record<string, string> = {
	java: "java", py: "python", pyw: "python", pyi: "python",
	js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "jsx",
	ts: "typescript", mts: "typescript", cts: "typescript", tsx: "tsx",
	json: "json", html: "html", htm: "html", css: "css",
	md: "markdown", markdown: "markdown", mdown: "markdown", mkd: "markdown",
	rs: "rust", go: "go", c: "cpp", h: "cpp", cpp: "cpp", cc: "cpp", cxx: "cpp", hpp: "cpp", cs: "csharp",
	sql: "sql", yaml: "yaml", yml: "yaml", toml: "toml", sh: "shell", bash: "shell", zsh: "shell", ps1: "powershell", psm1: "powershell", psd1: "powershell",
};

export function codeLanguageForPath(path: string) {
	const name = path.replaceAll("\\", "/").split("/").pop()?.toLowerCase() ?? "";
	if ([".bashrc", ".bash_profile", ".zshrc"].includes(name)) return "shell";
	return name.includes(".") ? extensions[name.split(".").pop()!] ?? "text" : "text";
}

/** Identify content changes without retaining every opened document in the navigation cache. */
export function codeFingerprint(content: string) {
	let hash = 2166136261;
	for (let index = 0; index < content.length; index++) hash = Math.imul(hash ^ content.charCodeAt(index), 16777619);
	return `${content.length}:${hash >>> 0}`;
}
