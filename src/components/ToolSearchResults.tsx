import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { useMemo, useState } from "react";
import { invoke } from "../rpc/invoke";
import type { SearchDetails } from "../chat/toolDetails";

/** Results open in the system browser: an `_blank` link would only try to spawn a webview. */
const openLink = (url: string) => void invoke("open_url", { url }).catch(() => { window.open(url, "_blank", "noreferrer"); });

function SiteIcon({ url, source }: { url: string; source: string }) {
	useTranslation("workspaceContent");
	const [failed, setFailed] = useState(false);
	const [loaded, setLoaded] = useState(false);
	const icon = useMemo(() => new URL("/favicon.ico", url).href, [url]);
	return <span className="tool-search-site-icon" aria-hidden="true"><span>{source.replace(/^www\./, "").charAt(0).toUpperCase()}</span>{!failed && <img src={icon} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className={loaded ? "is-loaded" : undefined} onLoad={() => setLoaded(true)} onError={() => setFailed(true)} />}</span>;
}

export function ToolSearchResults({ text, details }: { text: string; details: SearchDetails }) {
	useTranslation("workspaceContent");
	return <div className="tool-search-results">
		{details.results.length > 0 && <ol className="tool-search-list">{details.results.map((hit, i) => <li key={`${i}:${hit.url}`}>
			<a className="tool-search-link" href={hit.url} target="_blank" rel="noreferrer" onClick={(event) => { event.preventDefault(); openLink(hit.url); }}><SiteIcon url={hit.url} source={hit.source} /><span className="tool-search-title">{hit.title}</span><span className="tool-search-source">{hit.source}</span></a>
		</li>)}</ol>}
		{details.results.length === 0 && details.intro && <p className="tool-search-empty">{details.intro}</p>}
		{!text.trim() && <p className="muted">{uiI18n.t("workspaceContent:noRelevantResultsFound")}</p>}
	</div>;
}
