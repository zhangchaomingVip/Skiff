import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { Children, isValidElement, memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { invoke } from "../rpc/invoke";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkBreaks from "remark-breaks";
import type { PluggableList } from "unified";
import { remarkLooseStrong } from "../chat/remarkLooseStrong";
import { hostOf, remarkSources } from "../chat/remarkSources";
import { MarkdownCodeBlock } from "./MarkdownCodeBlock";
import { ImagePreview } from "./ImagePreview";
import { Icon } from "./Icon";

const SOURCES_COLLAPSE_AT = 8;
const SOURCES_PREVIEW = 5;

/** Sources live under the reply they belong to, so the text being cited stays in view. */
function SourcesList({ prefix, children }: { prefix: string; children?: ReactNode }) {
	useTranslation("workspaceContent");
	const [open, setOpen] = useState(false);
	const [showAll, setShowAll] = useState(false);
	const cards = Children.toArray(children);
	const listId = `${prefix}-sources`;
	const collapsible = cards.length > SOURCES_COLLAPSE_AT;
	const visible = collapsible && !showAll ? cards.slice(0, SOURCES_PREVIEW) : cards;
	const domains = [...new Set(cards.map((card) => isValidElement<{ href?: string }>(card) && typeof card.props.href === "string" ? siteOf(card.props.href) : "").filter(Boolean))];
	const preview = domains.slice(0, 2).join("、");
	const summary = !preview ? uiI18n.t("details:pages", { count: cards.length }) : cards.length > 2 || domains.length > 2 ? uiI18n.t("details:pagesPreview", { preview, count: cards.length }) : uiI18n.t("details:pagesList", { preview, count: cards.length });
	return <div className="sources-bento">
		<button type="button" className="sources-pill" aria-expanded={open} aria-controls={listId} aria-label={uiI18n.t("details:toggleSources", { action: open ? uiI18n.t("workspaceContent:collapse") : uiI18n.t("workspaceContent:view"), count: cards.length })} title={domains.join("\n")} onClick={() => setOpen(!open)}>
			<Icon name="globe" size={14} /><span className="sources-pill-label">{summary}</span><span className="sources-pill-chevron" aria-hidden="true"><Icon name="chevron" size={12} /></span>
		</button>
		{open && <div id={listId} className="sources-list" aria-label={uiI18n.t("details:sources", { count: cards.length })}>
			{visible}
			{collapsible && <button type="button" className="sources-more" onClick={() => setShowAll(!showAll)}>{showAll ? uiI18n.t("workspaceContent:collapse") : uiI18n.t("details:allSources", { count: cards.length })}</button>}
		</div>}
	</div>;
}

type CitationInfo = { index: string; url: string; title: string; host: string };
type PopoverPlacement = { left: number; top: number; above: boolean };
const POPOVER_WIDTH = 320;

/** A citation previews its source in place: no panel covering the reply. */
function CitationBadge({ index, url, title, host }: CitationInfo) {
	useTranslation("workspaceContent");
	const anchor = useRef<HTMLAnchorElement>(null);
	const popover = useRef<HTMLDivElement>(null);
	const timer = useRef<number | undefined>(undefined);
	const [hovered, setHovered] = useState(false);
	const [pinned, setPinned] = useState(false);
	const [placement, setPlacement] = useState<PopoverPlacement | null>(null);
	const popoverId = `citation-${useId().replace(/:/g, "")}`;
	const open = hovered || pinned;
	const hover = (next: boolean, delay: number) => {
		window.clearTimeout(timer.current);
		timer.current = window.setTimeout(() => setHovered(next), delay);
	};
	const close = () => { window.clearTimeout(timer.current); setHovered(false); setPinned(false); };
	useEffect(() => () => window.clearTimeout(timer.current), []);
	useLayoutEffect(() => {
		if (!open) { setPlacement(null); return; }
		const place = () => {
			const rect = anchor.current?.getBoundingClientRect();
			if (!rect) return;
			const width = Math.min(POPOVER_WIDTH, window.innerWidth - 16);
			const left = Math.min(Math.max(8, rect.left + rect.width / 2 - width / 2), window.innerWidth - width - 8);
			const above = rect.bottom + 180 > window.innerHeight && rect.top > 180;
			setPlacement({ left, top: above ? rect.top - 6 : rect.bottom + 6, above });
		};
		place();
		window.addEventListener("resize", place);
		window.addEventListener("scroll", place, true);
		return () => {
			window.removeEventListener("resize", place);
			window.removeEventListener("scroll", place, true);
		};
	}, [open]);
	useEffect(() => {
		if (!open) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog[open]")) return;
			close();
			anchor.current?.focus();
		};
		const onPointerDown = (event: PointerEvent) => {
			if (!(event.target instanceof Node) || anchor.current?.contains(event.target) || popover.current?.contains(event.target)) return;
			close();
		};
		document.addEventListener("keydown", onKeyDown);
		document.addEventListener("pointerdown", onPointerDown, true);
		return () => {
			document.removeEventListener("keydown", onKeyDown);
			document.removeEventListener("pointerdown", onPointerDown, true);
		};
	}, [open]);
	const label = title || host || url;
	return <>
		<a ref={anchor} className="citation-badge" href={url} aria-label={uiI18n.t("details:sourceLabel", { index, label })} aria-describedby={open ? popoverId : undefined} aria-expanded={pinned}
			onMouseEnter={() => hover(true, 120)} onMouseLeave={() => hover(false, 160)}
			onFocus={() => hover(true, 0)} onBlur={() => hover(false, 160)}
			onClick={(event) => { event.preventDefault(); if (pinned) close(); else setPinned(true); }}>{index}</a>
		{open && placement && createPortal(<div ref={popover} id={popoverId} role="group" aria-label={uiI18n.t("details:source", { index })} className={`citation-popover${placement.above ? " is-above" : ""}`} style={{ left: placement.left, top: placement.top }}
			onMouseEnter={() => hover(true, 0)} onMouseLeave={() => hover(false, 160)} onFocus={() => hover(true, 0)} onBlur={() => hover(false, 160)}>
			<div className="citation-popover-title"><span className="citation-popover-index">{index}</span><strong>{label}</strong></div>
			<span className="citation-popover-url">{url}</span>
			<button type="button" className="citation-popover-open" onClick={() => { openLink(url); close(); }}><Icon name="link" size={13} /><span>{uiI18n.t("workspaceContent:openInBrowser")}</span></button>
		</div>, document.body)}
	</>;
}

