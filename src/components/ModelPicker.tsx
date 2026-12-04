import { useTranslation } from "../i18n/react";
import { Input, Button, IconButton, Select } from "./ui";
import { useEffect, useId, useMemo, useState, type KeyboardEvent, type RefObject } from "react";
import type { ModelInfo } from "../chat/types";
import { Icon } from "./Icon";
import { BrandIcon } from "./BrandIcon";
import { modelBrand } from "../chat/modelDisplay";
import { OTHER_MODEL_FAMILY, catalogGroups, modelFamily, modelFavoriteKey, pickerGroups, pickerModelName } from "../chat/modelPicker";
import { formatContextWindow } from "../chat/modelOffers";

const sameModel = (a?: ModelInfo, b?: ModelInfo) => !!a && !!b && a.provider === b.provider && a.id === b.id;
const contextLabel = (value?: number) => value && value > 0 ? formatContextWindow(value).replace(/k$/, "K") : undefined;
const formatPriceNumber = (value: number | undefined, currency: ModelInfo["currency"]) => {
	if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return undefined;
	const symbol = currency === "USD" ? "$" : "¥";
	if (value === 0) return `${symbol}0`;
	const precision = value < 0.01 ? 3 : 2;
	const rounded = Number(value.toFixed(precision));
	return `${symbol}${rounded}`;
};

