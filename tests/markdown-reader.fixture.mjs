export const documentText = `# 前端联调跟进

本文记录专家库与档案模块的联调进度、接口约定与待办事项。阅读关联文档时，可以沿链接查看细节，再回到当前进度。

> 更新于 2026-12-04 · 本轮重点：关联项目字段与权限边界。

## A. 专家库 / 档案「关联项目」

**结论：契约已有，现网未通。** 待合入档案 \`related_projects[]\`、专家库 \`related_project_count\`，以及统计接口中的关联项目筛选条件。

| 缺口 | 来源 | 说明 |
| --- | --- | --- |
| 专家档案 | [接口约定](./api.md#字段说明) | 补齐关联项目列表与计数，保留只读入口 |
| 关联关系 | [发布契约](../release.md) | 回填历史关系，由业务流程统一维护 |
| 展示逻辑 | [验收清单](#验收清单) | 区分档案项目与飞书群的引导文案 |

档案目标：\`GET /admin/experts/{id}/archive\` 返回关联项目的名称、状态与加入时间。${"这是一段用于验证中文长文自动换行的说明，阅读时无需左右拖动页面。".repeat(5)}

**合入顺序：** JoinDao → 后端字段 → platform UI → 回写接口文档。

## B. 接口与实现

~~~ts
type RelatedProject = {
	id: string;
	title: string;
	joinedAt: string;
};

const archive = await client.get<RelatedProject[]>("/admin/experts/{id}/archive");
~~~

![模块关系图](./images/flow.svg)

## 验收清单

- [x] **验收**通过：基础字段与列表展示。
- [ ] 验收通过后，补充空列表和权限不足的状态。
- [ ] 点击关联项目可以查看详情，并返回原阅读位置。

[查看接口约定](./api.md#字段说明) · [官方说明](https://example.com/docs) · [失效章节](#不存在) · [失效文件](./missing.md)

${Array.from({ length: 10 }, (_, index) => `## ${index + 1}. 联调记录\n\n${"验收记录：检查字段、错误提示和中文长文本，保持一致的阅读体验。".repeat(8)}\n\n- 正常路径已完成。\n- 异常路径待复核。`).join("\n\n")}

## 重复标题

第一节。

## 重复标题

第二节。

[返回开头](#前端联调跟进) · [不支持的链接](javascript:alert(1)) · [越界文件](../../private.md)

<script>window.__unsafeDocumentExecuted = true</script>
`;

export const diagram = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="132" viewBox="0 0 640 132"><rect width="640" height="132" rx="12" fill="#edf4fb"/><g fill="#fff" stroke="#9ab2cb"><rect x="24" y="38" width="160" height="56" rx="8"/><rect x="240" y="38" width="160" height="56" rx="8"/><rect x="456" y="38" width="160" height="56" rx="8"/></g><g fill="#243c55" font-family="Segoe UI, sans-serif" font-size="18" text-anchor="middle"><text x="104" y="72">Archive</text><text x="320" y="72">Related projects</text><text x="536" y="72">Platform UI</text></g><path d="M184 66h50m-8-6 8 6-8 6m174-6h50m-8-6 8 6-8 6" fill="none" stroke="#617f9e" stroke-width="2"/></svg>`;

export const readerFiles = {
	"docs/followup.md": documentText,
	"docs/api.md": `# 接口约定\n\n${"接口说明。".repeat(120)}\n\n## 字段说明\n\n| 字段 | 含义 |\n| --- | --- |\n| related_projects | 关联项目列表 |\n\n${"字段说明与边界验证。\n\n".repeat(80)}\n[发布契约](../release.md)`,
	"release.md": "# 发布契约\n\n[第四篇文档](docs/last.md)\n\n确认合入顺序。",
	"docs/last.md": "# 第四篇文档\n\n验证标签淘汰后的返回。",
	"docs/empty.md": "",
	"docs/large.md": "# 大型文档\n\n" + "large document content ".repeat(15000),
	"docs/plain.ts": "const message = 'source stays source';\n".repeat(80),
};

/** Only the preview bridge is changed; no native files, credentials or desktop storage are touched. */
export function installReaderFixture(win, files, imageBase64) {
	const original = win.__TAURI_INTERNALS__.invoke;
	win.readerFixture = { files, reads: [], urls: [], failNext: false };
	win.__TAURI_INTERNALS__.invoke = async (command, args) => {
		if (command === "list_project_directory") return { path: args.path, entries: args.path === "docs" ? ["followup.md", "api.md", "empty.md", "large.md", "plain.ts"].map((name) => ({ name, path: `docs/${name}`, kind: "file" })) : !args.path ? [{ name: "docs", path: "docs", kind: "directory" }, { name: "release.md", path: "release.md", kind: "file" }] : [], truncated: false };
		if (command === "read_project_file") {
			win.readerFixture.reads.push({ ...args });
			if (win.readerFixture.failNext) { win.readerFixture.failNext = false; throw new Error("测试：文件不可访问"); }
			if (args.path === "docs/images/flow.svg") return { path: args.path, kind: "image", content: imageBase64, mimeType: "image/svg+xml", size: 1000, version: "image-1" };
			if (!(args.path in files)) throw new Error("文件不存在");
			return { path: args.path, kind: "text", content: files[args.path], size: files[args.path].length, version: "reader-1" };
		}
		if (command === "open_url") { win.readerFixture.urls.push(args.url); return; }
		return original(command, args);
	};
}

export async function renderChatMarkdown(text, streaming = false) {
	const [{ createElement }, { createRoot }, { Markdown }] = await Promise.all([import("react"), import("react-dom/client"), import("../src/components/Markdown")]);
	document.getElementById("root").hidden = true;
	const container = document.createElement("div");
	container.className = "msg assistant reader-chat-fixture";
	document.body.append(container);
	const root = createRoot(container);
	root.render(createElement(Markdown, { text, streaming }));
}
