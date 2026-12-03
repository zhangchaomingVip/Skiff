import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useModelContext } from "../chat/modelContext";
import { HARNESS_CONFIG_EVENT, readHarnessConfig, type HarnessKind } from "../chat/harnessConfig";
import { Button, Input, Popover } from "./ui";
import { HarnessMark } from "./HarnessIcon";
import { Icon } from "./Icon";
import "./harness-selector.css";

const harnesses: { engine: HarnessKind; name: string; description: string }[] = [
	{ engine: "pi", name: "pi", description: "灵活选择提供商与模型的编程助手" },
	{ engine: "codex", name: "Codex", description: "使用 Codex CLI 与现有配置处理任务" },
	{ engine: "claude", name: "Claude", description: "使用 Claude Code，兼容 CC Switch 配置" },
];

/** Presentation is separate from installed harnesses so a larger catalog keeps the same navigation. */
export function HarnessPickerMenu<Value extends string>({ options, selected, disabled, onSelect, onBrowse, error }: {
	options: readonly { value: Value; name: string; description: string; icon: ReactNode }[];
	selected: Value; disabled: boolean; onSelect: (value: Value) => void; onBrowse: () => void; error?: string;
}) {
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
		{searchable && <div className="harness-selector-search"><Icon name="search" size={17} /><Input ref={search} appearance="plain" role="combobox" aria-label="搜索 Harness" placeholder="搜索 Harness…" aria-expanded="true" aria-controls={id} aria-autocomplete="list" aria-activedescendant={rows[active] ? `${id}-${active}` : undefined} value={query} onChange={event => { setQuery(event.target.value); setActive(0); }} onKeyDown={navigate} /></div>}
		<div ref={list} id={id} role="listbox" aria-label="可用 Harness" className="harness-selector-list" onKeyDown={navigate}>
			{rows.map((item, index) => <button key={item.value} id={`${id}-${index}`} type="button" role="option" tabIndex={!searchable && index === active ? 0 : -1} aria-selected={item.value === selected} aria-label={`选择 ${item.name} Harness`} className={`harness-selector-option${index === active ? " is-active" : ""}`} disabled={disabled} onFocus={() => setActive(index)} onMouseEnter={() => setActive(index)} onClick={() => onSelect(item.value)}>
				{item.icon}<span className="harness-selector-copy"><strong>{item.name}</strong><small>{item.description}</small></span><span className="harness-selector-check">{item.value === selected && <Icon name="check" size={18} />}</span>
			</button>)}
			{!rows.length && <p className="harness-selector-empty" role="status">没有匹配的 Harness</p>}
		</div>
		{error && <p className="harness-selector-notice" role="alert">{error}</p>}
		<footer><p>发送第一条消息后，此对话的 Harness 将固定。</p><Button variant="ghost" size="compact" onClick={onBrowse}>浏览全部 Harness<Icon name="chevron" size={14} /></Button></footer>
	</>;
}

/** Conversation owner selection exists only before the first message. */
export function HarnessPicker() {
	const { harness } = useModelContext();
	const [open, setOpen] = useState(false);
	const [choosing, setChoosing] = useState(false);
	const [error, setError] = useState<string>();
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
			else setError("暂时无法切换，请等待当前操作结束后重试。");
		} catch (reason) { if (mounted.current) setError(reason instanceof Error ? reason.message : String(reason)); }
		finally { selecting.current = false; if (mounted.current) setChoosing(false); }
	};
	if (!harness || harness.locked) return null;
	const name = harnesses.find(item => item.engine === harness.engine)!.name;
	return <div className="composer-harness">
		<Button ref={trigger} variant="ghost" size="compact" className="harness-trigger" aria-label="选择 Harness" aria-expanded={open} aria-haspopup="dialog" disabled={!harness.canSelect || choosing} title="选择此对话的 Harness，发送第一条消息后固定" onClick={() => { if (open) close(); else { setError(undefined); setOpen(true); } }}>
			<HarnessMark engine={harness.engine} size={18} /><span>{name}</span><Icon name="chevron" size={8} />
		</Button>
		{open && <Popover anchor={trigger} onClose={close} className="harness-selector" aria-label="选择 Harness">
			<HarnessPickerMenu options={harnesses.filter(item => enabled[item.engine]).map(item => ({ ...item, value: item.engine, icon: <HarnessMark engine={item.engine} size={24} /> }))} selected={harness.engine} disabled={!harness.canSelect || choosing} onSelect={choose} error={error} onBrowse={() => { close(); requestAnimationFrame(harness.manage); }} />
		</Popover>}
	</div>;
}
