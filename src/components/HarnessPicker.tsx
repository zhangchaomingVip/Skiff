import { renderMessage } from "../i18n/message";
import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useModelContext } from "../chat/modelContext";
import { HARNESS_CONFIG_EVENT, readHarnessConfig, type HarnessKind } from "../chat/harnessConfig";
import { Button, Input, Popover } from "./ui";
import { HarnessMark } from "./HarnessIcon";
import { Icon } from "./Icon";
import "./harness-selector.css";

const harnesses: { engine: HarnessKind; name: string; description: string }[] = [
	{ engine: "pi", name: "pi", get description() { return uiI18n.t("shellContent:codingAssistantWithAChoiceOfProvidersAndModels"); } },
	{ engine: "codex", name: "Codex", get description() { return uiI18n.t("shellContent:runTasksWithCodexCliAndYourExistingConfiguration"); } },
	{ engine: "claude", name: "Claude", get description() { return uiI18n.t("shellContent:useClaudeCodeWithSupportForCcSwitchConfiguration"); } },
];

/** Presentation is separate from installed harnesses so a larger catalog keeps the same navigation. */
export function HarnessPickerMenu<Value extends string>({ options, selected, disabled, onSelect, onBrowse, error }: {
	options: readonly { value: Value; name: string; description: string; icon: ReactNode }[];
	selected: Value; disabled: boolean; onSelect: (value: Value) => void; onBrowse: () => void; error?: string;
}) {
	useTranslation("shellContent");
	const searchable = options.length > 3;
	const [query, setQuery] = useState("");
	const [active, setActive] = useState(() => Math.max(0, options.findIndex(item => item.value === selected)));
	const search = useRef<HTMLInputElement>(null);
	const list = useRef<HTMLDivElement>(null);
	const id = useId();
	const rows = options.filter(item => !searchable || `${item.name} ${item.description}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
	useEffect(() => {
		if (searchable) search.current?.focus();
		else (list.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]:not(:disabled)') ?? list.current?.querySelector<HTMLButtonElement>('[role="option"]:not(:disabled)'))?.focus();
	}, [searchable]);
	useEffect(() => { list.current?.querySelector(`[id="${id}-${active}"]`)?.scrollIntoView({ block: "nearest" }); }, [id, active]);
	const navigate = (event: KeyboardEvent<HTMLElement>) => {
		if (event.nativeEvent.isComposing || event.keyCode === 229) { if (event.key === "Enter") event.preventDefault(); return; }
		if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
			event.preventDefault();
			const next = event.key === "Home" ? 0 : event.key === "End" ? Math.max(0, rows.length - 1) : Math.max(0, Math.min(rows.length - 1, active + (event.key === "ArrowDown" ? 1 : -1)));
			setActive(next);
			if (event.target !== search.current) list.current?.querySelector<HTMLButtonElement>(`[id="${id}-${next}"]`)?.focus();
		} else if (event.key === "Enter" && event.target === search.current) { event.preventDefault(); if (!disabled && rows[active]) onSelect(rows[active].value); }
	};
	return <>
		{searchable && <div className="harness-selector-search"><Icon name="search" size={17} /><Input ref={search} appearance="plain" role="combobox" aria-label={uiI18n.t("shellContent:searchHarnesses")} placeholder={uiI18n.t("shellContent:searchHarnesses2")} aria-expanded="true" aria-controls={id} aria-autocomplete="list" aria-activedescendant={rows[active] ? `${id}-${active}` : undefined} value={query} onChange={event => { setQuery(event.target.value); setActive(0); }} onKeyDown={navigate} /></div>}
		<div ref={list} id={id} role="listbox" aria-label={uiI18n.t("shellContent:availableHarnesses")} className="harness-selector-list" onKeyDown={navigate}>
			{rows.map((item, index) => <button key={item.value} id={`${id}-${index}`} type="button" role="option" tabIndex={!searchable && index === active ? 0 : -1} aria-selected={item.value === selected} aria-label={uiI18n.t("shellMessages:chooseHarness", { name: item.name })} className={`harness-selector-option${index === active ? " is-active" : ""}`} disabled={disabled} onFocus={() => setActive(index)} onMouseEnter={() => setActive(index)} onClick={() => onSelect(item.value)}>
				{item.icon}<span className="harness-selector-copy"><strong>{item.name}</strong><small>{item.description}</small></span><span className="harness-selector-check">{item.value === selected && <Icon name="check" size={18} />}</span>
			</button>)}
			{!rows.length && <p className="harness-selector-empty" role="status">{uiI18n.t("shellContent:noMatchingHarnesses")}</p>}
		</div>
		{error && <p className="harness-selector-notice" role="alert">{renderMessage(error)}</p>}
		<footer><p>{uiI18n.t("shellContent:thisChatsHarnessIsFixedAfterTheFirstMessage")}</p><Button variant="ghost" size="compact" onClick={onBrowse}>{uiI18n.t("shellContent:browseAllHarnesses")}<Icon name="chevron" size={14} /></Button></footer>
	</>;
}

/** Conversation owner selection exists only before the first message. */
export function HarnessPicker() {
	useTranslation("shellContent");
	const { harness } = useModelContext();
	const [open, setOpen] = useState(false);
	const [choosing, setChoosing] = useState(false);
	const [error, setError] = useState<{ kind: "blocked" } | { kind: "raw"; detail: string }>();
	const [enabled, setEnabled] = useState(() => readHarnessConfig().enabled);
	const trigger = useRef<HTMLButtonElement>(null);
	const selecting = useRef(false);
	const mounted = useRef(true);
	useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
	useEffect(() => { const update = () => setEnabled(readHarnessConfig().enabled); window.addEventListener(HARNESS_CONFIG_EVENT, update); return () => window.removeEventListener(HARNESS_CONFIG_EVENT, update); }, []);
	useEffect(() => { if (harness?.locked) setOpen(false); }, [harness?.locked]);
	const close = () => { setOpen(false); trigger.current?.focus(); };
	const choose = async (engine: HarnessKind) => {
		if (!harness?.canSelect || harness.locked || selecting.current) return;
		selecting.current = true; setChoosing(true); setError(undefined);
		try {
			const accepted = await harness.select(engine);
			if (!mounted.current) return;
			if (accepted) close();
			else setError({ kind: "blocked" });
		} catch (reason) { if (mounted.current) setError({ kind: "raw", detail: reason instanceof Error ? reason.message : String(reason) }); }
		finally { selecting.current = false; if (mounted.current) setChoosing(false); }
	};
	if (!harness || harness.locked) return null;
	const name = harnesses.find(item => item.engine === harness.engine)!.name;
	return <div className="composer-harness">
		<Button ref={trigger} variant="ghost" size="compact" className="harness-trigger" aria-label={uiI18n.t("shellContent:chooseHarness")} aria-expanded={open} aria-haspopup="dialog" disabled={!harness.canSelect || choosing} title={uiI18n.t("shellContent:chooseThisChatsHarnessItIsFixedAfterThe")} onClick={() => { if (open) close(); else { setError(undefined); setOpen(true); } }}>
			<HarnessMark engine={harness.engine} size={18} /><span>{name}</span><Icon name="chevron" size={8} />
		</Button>
		{open && <Popover anchor={trigger} onClose={close} className="harness-selector" aria-label={uiI18n.t("shellContent:chooseHarness")}>
			<HarnessPickerMenu options={harnesses.filter(item => enabled[item.engine]).map(item => ({ ...item, value: item.engine, icon: <HarnessMark engine={item.engine} size={24} /> }))} selected={harness.engine} disabled={!harness.canSelect || choosing} onSelect={choose} error={error?.kind === "raw" ? error.detail : error ? uiI18n.t("shellContent:waitForTheCurrentOperationToFinishBeforeSwitching") : undefined} onBrowse={() => { close(); requestAnimationFrame(harness.manage); }} />
		</Popover>}
	</div>;
}
