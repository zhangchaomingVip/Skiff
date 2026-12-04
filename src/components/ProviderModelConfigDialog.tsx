import { useTranslation } from "../i18n/react";
import { useId, useRef } from "react";
import { formatContextWindow } from "../chat/modelOffers";
import { DEFAULT_THINKING_LEVELS, THINKING_LEVELS, type ModelSpec, type ProviderModel } from "../chat/useProviders";
import { Icon } from "./Icon";
import { Button, Dialog, IconButton, Input, Select } from "./ui";

type ProviderModelConfigDialogProps = {
	model: ModelSpec & Partial<ProviderModel>;
	providerEnabled: boolean;
	disabled: boolean;
	onPatch: (value: Partial<ProviderModel>) => void;
	onClose: () => void;
};

export function ProviderModelConfigDialog({ model, providerEnabled, disabled, onPatch, onClose }: ProviderModelConfigDialogProps) {
	const { t } = useTranslation("connections");
	const id = useId();
	const maxTokens = useRef<HTMLInputElement>(null);
	const reasoning = model.reasoning !== false;
	const thinkingLevels = model.thinkingLevels ?? DEFAULT_THINKING_LEVELS;
	const alias = model.alias.trim();
	return <Dialog className="provider-model-config-dialog" aria-labelledby={`${id}-title`} aria-describedby={`${id}-model-id`} initialFocus={maxTokens} onClose={onClose}>
		<header className="provider-model-config-header">
			<div><h2 id={`${id}-title`}>{t("model.title")}{alias ? ` · ${alias}` : ""}</h2><p id={`${id}-model-id`}>{model.modelId || t("model.missingId")}</p></div>
			<IconButton variant="ghost" aria-label={t("model.close")} onClick={onClose}><Icon name="close" /></IconButton>
		</header>
		<form onSubmit={(event) => { event.preventDefault(); onClose(); }}>
			<div className="provider-model-config-body">
				{!providerEnabled && <p className="provider-model-config-notice" role="status">{t("model.disabledProvider")}</p>}
				<section className="provider-model-config-section" aria-labelledby={`${id}-basic`}>
					<h3 id={`${id}-basic`}>{t("model.basic")}</h3>
					<div className="provider-model-config-grid">
						<label className="provider-model-config-field">{t("model.maxOutput")}<Input ref={maxTokens} type="number" required min={1} max={model.contextWindow} step={1} value={model.maxTokens || ""} disabled={disabled} aria-describedby={`${id}-output-hint`} onChange={(event) => onPatch({ maxTokens: Number(event.target.value) })} /><small id={`${id}-output-hint`}>{t("model.maxHint")}</small></label>
					</div>
					<div className="provider-model-config-context"><span>{t("model.context")} <strong>{formatContextWindow(model.contextWindow)}</strong></span><small>{t("model.contextHint")}</small></div>
				</section>
				<section className="provider-model-config-section" aria-labelledby={`${id}-capabilities`}>
					<h3 id={`${id}-capabilities`}>{t("model.capabilities")}</h3>
					<div className="provider-model-config-grid">
						{([["reasoning", t("model.reasoning")], ["vision", t("model.vision")], ["tools", t("model.tools")], ["streaming", t("model.streaming")]] as const).map(([key, label]) => <label className="provider-model-config-capability" data-disabled={disabled || undefined} key={key}><span>{label}</span><span className="switch"><input type="checkbox" role="switch" checked={model[key] ?? true} disabled={disabled} onChange={(event) => onPatch({ [key]: event.target.checked })} /><span className="slider" /></span></label>)}
					</div>
					{reasoning && <div className="provider-model-config-thinking" role="group" aria-labelledby={`${id}-thinking`}>
						<span id={`${id}-thinking`}>{t("model.thinking")}</span>
						<div className="provider-model-config-levels">{THINKING_LEVELS.map((level) => <label key={level}><input type="checkbox" checked={thinkingLevels.includes(level)} disabled={disabled} onChange={(event) => onPatch({ thinkingLevels: THINKING_LEVELS.filter((item) => item === level ? event.target.checked : thinkingLevels.includes(item)) })} /><span>{thinkingLevels.includes(level) && <Icon name="check" size={12} />}{level}</span></label>)}</div>
					</div>}
				</section>
				<section className="provider-model-config-section" aria-labelledby={`${id}-pricing`}>
					<h3 id={`${id}-pricing`}>{t("model.pricing")}</h3>
					<p className="provider-model-config-hint" id={`${id}-pricing-hint`}>{t("model.priceHint")}</p>
					<label className="provider-model-config-field provider-model-config-currency">{t("model.currency")}<Select value={model.currency} disabled={disabled} onChange={(event) => onPatch({ currency: event.target.value as "CNY" | "USD" })}><option value="CNY">CNY</option><option value="USD">USD</option></Select></label>
					<div className="provider-model-config-grid">
						{([["inputCost", t("model.input")], ["outputCost", t("model.output")], ["cacheReadCost", t("model.cacheRead")], ["cacheWriteCost", t("model.cacheWrite")]] as const).map(([key, label]) => <label className="provider-model-config-field" key={key}>{t("model.perMillion", { label })}<Input type="number" min={0} step="any" placeholder="0" value={model[key] || ""} disabled={disabled} aria-describedby={`${id}-pricing-hint`} onChange={(event) => onPatch({ [key]: Number(event.target.value) })} /></label>)}
					</div>
				</section>
			</div>
			<footer className="provider-model-config-footer"><small>{t("model.saveHint")}</small><Button type="submit" variant="primary">{t("model.done")}</Button></footer>
		</form>
	</Dialog>;
}
