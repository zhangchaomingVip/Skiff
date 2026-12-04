import { renderMessage } from "../i18n/message";
import { useTranslation } from "../i18n/react";
import { formatLocale } from "../i18n/format";
import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "../rpc/invoke";
import { assembleSystemPrompt, describePromptSections, measurePrompt, type SystemPromptSnapshot } from "../chat/systemPrompt";
import { CopyButton } from "./CopyButton";
import { Icon } from "./Icon";
import { Button, Dialog, IconButton, ListRow, SegmentedControl, Tooltip } from "./ui";

type PromptSection = ReturnType<typeof describePromptSections>[number] & { label: string };
type SectionSort = "size" | "order";
function usePromptCopy() {
	const { t, i18n } = useTranslation(["preferences", "common"]);
	const locale = formatLocale(i18n.resolvedLanguage === "en" ? "en" : "zh-CN");
	const integer = new Intl.NumberFormat(locale);
	const decimal = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
	const percent = new Intl.NumberFormat(locale, { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
	const formatShare = (share: number) => share > 0 && share < 0.001 ? "<0.1%" : percent.format(share);
	const formatCharacters = (count: number) => t("prompt.characters", { count, formatted: integer.format(count) });
	const formatSize = ({ characters, tokens }: ReturnType<typeof measurePrompt>) => t("prompt.sizeSummary", {
		characters: formatCharacters(characters), tokens: tokens >= 1000 ? `${decimal.format(tokens / 1000)}K` : integer.format(tokens),
	});
	return { t, formatShare, formatCharacters, formatSize };
}

function PromptShareBar({ sections, active, onHover, onFocus }: {
	sections: PromptSection[];
	active: string | undefined;
	onHover: (name: string | undefined) => void;
	onFocus: (name: string | undefined) => void;
}) {
	const { t, formatCharacters, formatShare } = usePromptCopy();
	const visible = sections.filter(({ characters }) => characters > 0);
	const describe = (section: PromptSection) => {
		const name = section.label === section.name ? section.name : `${section.label} (${section.name})`;
		return t("prompt.sectionShare", { name, characters: formatCharacters(section.characters), share: formatShare(section.share) });
	};
	const current = visible.find(({ name }) => name === active) ?? visible[0];
	return <div className="prompt-share-overview" onKeyDown={(event) => {
		// Escape dismisses the tooltip without closing the settings page.
		if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); }
	}}>
		<Tooltip text={current ? describe(current) : ""}>
			<div className="prompt-share-bar" role="group" aria-label={t("prompt.proportions")}>
				{visible.map((section) => <span key={section.name} className="prompt-share-segment" data-section={section.name} data-tone={section.tone}
					data-dimmed={active !== undefined && active !== section.name || undefined} style={{ flexGrow: section.characters }}
					role="img" aria-label={describe(section)} tabIndex={0}
					onMouseEnter={() => onHover(section.name)} onMouseLeave={() => onHover(undefined)}
					onFocus={() => onFocus(section.name)} onBlur={() => onFocus(undefined)} />)}
			</div>
		</Tooltip>
	</div>;
}

function PromptReader({ initialSection, sections, fullText, onClose }: {
	initialSection: string | null;
	sections: PromptSection[];
	fullText: string;
	onClose: () => void;
}) {
	const { t, formatSize } = usePromptCopy();
	const [selected, setSelected] = useState(initialSection);
	const selectedFilter = useRef<HTMLButtonElement>(null);
	const current = sections.find((section) => section.name === selected);
	const text = current?.text ?? fullText;
	const stats = useMemo(() => measurePrompt(text), [text]);
	const copyLabel = current ? t("prompt.copySection", { name: current.label }) : t("prompt.copyAll");

	return <Dialog variant="modal" className="prompt-reader" aria-labelledby="prompt-reader-title"
		initialFocus={selectedFilter} returnFocusSelector=".prompt-open-reader" onClose={onClose}>
		<header className="prompt-reader-heading">
			<h2 id="prompt-reader-title"><span className="prompt-dot" data-tone={current?.tone ?? "rules"} aria-hidden="true" />{t("prompt.readerTitle", { name: current?.label ?? t("prompt.full") })}</h2>
			<div className="prompt-reader-tools">
				<span>{formatSize(stats)}</span>
				{text.length > 0 && <CopyButton key={selected ?? ""} text={text} label={copyLabel} />}
			</div>
		</header>
		<div className="prompt-reader-filters" role="group" aria-label={t("prompt.filters")}>
			<Button ref={current ? undefined : selectedFilter} size="compact" variant="ghost" aria-pressed={!current} onClick={() => setSelected(null)}>{t("prompt.all")}</Button>
			{sections.map((section) => <Button key={section.name} ref={current === section ? selectedFilter : undefined} size="compact" variant="ghost"
				aria-pressed={current === section} title={section.name} onClick={() => setSelected(section.name)}>
				<span className="prompt-dot" data-tone={section.tone} aria-hidden="true" /><span className="prompt-filter-label">{section.label}</span>
			</Button>)}
		</div>
		<pre key={selected ?? ""} className="prompt-reader-content" tabIndex={0} aria-label={current?.label ?? t("prompt.fullLabel")}>{text || (current ? t("prompt.emptySection") : t("prompt.emptySnapshot"))}</pre>
		<footer className="prompt-reader-footer">
			<span>{t("prompt.readonly")}</span>
			<Button variant="primary" size="compact" onClick={onClose}>{t("common:close")}</Button>
		</footer>
	</Dialog>;
}

