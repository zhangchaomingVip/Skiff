import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Button, IconButton, Input, Popover } from "./ui";
import type { ModelInfo } from "../chat/types";
import type { HarnessKind } from "../chat/harnessConfig";
import { useModelContext } from "../chat/modelContext";
import { readCodexPreview } from "../chat/codexModels";
import { Icon } from "./Icon";
import { modelFavoriteKey, pickerModelName } from "../chat/modelPicker";
import { useModelFavorites } from "../chat/useModelFavorites";
import { LEVEL_LABELS } from "./ReasoningChip";
import "./harness-picker.css";

const engineName = (engine: HarnessKind) => engine === "codex" ? "Codex" : "pi";
const identity = (model: ModelInfo) => modelFavoriteKey(model);

/** Browse a harness without changing the conversation; only a model pick commits. */
export function ModelMenu({ models, model, disabled, onModel, thinkingLevel, thinkingLevels = [], thinkingDisabled = false, onThinkingLevel }: {
	models: ModelInfo[]; model?: ModelInfo; disabled: boolean; onModel: (model: ModelInfo) => void;
	thinkingLevel?: string; thinkingLevels?: string[]; thinkingDisabled?: boolean; onThinkingLevel?: (level: string) => void;
}) {
	const context = useModelContext();
	const harness = context.harness;
	models = context.models ?? models;
	model = context.current ?? model;
	onModel = context.select ?? onModel;
	const engine = harness?.engine ?? model?.engine ?? "pi";
	const [open, setOpen] = useState(false);
	const [section, setSection] = useState<HarnessKind | "favorites">(engine);
	const [query, setQuery] = useState("");
	const [active, setActive] = useState(0);
	const [pendingPick, setPendingPick] = useState<ModelInfo>();
	const [choosing, setChoosing] = useState(false);
	const [pickError, setPickError] = useState<string>();
	const [catalog, setCatalog] = useState<{ key: string; models: ModelInfo[]; error?: string }>();
	const [catalogLoading, setCatalogLoading] = useState(false);
	const [catalogRevision, setCatalogRevision] = useState(0);
	const { favorites, toggleFavorite } = useModelFavorites();
	const trigger = useRef<HTMLButtonElement>(null);
	const search = useRef<HTMLInputElement>(null);
	const panel = useRef<HTMLDivElement>(null);
	const request = useRef(0);
	const live = useRef(true);
	const id = useId();
	const catalogKey = `${harness?.cwd ?? ""}:${catalogRevision}`;
	useEffect(() => {
		live.current = true;
		const changed = () => { request.current++; setCatalog(undefined); setCatalogRevision(value => value + 1); setCatalogLoading(false); };
		window.addEventListener("skiff:harness-config-changed", changed);
		return () => { live.current = false; request.current++; window.removeEventListener("skiff:harness-config-changed", changed); };
	}, []);
	const loadCodex = useCallback(async () => {
		if (!harness?.cwd) return;
		const generation = ++request.current;
		setCatalogLoading(true);
		try {
			const result = await readCodexPreview(harness.cwd);
			if (live.current && request.current === generation) setCatalog({ key: catalogKey, models: result.models, error: result.error });
		} catch (error) {
			if (live.current && request.current === generation) setCatalog({ key: catalogKey, models: [], error: error instanceof Error ? error.message : String(error) });
		} finally { if (live.current && request.current === generation) setCatalogLoading(false); }
	}, [harness?.cwd, catalogKey]);
	useEffect(() => {
		if (open && harness && engine !== "codex" && section !== "pi" && catalog?.key !== catalogKey && !catalogLoading) void loadCodex();
	}, [open, section, engine, catalogKey, catalog?.key, catalogLoading, loadCodex]);
	const piModels = harness?.piModels ?? (engine === "pi" ? models : []);
	const codexModels = engine === "codex" ? models : catalog?.key === catalogKey ? catalog.models : [];
	const allModels = useMemo(() => [...piModels.map(item => ({ ...item, engine: "pi" as const })), ...codexModels.map(item => ({ ...item, engine: "codex" as const }))], [piModels, codexModels]);
	const rows = useMemo(() => {
		const scoped = allModels.filter(item => section === "favorites" ? favorites.includes(identity(item)) : item.engine === section);
		const needle = query.trim().toLocaleLowerCase();
		return scoped.filter(item => !needle || [engineName(item.engine!), item.id, item.name, item.alias, item.providerName, item.provider].join(" ").toLocaleLowerCase().includes(needle));
	}, [allModels, section, query, favorites]);
	useEffect(() => { setActive(0); setPendingPick(undefined); setPickError(undefined); }, [section, query]);
	useEffect(() => { if (open) search.current?.focus(); }, [open]);
	useEffect(() => { document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: "nearest" }); }, [active, id]);
	const close = () => { setOpen(false); setPendingPick(undefined); trigger.current?.focus(); };
	const isLocked = (item: ModelInfo) => choosing || (item.engine !== engine && harness?.hasMessages ? !harness.canCreate : disabled);
	const choose = async (item: ModelInfo, newChat = false) => {
		if (isLocked(item)) return;
		if (harness && item.engine !== engine && harness.hasMessages && !newChat) { setPendingPick(item); return; }
		setChoosing(true); setPickError(undefined);
		try {
			const ok = harness ? await harness.select(item.engine ?? "pi", item, newChat) : (await onModel(item), true);
			if (!live.current) return;
			if (!ok) { setPickError("模型尚未切换，请等待当前操作结束或检查连接后重试。"); return; }
			setPendingPick(undefined);
			if (newChat) close();
			else requestAnimationFrame(() => panel.current?.querySelector<HTMLButtonElement>('[role="radio"]:not(:disabled)')?.focus());
		} catch (error) { if (live.current) setPickError(error instanceof Error ? error.message : String(error)); }
		finally { if (live.current) setChoosing(false); }
	};
	const navigate = (event: KeyboardEvent<HTMLInputElement>) => {
		if (event.nativeEvent.isComposing || event.keyCode === 229) return;
		if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
			event.preventDefault(); setActive(value => event.key === "Home" ? 0 : event.key === "End" ? Math.max(0, rows.length - 1) : Math.max(0, Math.min(rows.length - 1, value + (event.key === "ArrowDown" ? 1 : -1))));
		} else if (event.key === "Enter") { event.preventDefault(); if (rows[active]) void choose(rows[active]); }
	};
	const navigateEffort = (event: KeyboardEvent<HTMLDivElement>) => {
		if (event.nativeEvent.isComposing || event.keyCode === 229 || !["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
		const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
		if (!buttons.length) return;
		event.preventDefault();
		const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
		const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : (index + (["ArrowDown", "ArrowRight"].includes(event.key) ? 1 : -1) + buttons.length) % buttons.length;
		buttons[next]?.focus(); buttons[next]?.click();
	};
	const catalogError = engine === "codex" ? harness?.catalogError : catalog?.key === catalogKey ? catalog.error : undefined;
	const currentKey = model ? identity({ ...model, engine }) : undefined;
	const displayName = model ? pickerModelName(model) : "选择模型";
	const levelLabel = thinkingLevel ? LEVEL_LABELS[thinkingLevel] ?? thinkingLevel : undefined;
	const goSettings = (kind: "harness" | "providers") => { close(); requestAnimationFrame(() => kind === "harness" ? harness?.manage() : context.manage()); };
	return <div className="model-chip-wrap">
		<Button className="model-trigger" ref={trigger} onClick={() => { if (open) close(); else { setSection(engine); setQuery(""); setOpen(true); } }} aria-busy={disabled || choosing} aria-expanded={open} aria-haspopup="dialog" aria-label="选择模型" title={[engineName(engine), displayName, model?.providerName ?? model?.provider, model?.id].filter(Boolean).join(" · ")}>
			<Icon name={engine === "codex" ? "code" : "spark"} size={14} /><span className="model-trigger-label">{engineName(engine)} · {displayName}</span>
			{levelLabel && <span className="model-trigger-thinking">· {levelLabel}</span>}<Icon name="chevron" size={12} />
		</Button>
		{open && <Popover anchor={trigger} onClose={close} className="harness-picker" aria-label="选择引擎与模型">
			<div className="harness-picker-body" ref={panel}>
				<nav className="harness-picker-nav" aria-label="引擎筛选">
					{(["favorites", "pi", ...(harness ? ["codex"] : [])] as const).map(value => <Button key={value} variant="ghost" aria-pressed={section === value} aria-label={value === "favorites" ? "收藏模型" : `浏览 ${value === "codex" ? "Codex" : "pi"} 模型`} onClick={() => { setSection(value as HarnessKind | "favorites"); setQuery(""); search.current?.focus(); }}>
						<Icon name={value === "favorites" ? "star" : value === "codex" ? "code" : "spark"} size={20} /><span>{value === "favorites" ? "收藏" : value === "codex" ? "Codex" : "pi"}</span>
						{value !== "favorites" && <small>{value === engine ? "当前" : value === "codex" && catalogLoading ? "读取中" : value === "codex" && catalogError ? "需检查" : ""}</small>}
					</Button>)}
				</nav>
				<section className="harness-picker-models" aria-label="模型目录">
					<div className="harness-picker-search"><Icon name="search" size={16} /><Input ref={search} appearance="plain" role="combobox" aria-expanded="true" aria-controls={id} aria-autocomplete="list" aria-activedescendant={rows[active] ? `${id}-${active}` : undefined} aria-label="搜索提供商或模型" placeholder="搜索模型或供应商…" value={query} onChange={event => setQuery(event.target.value)} onKeyDown={navigate} /></div>
					<div className="harness-picker-list" id={id} role="listbox" aria-label="可用模型">
						{rows.map((item, index) => {
							const key = identity(item), selected = key === currentKey;
							const source = item.providerName ?? item.provider;
							const group = `${item.engine}:${source}`;
							const previous = rows[index - 1];
							return <div key={key}>
								{(!previous || `${previous.engine}:${previous.providerName ?? previous.provider}` !== group) && <div className="harness-picker-group">{engineName(item.engine!)} · {source}</div>}
								<div className={`harness-model-row${selected ? " is-current" : ""}${index === active ? " is-active" : ""}`}>
									<button id={`${id}-${index}`} type="button" role="option" aria-selected={selected} aria-label={`选择 ${source} ${item.id || "Codex 默认模型"}`} className="harness-model-option" disabled={isLocked(item)} onMouseEnter={() => setActive(index)} onClick={() => void choose(item)} title={[item.id, item.billingAccountId, item.cost ? `输入 ${item.cost.input ?? "未知"} · 输出 ${item.cost.output ?? "未知"} ${item.currency ?? "CNY"}/1M tokens` : undefined].filter(Boolean).join(" · ")}>
										<span>{pickerModelName(item)}</span>{item.contextWindow && <small>{Math.round(item.contextWindow / 1000)}K</small>}{selected && <Icon name="check" size={16} />}
									</button>
									<IconButton variant="ghost" className={`harness-model-favorite${favorites.includes(key) ? " is-favorite" : ""}`} aria-label={`${favorites.includes(key) ? "取消收藏" : "收藏"} ${engineName(item.engine!)} ${source} ${pickerModelName(item)}`} aria-pressed={favorites.includes(key)} onClick={() => toggleFavorite(item)}><Icon name="star" size={15} /></IconButton>
								</div>
							</div>;
						})}
						{!rows.length && <div className="harness-picker-empty" role="status"><Icon name="search" size={24} /><p>{catalogLoading && section !== "pi" ? "正在读取 Codex 模型…" : query ? "没有匹配的模型" : section === "favorites" ? "还没有收藏模型" : "暂无模型"}</p><span>{section === "favorites" ? "点击模型旁的星标，收藏常用模型。" : section === "pi" ? "在供应商设置中添加或启用模型。" : "检查 Codex 安装与配置后重试。"}</span></div>}
					</div>
					{section !== "pi" && catalogError && <div className="harness-picker-notice" role="status"><span>{catalogError}</span><Button variant="ghost" size="compact" disabled={catalogLoading || choosing} onClick={() => { if (engine === "codex") void harness?.refreshModels?.(); else void loadCodex(); }}>重试目录</Button></div>}
				</section>
				<section className="harness-picker-effort" aria-label="推理设置"><header><span>推理强度</span><small>{displayName}</small></header>
					{thinkingLevels.length > 0 ? <div role="radiogroup" aria-label="推理等级" onKeyDown={navigateEffort}>{thinkingLevels.map((value, index) => <button type="button" key={value} role="radio" tabIndex={thinkingLevel === value || (!thinkingLevels.includes(thinkingLevel ?? "") && index === 0) ? 0 : -1} aria-checked={thinkingLevel === value} disabled={disabled || thinkingDisabled || choosing} onClick={() => onThinkingLevel?.(value)}><span>{LEVEL_LABELS[value] ?? value}</span>{thinkingLevel === value && <Icon name="check" size={16} />}</button>)}</div> : <p>{engine === "codex" ? "由 Codex 配置管理；当前模型未提供可选推理档位。" : "当前模型没有可选推理档位。"}</p>}
					{disabled && <p>当前操作结束后可调整模型与推理强度。</p>}
				</section>
			</div>
			{pendingPick && <div className="harness-picker-transfer"><span>当前对话使用 {engineName(engine)}，历史将保留在原对话。</span><Button variant="primary" disabled={choosing || !harness?.canCreate} onClick={() => void choose(pendingPick, true)}>用 {engineName(pendingPick.engine!)} · {pickerModelName(pendingPick)} 新建对话</Button></div>}
			{pickError && <p className="harness-picker-notice" role="alert">{pickError}</p>}
			{context.configurationHint && engine === "pi" && <p className="harness-picker-notice" role="status">{context.configurationHint}</p>}
			<footer className="harness-picker-footer"><span>{engineName(engine)} · {harness?.status ?? (disabled ? "当前操作中" : "已连接")}</span><div>{section !== "codex" && <Button variant="ghost" size="compact" onClick={() => goSettings("providers")}>管理供应商</Button>}{harness && <Button variant="ghost" size="compact" onClick={() => goSettings("harness")}><Icon name="settings" size={14} />引擎设置</Button>}</div></footer>
		</Popover>}
	</div>;
}