/** Site-level name for the pill: cheatsheetseries.owasp.org and wstg.owasp.org both read as owasp.org. */
const siteOf = (url: string) => {
	const labels = hostOf(url).split(".");
	if (labels.length <= 2 || /^\d+$/.test(labels[labels.length - 1])) return labels.join(".");
	// Two-level public suffixes such as com.cn / co.uk keep one more label.
	const keep = /^(com|net|org|gov|edu|co|ac)$/.test(labels[labels.length - 2]) && labels[labels.length - 1].length === 2 ? 3 : 2;
	return labels.slice(-keep).join(".");
};

/** The last path segment tells same-host sources apart when no title was found. */
function sourceSummary(url: string) {
	try {
		const segments = decodeURIComponent(new URL(url).pathname).split("/").filter(Boolean);
		const last = segments[segments.length - 1]?.replace(/\.(html?|php|aspx?)$/i, "");
		return last ? (last.length > 48 ? `${last.slice(0, 47)}…` : last) : "";
	} catch {
		return "";
	}
}

/** Links leave the WebView: navigation would replace the app's own UI. */
const openLink = (url: string) => void invoke("open_url", { url }).catch((error) => console.error(String(error)));

export const Markdown = memo(function Markdown({ text, streaming = false, replyKey, variant }: { text: string; streaming?: boolean; replyKey?: string; variant?: "user" }) {
	useTranslation("workspaceContent");
	const sourcePrefix = `md-${useId().replace(/:/g, "")}`;
	const plugins = useMemo<PluggableList>(() => [[remarkGfm, { singleTilde: false }], remarkLooseStrong, remarkBreaks, [remarkSources, { enabled: variant !== "user" }]], [variant]);
	const components = useMemo<Components>(() => ({
		pre: ({ children }) => <MarkdownCodeBlock streaming={streaming}>{children}</MarkdownCodeBlock>,
		code: ({ children, className }) => <code className={className ?? "inline-code"}>{children}</code>,
		a: ({ children, href, className, node }) => {
			const url = typeof href === "string" ? href : undefined;
			const properties = (node?.properties ?? {}) as Record<string, unknown>;
			if (className?.includes("citation-badge") && url) {
				return <CitationBadge index={String(children)} url={url} title={String(properties.dataTitle ?? "")} host={String(properties.dataHost ?? hostOf(url))} />;
			}
			if (className?.includes("source-card") && url) {
				const host = hostOf(url) || url;
				const title = String(properties.dataTitle ?? "");
				const meta = title ? host : sourceSummary(url);
				return <a className="source-card" href={url} title={url} onClick={(event) => { event.preventDefault(); openLink(url); }}>
					<span className="source-card-number">{children}</span>
					<span className="source-card-copy"><strong>{title || host}</strong>{meta && <small>{meta}</small>}</span>
					<span className="source-card-external" aria-hidden="true"><Icon name="link" size={13} /></span>
				</a>;
			}
			const bare = !!url && String(children).trim() === url;
			const open = (event: ReactMouseEvent<HTMLAnchorElement>) => {
				// Only web links leave the app; anchors and other schemes keep their default.
				if (!url || !/^https?:\/\//i.test(url)) return;
				event.preventDefault(); openLink(url);
			};
			// An address someone typed stays readable as an address, in their own words;
			// turning a user's own message into a "来源" citation of itself hides it.
			if (bare && variant === "user") return <a className="message-link" href={url} title={url} onClick={open}>{children}</a>;
			return <a className={bare ? "message-link" : undefined} href={url} title={url} onClick={open}>{children}</a>;
		},
		div: ({ children, className }) => className?.includes("sources-bento") ? <SourcesList prefix={sourcePrefix}>{children}</SourcesList> : <div className={className}>{children}</div>,
		img: ({ src, alt }) => src ? <ImagePreview src={src} alt={alt || uiI18n.t("workspaceContent:imageInReply")} /> : null,
		td: ({ children }) => {
			const label = typeof children === "string" ? children : isValidElement<{ children?: ReactNode }>(children) ? children.props.children : undefined;
			return <td className={typeof label === "string" && /^[a-zA-Z][a-zA-Z0-9_-]{0,31}$/.test(label) ? "table-identifier" : undefined}>{children}</td>;
		},
		table: ({ children }) => <div className="table-scroll"><table>{children}</table></div>,
	}), [sourcePrefix, streaming, variant]);
	return <div data-reply-text={replyKey} className={`md${streaming ? " is-streaming" : ""}`}><ReactMarkdown remarkPlugins={plugins} components={components}>{text}</ReactMarkdown></div>;
});
