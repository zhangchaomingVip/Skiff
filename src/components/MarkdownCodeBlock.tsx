import { useTranslation } from "../i18n/react";
import { isValidElement, useMemo, useState, type ReactNode } from "react";
import { highlightCode } from "../chat/highlight";
import { CopyButton } from "./CopyButton";

export function MarkdownCodeBlock({ children, streaming = false, collapsible = true }: { children?: ReactNode; streaming?: boolean; collapsible?: boolean }) {
	const { t } = useTranslation("readers");
	const [expanded, setExpanded] = useState(false);
	const [wrap, setWrap] = useState(false);
	const props = isValidElement<{ children?: string; className?: string }>(children) ? children.props : undefined;
	const code = String(props?.children ?? "").replace(/\n$/, "");
	const language = props?.className?.replace("language-", "") || "text";
	const long = collapsible && code.split("\n").length > 20;
	const highlighted = useMemo(() => streaming || code.length > 100_000 ? undefined : highlightCode(code, language), [streaming, code, language]);
	return <div className="code-block">
		<div className="code-header" data-document-search-skip><span>{language}</span><div>
			<button aria-label={t("wrapCode")} aria-pressed={wrap} onClick={() => setWrap(!wrap)}>{t("wrap")}</button>
			{long && <button aria-label={expanded ? t("foldCode") : t("unfoldCode")} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? t("fold") : t("unfold")}</button>}
			<CopyButton text={code} label={t("copyCode")} />
		</div></div>
		<pre className={`${wrap ? "wrap" : ""} ${long && !expanded ? "collapsed" : ""}`}>{highlighted === undefined ? <code>{code}</code> : <code className="hljs" dangerouslySetInnerHTML={{ __html: highlighted }} />}</pre>
		{long && !expanded && <button className="code-expand" onClick={() => setExpanded(true)} aria-label={t("fullCode")}>{t("fullCodeLines", { count: code.split("\n").length })}</button>}
	</div>;
}
