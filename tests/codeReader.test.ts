import assert from "node:assert/strict";
import test from "node:test";
import { EditorState } from "@codemirror/state";
import { codeFingerprint, codeLanguageForPath, codeLanguages } from "../src/workbench/codeLanguages";
import { readOnlyCode } from "../src/workbench/codeReaderExtensions";

test("code language selection is deterministic for Java, Python, module files and Windows paths", () => {
	for (const [path, language] of Object.entries({
		"D:\\project\\Greeter.JAVA": "java", "tools/greeter.py": "python", "types.pyi": "python", "app.pyw": "python",
		"page.tsx": "tsx", "view.jsx": "jsx", "index.mjs": "javascript", "index.cts": "typescript", "types.d.ts": "typescript",
		"settings.json": "json", "query.sql": "sql", "styles.css": "css", "index.html": "html", "README.MD": "markdown",
		"config.yml": "yaml", "Cargo.toml": "toml", "main.rs": "rust", "main.go": "go", "main.cpp": "cpp", "model.cs": "csharp",
		".bashrc": "shell", "build.sh": "shell", "script.ps1": "powershell", "file.unknown": "text", "LICENSE": "text", "sneaky.py.txt": "text",
	})) assert.equal(codeLanguageForPath(path), language, path);
});

test("every offered grammar loads as an editor extension without language servers", async () => {
	for (const language of codeLanguages) {
		const extension = await language.load();
		assert.doesNotThrow(() => EditorState.create({ doc: "example", extensions: [readOnlyCode, extension] }), language.id);
	}
});

test("read-only state blocks insertion, replacement, deletion and mixed edit transactions while allowing selection", () => {
	const source = "public class Greeter {\n\t// 你好\n}\n";
	const state = EditorState.create({ doc: source, extensions: readOnlyCode });
	assert.equal(state.readOnly, true);
	for (const changes of [{ from: 0, insert: "injected" }, { from: 0, to: state.doc.length }, { from: 7, to: 12, insert: "changed" }, [{ from: 0, insert: "a" }, { from: 20, to: 22 }]]) {
		assert.equal(state.update({ changes }).state.doc.toString(), source);
	}
	assert.equal(state.update({ selection: { anchor: 7, head: 12 } }).state.selection.main.to, 12);
});

test("content identity distinguishes equal-length external edits and line ending changes", () => {
	assert.notEqual(codeFingerprint("value = 1"), codeFingerprint("value = 2"));
	assert.notEqual(codeFingerprint("a\r\nb"), codeFingerprint("a\nb"));
	assert.equal(codeFingerprint("内容\n\tcode"), codeFingerprint("内容\n\tcode"));
});
