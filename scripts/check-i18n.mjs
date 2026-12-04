import fs from "node:fs";
import ts from "typescript";
import { zhCN, en } from "../src/i18n/resources.ts";
import { validateTranslations } from "../src/i18n/validate.ts";

const root = new URL("../", import.meta.url);
const allowed = JSON.parse(fs.readFileSync(new URL("i18n-allowlist.json", import.meta.url), "utf8"));
// Cover newly added application files automatically. Exceptions are exact
// strings with documented reasons, never excluded UI pages.
const migrated = fs.readdirSync(new URL("src/", root), { recursive: true })
	.map(file => file.replaceAll("\\", "/"))
	.filter(file => /\.tsx?$/.test(file) && !file.endsWith(".d.ts") && !file.startsWith("i18n/"))
	.map(file => `src/${file}`);
const errors = validateTranslations(zhCN, en);
for (const [file, entry] of Object.entries(allowed)) {
	if (!entry.reason?.trim() || !Array.isArray(entry.values) || !migrated.includes(file)) errors.push(`Invalid i18n exception: ${file}`);
}
const englishTerms = new Set(["Skiff", "Codex ·", "English", "MIT License · © 2026 zhangchaomingVip", "Key", "Diff", "MB", "CNY", "USD", "API Key", "tok", "Tokens", "Tavily", "Exa", "DeepSeek", "https://api.example.com/v1", "http://127.0.0.1:8080"]);
for (const file of migrated) {
	const source = ts.createSourceFile(file, fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8"), ts.ScriptTarget.Latest, true);
	const exceptions = new Set(allowed[file]?.values ?? []);
	const used = new Set();
	const visit = (node) => {
		if (file !== "src/rpc/invoke.ts" && ts.isImportDeclaration(node) && node.moduleSpecifier.text === "@tauri-apps/api/core") {
			const bindings = node.importClause?.namedBindings;
			if (bindings && (ts.isNamespaceImport(bindings) || bindings.elements.some(item => (item.propertyName ?? item.name).text === "invoke"))) errors.push(`${file}: native calls must use the localized RPC boundary`);
		}
		if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node) || ts.isJsxText(node))
			&& /\p{Script=Han}/u.test(node.text)) {
			if (exceptions.has(node.text.trim())) used.add(node.text.trim());
			else errors.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1}: hardcoded Chinese text`);
		}
		const visibleEnglish = ts.isJsxText(node) || ts.isStringLiteral(node) && (
			ts.isJsxAttribute(node.parent) && ["title", "placeholder", "aria-label"].includes(node.parent.name.getText(source))
			|| file.startsWith("src/components/") && ts.isPropertyAssignment(node.parent) && ["label", "title"].includes(node.parent.name.getText(source)));
		if (visibleEnglish && /[a-zA-Z]{2}/.test(node.text) && !englishTerms.has(node.text.trim())) errors.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1}: hardcoded English UI text`);
		ts.forEachChild(node, visit);
	};
	visit(source);
	for (const value of exceptions) if (!used.has(value)) errors.push(`Stale i18n exception: ${file}: ${value}`);
}
const catalog = JSON.parse(fs.readFileSync(new URL("src/i18n/nativeCatalog.json", root), "utf8"));
const codes = new Set();
for (const entry of catalog) {
	if (codes.has(entry.code)) errors.push(`Duplicate native message code: ${entry.code}`);
	if (!entry.source || !entry.zh || !entry.en || !entry.files?.length) errors.push(`Incomplete native message: ${entry.code}`);
	codes.add(entry.code);
}
if (errors.length) { console.error(errors.join("\n")); process.exitCode = 1; }
else console.log(`Translation resources, ${migrated.length} application files and ${codes.size} native messages passed.`);
