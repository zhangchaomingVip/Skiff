export type FileType = "markdown" | "python" | "javascript" | "typescript" | "json" | "yaml" | "html" | "css" | "docker" | "config" | "shell" | "java" | "rust" | "go" | "cpp" | "sql" | "image" | "text" | "file";

const extensions: Record<string, FileType> = {
	md: "markdown", markdown: "markdown", mdown: "markdown", mkd: "markdown",
	py: "python", pyw: "python", pyi: "python",
	js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "javascript",
	ts: "typescript", mts: "typescript", cts: "typescript", tsx: "typescript",
	json: "json", jsonc: "json", json5: "json",
	yaml: "yaml", yml: "yaml",
	html: "html", htm: "html", vue: "html", svelte: "html",
	css: "css", scss: "css", sass: "css", less: "css",
	sh: "shell", bash: "shell", zsh: "shell", fish: "shell", ps1: "shell", psm1: "shell", psd1: "shell",
	java: "java", rs: "rust", go: "go",
	c: "cpp", h: "cpp", cpp: "cpp", cc: "cpp", cxx: "cpp", hpp: "cpp", cs: "cpp",
	sql: "sql",
	png: "image", jpg: "image", jpeg: "image", gif: "image", webp: "image", bmp: "image", svg: "image", ico: "image", avif: "image",
	txt: "text", log: "text", lock: "text",
	conf: "config", ini: "config", cfg: "config", properties: "config", toml: "config", xml: "config", env: "config",
};

/** Resolve the visual file type independently from the syntax language: config
 * filenames, extensionless Dockerfiles and compound TypeScript names matter. */
export function fileTypeForPath(path: string): FileType {
	const name = path.replaceAll("\\", "/").split("/").pop()?.toLowerCase() ?? "";
	if (name === "dockerfile" || name.endsWith(".dockerfile") || name === "containerfile") return "docker";
	if (["license", "licence", "notice", "authors", "changelog", "readme"].includes(name)) return "text";
	if ([".bashrc", ".bash_profile", ".zshrc", ".profile"].includes(name)) return "shell";
	if (name === ".env" || name.startsWith(".env.") || name.startsWith("env.")) return "config";
	if ([".editorconfig", ".gitattributes", ".gitignore", ".npmrc", ".nvmrc", ".prettierrc"].includes(name) || name.startsWith("eslint.config.")) return "config";
	if (!name.includes(".")) return "file";
	return extensions[name.split(".").pop()!] ?? "file";
}