export function SystemPromptViewer({ sessionPath }: { sessionPath?: string }) {
	const { t, formatCharacters, formatShare, formatSize } = usePromptCopy();
	const sortOptions: { value: SectionSort; label: string }[] = [{ value: "size", label: t("prompt.size") }, { value: "order", label: t("prompt.order") }];
	const [snapshot, setSnapshot] = useState<SystemPromptSnapshot>();
	const [error, setError] = useState<string>();
	const [loading, setLoading] = useState(!!sessionPath);
	const [revision, setRevision] = useState(0);
	const [hovered, setHovered] = useState<string>();
	const [focused, setFocused] = useState<string>();
	const [reader, setReader] = useState<string | null>();
	const [sort, setSort] = useState<SectionSort>("size");
	useEffect(() => {
		if (!sessionPath) return;
		let cancelled = false;
		void invoke<SystemPromptSnapshot>("read_system_prompt", { sessionPath }).then((result) => {
			if (!cancelled) setSnapshot(result);
		}, (reason) => {
			if (cancelled) return;
			setSnapshot(undefined);
			setReader(undefined);
			setError(String(reason));
		}).finally(() => { if (!cancelled) setLoading(false); });
		return () => { cancelled = true; };
	}, [sessionPath, revision]);
	const reload = () => {
		setLoading(true);
		setError(undefined);
		setRevision((value) => value + 1);
	};
	const sections = useMemo(() => describePromptSections(snapshot?.sections ?? []).map((section) => ({ ...section, label: section.labelKey ? t(`prompt.sections.${section.labelKey}`) : section.name })), [snapshot, t]);
	const ranked = useMemo(() => [...sections].sort((a, b) => b.characters - a.characters), [sections]);
	const shown = sort === "size" ? ranked : sections;
	const hasContent = sections.some(({ characters }) => characters > 0);
	const fullText = useMemo(() => snapshot ? assembleSystemPrompt(snapshot) : "", [snapshot]);
	const stats = useMemo(() => measurePrompt(fullText), [fullText]);
	const active = hovered ?? focused;
	const canRead = !!fullText || sections.length > 0;
	const message = !sessionPath ? t("prompt.noSession")
		: loading ? t("prompt.loading")
		: canRead ? t("prompt.fullOnly")
		: t("prompt.noSections");

	return <section className="prompt-system family-card" aria-labelledby="prompt-system-title">
		<div className="prompt-card-heading">
			<div className="prompt-card-title">
				<h3 id="prompt-system-title"><Icon name="file" size={16} />{t("prompt.title")}</h3>
				{canRead && <span>{t("prompt.overview", { count: sections.length, size: formatSize(stats) })}</span>}
			</div>
			<div className="prompt-card-actions" role="group" aria-label={t("prompt.actions")}>
				<Tooltip text={loading ? t("prompt.reading") : t("prompt.reload")}>
					<IconButton variant="ghost" size="compact" aria-label={loading ? t("prompt.reading") : t("prompt.reload")} loading={loading} disabled={!sessionPath} onClick={reload}>
						{!loading && <Icon name="refresh" size={16} />}
					</IconButton>
				</Tooltip>
				<Button className="prompt-open-reader" size="compact" variant="ghost" aria-haspopup="dialog" disabled={!canRead} onClick={() => setReader(null)}><Icon name="eye" size={16} />{t("prompt.open")}</Button>
			</div>
		</div>
		{hasContent && <PromptShareBar sections={shown} active={active} onHover={setHovered} onFocus={setFocused} />}
		{error && <p className="form-error" role="alert">{renderMessage(error)}</p>}
		{!error && !sections.length && <p className="prompt-state" role="status">{message}</p>}
		{shown.length > 0 && <>
			<div className="prompt-breakdown-toolbar">
				<span>{t("prompt.breakdown")}</span>
				<SegmentedControl label={t("prompt.sorting")} value={sort} options={sortOptions} onChange={setSort} />
			</div>
			<ul className="prompt-breakdown" aria-label={t("prompt.details")} data-sort={sort}>
				{shown.map((section, index) => <li key={section.name}>
					<ListRow className="prompt-breakdown-row" data-section={section.name} data-tone={section.tone}
						data-highlighted={active === section.name || undefined} aria-haspopup="dialog"
						onMouseEnter={() => setHovered(section.name)} onMouseLeave={() => setHovered(undefined)}
						onFocus={() => setFocused(section.name)} onBlur={() => setFocused(undefined)} onClick={() => setReader(section.name)}>
						<span className="prompt-breakdown-label">
							{sort === "order" && <span className="prompt-breakdown-number">{index + 1}.</span>}
							<span className="prompt-dot" aria-hidden="true" />
							<span className="prompt-breakdown-text">
								<span className="prompt-breakdown-name" title={section.label}>{section.label}</span>
								{section.label !== section.name && <code className="prompt-breakdown-key" title={section.name}>{section.name}</code>}
							</span>
						</span>
						<span className="prompt-breakdown-share">{formatShare(section.share)}</span>
						<span className="prompt-breakdown-size">{formatCharacters(section.characters)}</span>
					</ListRow>
				</li>)}
			</ul>
		</>}
		{reader !== undefined && canRead && <PromptReader initialSection={reader} sections={sections} fullText={fullText} onClose={() => setReader(undefined)} />}
	</section>;
}
