import assert from "node:assert/strict";
import test from "node:test";
import { unified } from "unified";
import remarkParse from "remark-parse";
import { isMarkdownFile, remarkDocumentHeadings, resolveDocumentTarget } from "../src/workbench/markdownDocument";

test("document links resolve against their containing folder, retaining Unicode fragments", () => {
	for (const href of ["../api/接口.md#字段", "..\\api\\接口.md#%E5%AD%97%E6%AE%B5", "../api/%E6%8E%A5%E5%8F%A3.md?view=1#字段"]) {
		assert.deepEqual(resolveDocumentTarget("docs/feature/task.md", href), { kind: "file", path: "docs/api/接口.md", fragment: "字段" });
	}
	assert.deepEqual(resolveDocumentTarget("docs/task.md", "#重复-1"), { kind: "file", path: "docs/task.md", fragment: "重复-1" });
	assert.deepEqual(resolveDocumentTarget("docs/task.md", "./images/a%20b.png"), { kind: "file", path: "docs/images/a b.png", fragment: "" });
	assert.deepEqual(resolveDocumentTarget("docs/task.md", "https://example.com/page#heading"), { kind: "web", url: "https://example.com/page#heading" });
});

test("document resource paths reject escape, Windows absolute paths and executable schemes", () => {
	for (const href of ["../../secret.md", "..%2f..%2fsecret.md", "/etc/passwd", "//example.com/x", "\\\\server\\x", "%2f%2fserver/x", "D:\\secret.md", "D%3A/secret.md", "file:///D:/secret.md", "javascript:alert(1)", "data:text/html,hello", "vbscript:x", "blob:https://example.com/1", "a%00b.png", "#bad%00anchor", "%broken", "https://"]) {
		assert.equal(resolveDocumentTarget("docs/task.md", href).kind, "blocked", href);
	}
});

test("document headings create distinct anchors for duplicates, formatted Chinese and literal suffixes", () => {
	const processor = unified().use(remarkParse).use(remarkDocumentHeadings);
	const tree = processor.runSync(processor.parse("# 方案 **说明**\n\n## API `字段`\n\n## 重复\n\n## 重复\n\n## 重复-1\n\nSetext 标题\n---\n\n```md\n# 不是标题\n```"));
	const headings = tree.children.filter((node) => node.type === "heading");
	assert.deepEqual(headings.map((node) => node.data?.hProperties?.id), ["document-方案-说明", "document-api-字段", "document-重复", "document-重复-1", "document-重复-1-1", "document-setext-标题"]);
});

test("Markdown extensions are case-insensitive and do not include executable MDX", () => {
	for (const path of ["README.md", "docs/NOTES.MD", "spec.markdown", "guide.mdown", "guide.mkd"]) assert.equal(isMarkdownFile(path), true);
	for (const path of ["README.md.ts", "thing.mdx", "file.txt"]) assert.equal(isMarkdownFile(path), false);
});
