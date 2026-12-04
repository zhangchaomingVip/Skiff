import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Button, Dialog, Input, Popover, Tooltip } from "./ui";
import type { ModelInfo } from "../chat/types";
import { useModelContext } from "../chat/modelContext";
import { Icon } from "./Icon";
import { BrandIcon } from "./BrandIcon";
import { ModelPicker } from "./ModelPicker";
import { modelBrand } from "../chat/modelDisplay";
import { FAVORITES_GROUP_KEY, modelChipName, modelFavoriteKey, pickerModelName, quickPickerGroups } from "../chat/modelPicker";
import { useModelFavorites } from "../chat/useModelFavorites";
import "./harness-picker.css";

/** pi has a provider-scoped quick menu and a full catalog; other harnesses list every model directly. */
export function ModelMenu({ models, model, disabled, onModel, thinkingLevel, thinkingLevels = [], thinkingDisabled = false, onThinkingLevel }: {
	models: ModelInfo[]; model?: ModelInfo; disabled: boolean; onModel: (model: ModelInfo) => void;
	thinkingLevel?: string; thinkingLevels?: string[]; thinkingDisabled?: boolean; onThinkingLevel?: (level: string) => void;
}) {
	useTranslation("interactionContent");
	const context = useModelContext();
	const harness = context.harness;
	models = context.models ?? models;
	model = context.current ?? model;
	onModel = context.select ?? onModel;
	const engine = harness?.engine ?? model?.engine ?? "pi";
	const [view, setView] = useState<"quick" | "catalog">();
	const [claudeQuery, setClaudeQuery] = useState("");
	const [choosing, setChoosing] = useState(false);
	const [pickError, setPickError] = useState<{ kind: "blocked" } | { kind: "raw"; detail: string }>();
	const { favorites, toggleFavorite } = useModelFavorites();
	const trigger = useRef<HTMLButtonElement>(null);
	const panel = useRef<HTMLDivElement>(null);
	const search = useRef<HTMLInputElement>(null);
	const claudeSearch = useRef<HTMLInputElement>(null);
	const selecting = useRef(false);
	const live = useRef(true);
	useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
	useEffect(() => { setView(undefined); setPickError(undefined); }, [engine]);
	const allModels = useMemo(() => models.filter(item => !item.engine || item.engine === engine).map(item => ({ ...item, engine })), [models, engine]);
	const current = useMemo(() => model ? { ...model, engine } : undefined, [model, engine]);
	const groups = useMemo(() => {
		if (engine === "pi") return quickPickerGroups(allModels, current, favorites);
		const items = current && !allModels.some(item => modelFavoriteKey(item) === modelFavoriteKey(current)) ? [current, ...allModels] : allModels;
		const query = engine === "claude" ? claudeQuery.trim().toLocaleLowerCase() : "";
		return [{ key: "all", name: uiI18n.t("interactionContent:model"), models: query ? items.filter(item => `${item.name ?? ""} ${item.id}`.toLocaleLowerCase().includes(query)) : items }];
	}, [allModels, current, favorites, engine, claudeQuery, uiI18n.resolvedLanguage]);
	const exactClaudeModel = engine === "claude" ? [...allModels, ...(current ? [current] : [])].find(item => item.id.toLocaleLowerCase() === claudeQuery.trim().toLocaleLowerCase() || item.name?.toLocaleLowerCase() === claudeQuery.trim().toLocaleLowerCase()) : undefined;
	const exactClaudeMatch = !!exactClaudeModel;
	const customClaudeId = engine === "claude" && !groups.some(group => group.models.length) && /^claude-[a-z0-9][a-z0-9._-]{1,198}$/i.test(claudeQuery.trim()) ? claudeQuery.trim() : "";
	const currentKey = current ? modelFavoriteKey(current) : undefined;
	const focusSelection = () => (panel.current?.querySelector<HTMLButtonElement>('[role="option"][aria-selected="true"]:not(:disabled)') ?? panel.current?.querySelector<HTMLButtonElement>('button:not(:disabled)'))?.focus();
	useEffect(() => { if (view === "quick") { if (engine === "claude") claudeSearch.current?.focus(); else focusSelection(); } }, [view, engine]);
	const close = () => { setView(undefined); trigger.current?.focus(); };
	const choose = async (item: ModelInfo, fromCatalog = false) => {
		if (selecting.current || disabled || (item.engine ?? "pi") !== engine) return;
		selecting.current = true; setChoosing(true); setPickError(undefined);
		try {
			const ok = harness ? await harness.selectModel(item) : (await onModel(item), true);
			if (!live.current) return;
			if (!ok) { setPickError({ kind: "blocked" }); return; }
			if (engine === "claude") setClaudeQuery("");
			if (fromCatalog) setView("quick");
			requestAnimationFrame(() => (panel.current?.querySelector<HTMLButtonElement>('[role="radio"]:not(:disabled)') ?? panel.current?.querySelector<HTMLButtonElement>('[role="option"][aria-selected="true"]:not(:disabled)'))?.focus());
		} catch (error) { if (live.current) setPickError({ kind: "raw", detail: error instanceof Error ? error.message : String(error) }); }
		finally { selecting.current = false; if (live.current) setChoosing(false); }
	};
	const navigateModels = (event: KeyboardEvent<HTMLDivElement>) => {
		if (event.nativeEvent.isComposing || event.keyCode === 229) { if (event.key === "Enter") event.preventDefault(); return; }
		if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
		const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="option"]:not(:disabled)'));
		if (!buttons.length) return;
		event.preventDefault();
		const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
		const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : Math.max(0, Math.min(buttons.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)));
		buttons[next]?.focus(); buttons[next]?.scrollIntoView({ block: "nearest" });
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
	const displayName = current ? modelChipName(current) : uiI18n.t("interactionContent:chooseModel");
	const brand = model ? modelBrand(model.id, model.name, model.modelId) : undefined;
	const levelLabel = thinkingLevel || undefined;
	const fullLabel = [...new Set([model?.providerName ?? model?.provider, model && pickerModelName(model), model?.id, levelLabel].filter(Boolean))].join(" · ");
	const canChange = !disabled && !choosing;
	return <div className="model-chip-wrap" data-open={view ? true : undefined}>
		<Tooltip text={fullLabel || uiI18n.t("interactionContent:chooseModel")} align="start"><Button className="model-trigger" ref={trigger} onClick={() => { if (view) close(); else { setPickError(undefined); setView("quick"); if (engine === "claude") void harness?.refreshModels?.(); } }} aria-busy={!canChange} aria-expanded={!!view} aria-haspopup="dialog" aria-label={uiI18n.t("interactionContent:chooseModel")} title={fullLabel}>
			{brand && <BrandIcon name={brand} size={16} />}<span className="model-trigger-label"><span className="model-trigger-name">{displayName}</span></span>
			{levelLabel && <span className={`model-trigger-thinking${thinkingLevel !== "off" ? " is-on" : ""}`}> {levelLabel}</span>}
		</Button></Tooltip>
		{view === "quick" && <Popover anchor={trigger} onClose={close} className="model-popover model-quick-popover" aria-label={uiI18n.t("interactionContent:chooseModelAndReasoningEffort")}>
			<div className="model-quick-body" ref={panel}>
				{engine === "claude" && <div className="model-quick-search"><div className="model-quick-search-field"><Icon name="search" size={16} /><Input ref={claudeSearch} appearance="plain" role="combobox" aria-label={uiI18n.t("interactionContent:searchClaudeModels")} aria-expanded="true" aria-autocomplete="list" placeholder={uiI18n.t("interactionContent:searchClaudeModels2")} maxLength={200} value={claudeQuery} onChange={event => setClaudeQuery(event.target.value)} onKeyDown={event => {
					if (event.nativeEvent.isComposing || event.keyCode === 229 || event.key !== "Enter") return;
					event.preventDefault();
					if (exactClaudeModel) void choose(exactClaudeModel);
					else if (customClaudeId) void choose({ engine: "claude", provider: "claude", id: customClaudeId, name: customClaudeId, input: ["text", "image"] });
				}} /></div>{customClaudeId && <span className="model-quick-search-hint">{uiI18n.t("interactionContent:noMatchesPressEnterToTryThisModelId")}</span>}</div>}
				<div className="model-quick-list" role="listbox" aria-label={uiI18n.t("interactionContent:availableModels")} onKeyDown={navigateModels}>
					{groups.map(group => <div className="model-quick-group" key={group.key} role="group" aria-label={group.name}>
						<h3>{group.name}</h3>{group.models.map(item => {
							const selected = modelFavoriteKey(item) === currentKey;
							const source = item.providerName ?? item.provider;
							return <Button key={modelFavoriteKey(item)} variant="ghost" className="model-quick-option" role="option" aria-selected={selected} aria-label={uiI18n.t("interactionMessages:selectModel", { source, model: item.id || (engine === "claude" ? uiI18n.t("interactionContent:claudeDefaultConfiguration") : uiI18n.t("interactionContent:codexDefaultModel")) })} title={`${source} · ${item.id}`} disabled={!canChange} onClick={() => void choose(item)}>
								<span className="model-quick-label"><span>{modelChipName(item) || uiI18n.t("interactionContent:defaultModel")}</span>{group.key === FAVORITES_GROUP_KEY && <small className="model-quick-provider">{source}</small>}</span>{selected && <Icon name="check" size={16} />}
							</Button>;
						})}
					</div>)}
					{customClaudeId && !exactClaudeMatch && <div className="model-quick-custom"><Button variant="ghost" className="model-quick-option" role="option" aria-selected={false} aria-label={uiI18n.t("interactionMessages:customModel", { id: customClaudeId })} title={uiI18n.t("interactionMessages:modelId", { id: customClaudeId })} disabled={!canChange} onClick={() => void choose({ engine: "claude", provider: "claude", id: customClaudeId, name: customClaudeId, input: ["text", "image"] })}><span className="model-quick-label"><span>{uiI18n.t("interactionContent:useModelId")}{customClaudeId}</span></span><Icon name="arrowRight" size={16} /></Button><p>{uiI18n.t("interactionContent:theModelIdIsPassedDirectlyToClaudeAvailability")}</p></div>}
					{!groups.some(group => group.models.length) && !customClaudeId && <p className="model-quick-notice" role="status">{engine === "pi" ? uiI18n.t("interactionContent:noModelSelectedChooseOneFromMoreModels") : uiI18n.t("interactionContent:noModelsAvailableCheckTheEngineConfigurationAndRetry")}</p>}
				</div>
				{thinkingLevels.length > 0 && <div className="model-quick-thinking"><span>{uiI18n.t("interactionContent:reasoning")}</span><div className="model-effort-segments" role="radiogroup" aria-label={uiI18n.t("interactionContent:reasoningEffort")} onKeyDown={navigateEffort}>{thinkingLevels.map((value, index) => <button type="button" key={value} role="radio" tabIndex={thinkingLevel === value || (!thinkingLevels.includes(thinkingLevel ?? "") && index === 0) ? 0 : -1} aria-checked={thinkingLevel === value} disabled={!canChange || thinkingDisabled} onClick={() => onThinkingLevel?.(value)}>{value}</button>)}</div></div>}
				<p className="model-cache-hint">{uiI18n.t("interactionContent:changingTheModelOrReasoningEffortMayInvalidateThe")}</p>
				{disabled && <p className="model-quick-notice" role="status">{uiI18n.t("interactionContent:youCanChangeTheModelAndReasoningEffortAfter")}</p>}
				{engine !== "pi" && harness?.catalogError && <div className="model-quick-notice" role="status"><span>{harness.catalogError}</span><Button variant="ghost" size="compact" disabled={!canChange} onClick={() => void harness.refreshModels?.()}>{uiI18n.t("interactionContent:reloadCatalog")}</Button></div>}
				{pickError && <p className="model-quick-notice" role="alert">{pickError.kind === "raw" ? pickError.detail : uiI18n.t("interactionContent:theModelHasNotChangedWaitForTheCurrent")}</p>}
				{context.configurationHint && engine === "pi" && <p className="model-quick-notice" role="status">{context.configurationHint}</p>}
			</div>
			{engine === "pi" && <footer className="model-quick-footer"><Button variant="ghost" onClick={() => { setPickError(undefined); setView("catalog"); }}><Icon name="layers" size={16} />{uiI18n.t("interactionContent:moreModels")}</Button></footer>}
		</Popover>}
		{view === "catalog" && engine === "pi" && <Dialog className="model-catalog-dialog" aria-label={uiI18n.t("interactionContent:switchModel")} onClose={close} initialFocus={search} returnFocusSelector=".model-trigger">
			<ModelPicker models={allModels} current={current} onSelect={item => void choose(item, true)} onManage={() => { close(); requestAnimationFrame(context.manage); }} onClose={close} favorites={favorites} onToggleFavorite={toggleFavorite} configurationHint={context.configurationHint} searchRef={search} disabled={!canChange} />
			{pickError && <p className="model-quick-notice" role="alert">{pickError.kind === "raw" ? pickError.detail : uiI18n.t("interactionContent:theModelHasNotChangedWaitForTheCurrent")}</p>}
		</Dialog>}
	</div>;
}
