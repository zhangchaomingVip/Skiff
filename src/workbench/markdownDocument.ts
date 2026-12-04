import type { Root, RootContent } from "mdast";

export const isMarkdownFile = (path: string) => /\.(md|markdown|mdown|mkd)$/i.test(path);

export type DocumentLinkError = "invalidUrl" | "unsupportedLink" | "invalidEncoding" | "outsideProject";
export type DocumentTarget = { kind: "web"; url: string } | { kind: "file"; path: string; fragment: string } | { kind: "blocked"; reason: DocumentLinkError };

/** Resolve against the document, never the WebView URL. Native reads still enforce canonical project containment. */
export function resolveDocumentTarget(currentPath: string, href: string): DocumentTarget {
	const value = href.trim();
	if (/^https?:\/\//i.test(value)) {
		try { return { kind: "web", url: new URL(value).href }; }
		catch { return { kind: "blocked", reason: "invalidUrl" }; }
	}
	const blocked: DocumentTarget = { kind: "blocked", reason: "unsupportedLink" };
	if (/^[a-z][a-z\d+.-]*:/i.test(value) || /^[\\/]/.test(value) || /[\u0000-\u001f\u007f]/.test(value)) return blocked;
	const hash = value.indexOf("#");
	let fragment: string;
	let pathname: string;
	try {
		fragment = hash < 0 ? "" : decodeURIComponent(value.slice(hash + 1));
		pathname = decodeURIComponent((hash < 0 ? value : value.slice(0, hash)).split("?")[0]).replaceAll("\\", "/");
	} catch { return { kind: "blocked", reason: "invalidEncoding" }; }
	if (/^[\/]|[:\u0000-\u001f\u007f]/.test(pathname) || /[\u0000-\u001f\u007f]/.test(fragment)) return blocked;
	if (!pathname) return { kind: "file", path: currentPath, fragment };
	const parts = currentPath.replaceAll("\\", "/").split("/").slice(0, -1);
	for (const part of pathname.split("/")) {
		if (!part || part === ".") continue;
		if (part === "..") {
			if (!parts.length) return { kind: "blocked", reason: "outsideProject" };
			parts.pop();
		} else parts.push(part);
	}
	return parts.length ? { kind: "file", path: parts.join("/"), fragment } : blocked;
}

function headingText(node: RootContent): string {
	if ("value" in node) return node.value;
	if (node.type === "image" || node.type === "imageReference") return node.alt ?? "";
	return "children" in node ? node.children.map(headingText).join("") : "";
}

/** Stable, Unicode-friendly fragments; IDs stay scoped away from application controls. */
export function remarkDocumentHeadings() {
	return (tree: Root) => {
		const used = new Set<string>();
		const visit = (node: Root | RootContent) => {
			if (node.type === "heading") {
				const base = headingText(node).toLowerCase().replace(/[^\p{L}\p{N}\p{M}_\-\s]/gu, "").replace(/\s/g, "-");
				let slug = base;
				let suffix = 0;
				while (used.has(slug)) slug = `${base}-${++suffix}`;
				used.add(slug);
				node.data = { ...node.data, hProperties: { ...node.data?.hProperties, id: `document-${slug}`, "data-document-fragment": slug } };
			}
			if ("children" in node) node.children.forEach(visit);
		};
		visit(tree);
	};
}
