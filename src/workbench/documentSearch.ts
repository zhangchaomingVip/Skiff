export type DocumentSearch = { ranges: Range[]; truncated: boolean };

/** Search rendered text across inline emphasis/highlighting, without matching toolbar labels or Markdown syntax. */
export function findDocumentText(article: HTMLElement, query: string, limit = 1000): DocumentSearch {
	if (!query) return { ranges: [], truncated: false };
	const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT);
	const nodes: { node: Text; start: number; end: number }[] = [];
	let corpus = "";
	let block: Element | null = null;
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		const parent = node.parentElement;
		if (!parent || parent.closest("[data-document-search-skip], button")) continue;
		const nextBlock = parent.closest("p, h1, h2, h3, h4, h5, h6, li, td, th, pre, blockquote");
		if (nextBlock !== block) corpus += "\n";
		block = nextBlock;
		const start = corpus.length;
		corpus += node.textContent ?? "";
		nodes.push({ node: node as Text, start, end: corpus.length });
	}
	const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu");
	const ranges: Range[] = [];
	let cursor = 0;
	for (const match of corpus.matchAll(pattern)) {
		if (ranges.length === limit) return { ranges, truncated: true };
		const start = match.index!;
		const end = start + match[0].length;
		while (cursor < nodes.length && nodes[cursor].end <= start) cursor++;
		const first = nodes[cursor];
		let lastIndex = cursor;
		while (lastIndex < nodes.length && nodes[lastIndex].end < end) lastIndex++;
		const last = nodes[lastIndex];
		if (!first || !last) continue;
		const range = document.createRange();
		range.setStart(first.node, Math.max(0, start - first.start));
		range.setEnd(last.node, end - last.start);
		ranges.push(range);
	}
	return { ranges, truncated: false };
}