/** Group by model family while retaining exact provider/model targets and independent filters. */
export function ModelPicker({ models, current, onSelect, onManage, onClose, favorites, onToggleFavorite, configurationHint, searchRef, disabled = false }: {
	configurationHint?: string;
	models: ModelInfo[];
	current?: ModelInfo;
	onSelect: (model: ModelInfo) => void;
	onManage: () => void;
	onClose: () => void;
	favorites: string[];
	onToggleFavorite: (model: ModelInfo) => void;
	disabled?: boolean;
	searchRef?: RefObject<HTMLInputElement>;
}) {
	const { t } = useTranslation("preferences");
	const familyLabel = (value: string) => value === OTHER_MODEL_FAMILY ? t("models.other") : value;
	const [query, setQuery] = useState("");
	const [provider, setProvider] = useState<string>();
	const [family, setFamily] = useState("");
	const [active, setActive] = useState(0);
	const id = useId();
	const providers = useMemo(() => pickerGroups(models, ""), [models]);
	const families = useMemo(() => [...new Set(models.map(modelFamily))], [models]);
	const groups = useMemo(() => {
		let startIndex = 0;
		const scoped = models.filter(model => (!provider || (model.relayId ?? model.provider) === provider) && (!family || modelFamily(model) === family));
		return catalogGroups(scoped, query).map((group) => {
			const section = { ...group, startIndex };
			startIndex += group.models.length;
			return section;
		});
	}, [models, query, provider, family]);
	const rows = useMemo(() => groups.flatMap((group) => group.models), [groups]);

	useEffect(() => {
		const selected = rows.findIndex((model) => sameModel(model, current));
		setActive(query ? 0 : Math.max(0, selected));
	}, [rows, query, current?.provider, current?.id]);
	useEffect(() => {
		document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: "nearest" });
	}, [id, active, rows]);
	useEffect(() => { if (provider && !providers.some((group) => group.key === provider)) setProvider(undefined); }, [provider, providers]);
	useEffect(() => { if (family && !families.includes(family)) setFamily(""); }, [family, families]);

	const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (event.nativeEvent.isComposing || event.keyCode === 229) return;
		if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
			event.preventDefault();
			setActive((value) => event.key === "Home" ? 0 : event.key === "End" ? Math.max(0, rows.length - 1) : Math.max(0, Math.min(rows.length - 1, value + (event.key === "ArrowDown" ? 1 : -1))));
		} else if (event.key === "Enter") {
			event.preventDefault();
			const model = rows[active] ?? rows[0];
			if (model && !disabled) onSelect(model);
		}
	};

	return <div className="model-catalog">
		<header className="model-catalog-header">
			<h2>{t("models.title")}</h2>
			<div className="model-catalog-header-actions">
				<Button variant="ghost" size="compact" onClick={onManage} disabled={disabled}><Icon name="settings" size={14} />{t("models.manage")}</Button>
				<IconButton aria-label={t("models.close")} onClick={onClose}><Icon name="close" size={16} /></IconButton>
			</div>
		</header>
		<div className="model-catalog-search"><Icon name="search" size={15} /><Input ref={searchRef} appearance="plain" autoFocus role="combobox" aria-expanded="true" aria-controls={id} aria-autocomplete="list" aria-activedescendant={rows[active] ? `${id}-${active}` : undefined} aria-label={t("models.search")} placeholder={t("models.placeholder")} value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={onKeyDown} /></div>
		<div className="model-provider-filters" role="group" aria-label={t("models.filters")}>
			<Select className="model-catalog-family" aria-label={t("models.family")} value={family} onChange={event => setFamily(event.target.value)}><option value="">{t("models.allFamilies")}</option>{families.map(name => <option key={name} value={name}>{familyLabel(name)}</option>)}</Select>
			<div className="model-provider-options" role="group" aria-label={t("models.byProvider")}>
				<Button variant="ghost" size="compact" aria-pressed={!provider} onClick={() => setProvider(undefined)}>{t("models.all")}</Button>
				{providers.map((group) => <Button variant="ghost" size="compact" key={group.key} aria-pressed={provider === group.key} onClick={() => setProvider(group.key)}>{group.name}</Button>)}
			</div>
		</div>
		<div className="model-catalog-list" role="listbox" aria-label={t("models.available")} id={id}>
			{groups.map((group, groupIndex) => <div className="model-catalog-section" role="group" aria-labelledby={`${id}-section-${groupIndex}`} key={group.key}>
				<div className="model-catalog-section-head" id={`${id}-section-${groupIndex}`}>{familyLabel(group.name)}</div>
				{group.models.map((model, offset) => {
					const index = group.startIndex + offset;
					const selected = sameModel(model, current);
					const favorite = favorites.includes(modelFavoriteKey(model));
					const name = pickerModelName(model);
					const providerName = model.providerName ?? model.provider;
					const showProvider = !provider || provider !== (model.relayId ?? model.provider);
					const brand = modelBrand(model.id, model.name, model.modelId);
					const context = contextLabel(model.contextWindow);
					const account = model.billingAccountId?.trim();
					const showAccount = !!account && account !== "未标注";
					const isFree = model.cost?.input === 0 && model.cost?.output === 0;
					const inputPrice = formatPriceNumber(model.cost?.input, model.currency) ?? t("models.pendingPrice");
					const outputPrice = formatPriceNumber(model.cost?.output, model.currency) ?? t("models.pendingPrice");
					const pricingText = isFree ? t("models.freeUse") : t("models.pricing", { input: inputPrice, output: outputPrice });
					const multiplier = model.priceMultiplier !== undefined && model.priceMultiplier !== 1 ? t("models.multiplier", { value: model.priceMultiplier }) : "";
					const tooltip = [
						`${name} (${model.id})`,
						t("models.provider", { name: providerName }),
						t("models.billing", { pricing: pricingText, multiplier }),
						showAccount ? t("models.account", { name: account }) : undefined,
					].filter(Boolean).join("\n");
					return <div className={`model-catalog-row${index === active ? " is-active" : ""}${selected ? " is-current" : ""}`} key={modelFavoriteKey(model)}>
						<button type="button" id={`${id}-${index}`} className="model-catalog-option" data-brand={brand} role="option" aria-selected={selected} aria-label={t("models.select", { provider: providerName, model: model.id })} title={tooltip} disabled={disabled} onMouseEnter={() => setActive(index)} onClick={() => onSelect(model)}>
							{brand && <span className="model-catalog-brand"><BrandIcon name={brand} size={16} /></span>}
							<span className="model-catalog-name">{name}</span>
							<span className="model-catalog-meta">
								{showProvider ? <span className="model-catalog-provider" title={providerName}>{providerName}</span> : <span className="sr-only">{providerName}</span>}
								{showProvider && context && <span className="model-catalog-separator" aria-hidden="true">·</span>}
								{context && <span className="model-catalog-spec" title={t("models.context", { window: context })}>{context}</span>}
								{isFree && <span className="model-catalog-free">{t("models.free")}</span>}
							</span>
							<span className="model-catalog-check" aria-label={selected ? t("models.current") : undefined}>{selected && <Icon name="check" size={16} />}</span>
						</button>
						<IconButton variant="ghost" className={`model-favorite${favorite ? " is-favorite" : ""}`} aria-label={t(favorite ? "models.unfavorite" : "models.favorite", { provider: providerName, model: name })} aria-pressed={favorite} title={favorite ? t("models.unfavoriteHint") : t("models.favoriteHint")} disabled={disabled} onClick={() => onToggleFavorite(model)}><Icon name="star" size={16} /></IconButton>
					</div>;
				})}
			</div>)}
			{!rows.length && <div className="model-catalog-empty" role="status"><Icon name="search" size={24} /><p>{models.length ? t("models.noMatch") : t("models.noModels")}</p><span>{models.length ? t("models.trySearch") : t("models.addModels")}</span></div>}
		</div>
		{configurationHint && <p className="menu-hint" role="status">{configurationHint}</p>}
	</div>;
}
