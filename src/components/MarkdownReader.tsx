import { useTranslation } from "../i18n/react";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { invoke } from "../rpc/invoke";
import ReactMarkdown, { defaultUrlTransform, type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import type { PluggableList } from "unified";
import { remarkDocumentHeadings, resolveDocumentTarget, type DocumentLinkError } from "../workbench/markdownDocument";
import { readFile } from "../workbench/projectWorkbench";
import { findDocumentText, type DocumentSearch } from "../workbench/documentSearch";
import { usePreviewScroll, type PreviewScroll } from "../workbench/usePreviewScroll";
import { MarkdownCodeBlock } from "./MarkdownCodeBlock";
import { CopyButton } from "./CopyButton";
import { ImagePreview } from "./ImagePreview";
import { Button, Input } from "./ui";
import "./markdown-reader.css";

export type ReaderState = PreviewScroll & { outline: boolean; query: string; finding: boolean };
type Heading = { id: string; text: string; level: number; element: HTMLElement };

function DocumentImage({ src, alt, root, path }: { src: string; alt: string; root: string; path: string }) {
	const { t } = useTranslation("readers");
	const target = useMemo(() => resolveDocumentTarget(path, src), [path, src]);
	const [image, setImage] = useState<{ url?: string; error?: DocumentLinkError | "imageTooLarge" | "imageUnsupported" | "imageMissing" | "imageFailed" }>();
	useEffect(() => {
		let active = true;
		setImage(undefined);
		if (target.kind === "blocked") { setImage({ error: target.reason }); return; }
		if (target.kind === "web") { setImage({ url: target.url }); return; }
		void readFile(root, target.path).then((result) => {
			if (!active) return;
			setImage(result.kind === "image" && result.content && result.mimeType ? { url: `data:${result.mimeType};base64,${result.content}` } : { error: result.kind === "tooLarge" ? "imageTooLarge" : "imageUnsupported" });
		}).catch(() => { if (active) setImage({ error: "imageMissing" }); });
		return () => { active = false; };
	}, [root, target]);
	return <span className="document-image" data-document-search-skip onError={() => setImage({ error: "imageFailed" })}>
		{image?.url ? <ImagePreview src={image.url} alt={alt || t("documentImage")} /> : <span className="document-image-state" role="status">{alt || t("image")} · {t(image?.error ?? "loading")}</span>}
	</span>;
}

const plugins: PluggableList = [[remarkGfm, { singleTilde: false }], remarkDocumentHeadings];

const DocumentContent = memo(function DocumentContent({ text, root, path, onLink }: { text: string; root: string; path: string; onLink: (href: string) => void }) {
	const { t } = useTranslation("readers");
	const components = useMemo<Components>(() => ({
		pre: ({ children }) => <MarkdownCodeBlock collapsible={false}>{children}</MarkdownCodeBlock>,
		code: ({ children, className }) => <code className={className ?? "inline-code"}>{children}</code>,
		a: ({ children, href }) => {
			const target = resolveDocumentTarget(path, href ?? "");
			const safeHref = target.kind === "web" ? target.url : "#document-link";
			return <a href={safeHref} title={href} onClick={(event) => { event.preventDefault(); onLink(href ?? ""); }} onAuxClick={(event) => { event.preventDefault(); if (event.button === 1) onLink(href ?? ""); }}>{children}</a>;
		},
		img: ({ src, alt }) => src ? <DocumentImage src={src} alt={alt ?? ""} root={root} path={path} /> : null,
		table: ({ children }) => <div className="table-scroll" tabIndex={0} role="region" aria-label={t("table")}><table>{children}</table></div>,
	}), [root, path, onLink, t]);
	// Unsafe URLs are retained only as inert link labels so clicking can explain why they cannot open.
	// Images are independently resolved and validated before any resource is requested.
	return <ReactMarkdown remarkPlugins={[...plugins]} components={components} urlTransform={(url, key) => key === "href" || key === "src" ? url : defaultUrlTransform(url)}>{text}</ReactMarkdown>;
});

export function MarkdownReader({ text, root, path, state, anchor, onAnchorHandled, onOpen, focused, onFocusReading }: {
	text: string; root: string; path: string; state: ReaderState;
	anchor?: { fragment: string; serial: number }; onAnchorHandled: () => void;
	onOpen: (path: string, fragment: string) => void; focused: boolean; onFocusReading: () => void;
}) {
	const { t } = useTranslation("readers");
	const { ref: scroll, stopRestore } = usePreviewScroll(state);
	const article = useRef<HTMLElement>(null);
	const searchInput = useRef<HTMLInputElement>(null);
	const findButton = useRef<HTMLButtonElement>(null);
	const outlineButton = useRef<HTMLButtonElement>(null);
	const [outline, setOutline] = useState(state.outline);
	const [finding, setFinding] = useState(state.finding);
	const [query, setQuery] = useState(state.query);
	const [headings, setHeadings] = useState<Heading[]>([]);
	const [currentHeading, setCurrentHeading] = useState("");
	const [notice, setNotice] = useState<{ key: DocumentLinkError | "browserFailed" } | { key: "sectionMissing"; fragment: string }>();
	const [matches, setMatches] = useState<DocumentSearch & { query: string }>({ ranges: [], truncated: false, query });
	const [matchIndex, setMatchIndex] = useState(0);
	useLayoutEffect(() => {
		setHeadings(Array.from(article.current?.querySelectorAll<HTMLElement>("[data-document-fragment]") ?? []).map((element) => ({ id: element.id, text: element.textContent ?? "", level: Number(element.tagName.slice(1)), element })));
	}, [text]);
	useEffect(() => {
		const element = scroll.current;
		if (!element) return;
		let frame = 0;
		const update = () => {
			frame = 0;
			const top = element.getBoundingClientRect().top + 48;
			let id = headings[0]?.id ?? "";
			for (const heading of headings) { if (heading.element.getBoundingClientRect().top > top) break; id = heading.id; }
			setCurrentHeading(id);
		};
		const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
		element.addEventListener("scroll", onScroll, { passive: true });
		update();
		return () => { element.removeEventListener("scroll", onScroll); cancelAnimationFrame(frame); };
	}, [headings, scroll]);
	const jump = useCallback((fragment: string) => {
		const element = scroll.current;
		if (!element) return;
		stopRestore.current();
		const heading = Array.from(article.current?.querySelectorAll<HTMLElement>("[data-document-fragment]") ?? []).find((item) => item.dataset.documentFragment === fragment || item.id === fragment);
		if (fragment && !heading) { setNotice({ key: "sectionMissing", fragment }); return; }
		setNotice(undefined);
		element.scrollTop = heading ? element.scrollTop + heading.getBoundingClientRect().top - element.getBoundingClientRect().top - 28 : 0;
		state.top = element.scrollTop;
		if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
	}, [scroll, stopRestore, state]);
	useEffect(() => {
		if (!anchor) return;
		jump(anchor.fragment);
		onAnchorHandled();
	}, [anchor, jump, onAnchorHandled]);
	const onLink = useCallback((href: string) => {
		const target = resolveDocumentTarget(path, href);
		if (target.kind === "blocked") { setNotice({ key: target.reason }); return; }
		if (target.kind === "web") { void invoke("open_url", { url: target.url }).catch(() => setNotice({ key: "browserFailed" })); return; }
		if (target.path === path) jump(target.fragment);
		else onOpen(target.path, target.fragment);
	}, [path, jump, onOpen]);
	const closeFind = () => { setFinding(false); state.finding = false; findButton.current?.focus(); };
	const openFind = useCallback(() => { setFinding(true); state.finding = true; requestAnimationFrame(() => { searchInput.current?.focus(); searchInput.current?.select(); }); }, [state]);
	useEffect(() => {
		const keydown = (event: KeyboardEvent) => {
			if (!scroll.current?.getClientRects().length || document.querySelector("dialog[open]") || event.defaultPrevented) return;
			if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "f") { event.preventDefault(); openFind(); }
		};
		window.addEventListener("keydown", keydown);
		return () => window.removeEventListener("keydown", keydown);
	}, [openFind, scroll]);
	useEffect(() => {
		const timer = window.setTimeout(() => {
			setMatches({ ...(article.current && finding ? findDocumentText(article.current, query) : { ranges: [], truncated: false }), query });
			setMatchIndex(0);
		}, 100);
		return () => window.clearTimeout(timer);
	}, [text, query, finding]);
	useEffect(() => {
		if (typeof Highlight === "undefined" || !CSS.highlights) return;
		CSS.highlights.set("document-find", new Highlight(...matches.ranges));
		return () => { CSS.highlights.delete("document-find"); CSS.highlights.delete("document-current"); };
	}, [matches]);
	const revealMatch = useCallback((index: number) => {
		const range = matches.ranges[index];
		const element = scroll.current;
		if (!range || !element) return;
		stopRestore.current();
		const rect = range.getBoundingClientRect();
		element.scrollTop += rect.top - element.getBoundingClientRect().top - element.clientHeight / 3;
		const local = range.startContainer.parentElement?.closest("pre, .table-scroll");
		if (local) local.scrollLeft += rect.left - local.getBoundingClientRect().left - 24;
		state.top = element.scrollTop;
		if (typeof Highlight !== "undefined" && CSS.highlights) CSS.highlights.set("document-current", new Highlight(range));
	}, [matches, scroll, stopRestore, state]);
	// Reopening a saved search restores highlights without moving the saved reading position.
	const findNext = (direction: number) => {
		if (!matches.ranges.length) return;
		const next = (matchIndex + direction + matches.ranges.length) % matches.ranges.length;
		setMatchIndex(next); revealMatch(next);
	};
	const previousQuery = useRef(query);
	useEffect(() => {
		if (matches.query !== query || previousQuery.current === query) return;
		previousQuery.current = matches.query;
		if (matches.ranges.length) revealMatch(0);
	}, [matches, query, revealMatch]);
	return <div className="markdown-reader" onKeyDown={(event) => {
		if (event.key === "Escape" && outline && !event.defaultPrevented) { event.preventDefault(); setOutline(false); state.outline = false; outlineButton.current?.focus(); }
	}}>
		<div className="document-toolbar" role="toolbar" aria-label={t("documentTools")}>
			<Button ref={outlineButton} size="compact" variant="ghost" aria-expanded={outline} onClick={() => { setOutline(!outline); state.outline = !outline; }}>{t("outline")}{headings.length > 0 && <span className="document-heading-count">{headings.length}</span>}</Button>
			<Button ref={findButton} size="compact" variant="ghost" onClick={openFind} title={t("findDocument")}>{t("find")}</Button>
			<CopyButton text={text} label={t("copyMarkdown")} />
			<Button size="compact" variant="ghost" aria-pressed={focused} onClick={onFocusReading}>{focused ? t("exitFocus") : t("focus")}</Button>
		</div>
		{finding && <div className="document-find" role="search" aria-label={t("documentSearch")} onKeyDown={(event) => {
			if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeFind(); }
			if (event.key === "Enter") { event.preventDefault(); findNext(event.shiftKey ? -1 : 1); }
		}}>
			<Input ref={searchInput} aria-label={t("searchText")} placeholder={t("searchText")} value={query} onChange={(event) => { setQuery(event.target.value); state.query = event.target.value; }} />
			<span role="status">{query ? matches.ranges.length ? `${matchIndex + 1} / ${matches.ranges.length}${matches.truncated ? "+" : ""}` : t("noMatches") : t("enterQuery")}</span>
			<Button size="compact" variant="ghost" disabled={!matches.ranges.length} onClick={() => findNext(-1)} aria-label={t("previousMatch")}>{t("previous")}</Button>
			<Button size="compact" variant="ghost" disabled={!matches.ranges.length} onClick={() => findNext(1)} aria-label={t("nextMatch")}>{t("next")}</Button>
			<Button size="compact" variant="ghost" onClick={closeFind} aria-label={t("closeSearch")}>{t("close")}</Button>
		</div>}
		{notice && <div className="document-notice" role="status"><span>{notice.key === "sectionMissing" ? t(notice.key, { fragment: notice.fragment }) : t(notice.key)}</span><Button size="compact" variant="ghost" onClick={() => setNotice(undefined)}>{t("dismiss")}</Button></div>}
		<div className="document-body">
			{outline && <nav className="document-outline" aria-label={t("documentOutline")}>
				<div className="document-outline-title">{t("contents")}</div>
				{headings.length ? headings.map((heading) => <button key={heading.id} data-level={heading.level} aria-current={currentHeading === heading.id ? "location" : undefined} title={heading.text} onClick={() => {
					jump(heading.element.dataset.documentFragment ?? "");
					if ((scroll.current?.closest(".markdown-reader")?.clientWidth ?? 0) <= 700) { setOutline(false); state.outline = false; }
				}}>{heading.text || t("untitledSection")}</button>) : <p>{t("noHeadings")}</p>}
			</nav>}
			<div className="document-scroll" ref={scroll} tabIndex={0} aria-label={t("document")}>
				<article className="md document-markdown" ref={article}><DocumentContent text={text} root={root} path={path} onLink={onLink} /></article>
			</div>
		</div>
	</div>;
}
