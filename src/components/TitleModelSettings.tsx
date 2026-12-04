import { useTranslation } from "../i18n/react";
import { useState } from "react";
import { useModelContext } from "../chat/modelContext";
import { useModelFavorites } from "../chat/useModelFavorites";
import { loadTitleModelSelection, saveTitleModelSelection, type TitleModelRef } from "../chat/titleGeneration";
import { pickerModelName } from "../chat/modelPicker";
import type { ModelInfo } from "../chat/types";
import { Button, Dialog, IconButton } from "./ui";
import { Icon } from "./Icon";
import { ModelPicker } from "./ModelPicker";
import { DisclosureLabel } from "./Disclosure";

const refOf = (model: ModelInfo): TitleModelRef => ({
	provider: model.provider,
	id: model.modelId ?? model.id,
	...(model.modelId ? { modelId: model.modelId } : {}),
	...(model.offerId ? { offerId: model.offerId } : {}),
});

const matchesRef = (model: ModelInfo, ref: TitleModelRef | undefined) =>
	!!ref && model.provider === ref.provider && (model.modelId ?? model.id) === (ref.modelId ?? ref.id);

/** Primary and backup models for AI conversation titles; saved per selection. */
export function TitleModelSettings({ onManage }: { onManage: () => void }) {
	const { t } = useTranslation("preferences");
	const { models } = useModelContext();
	const { favorites, toggleFavorite } = useModelFavorites();
	const [selection, setSelection] = useState(loadTitleModelSelection);
	const [picking, setPicking] = useState<"primary" | "fallback">();
	const catalog = models ?? [];
	const choose = (slot: "primary" | "fallback", model: ModelInfo) => {
		const next = { ...selection, [slot]: refOf(model) };
		setSelection(next);
		saveTitleModelSelection(next);
		setPicking(undefined);
	};
	const clear = (slot: "primary" | "fallback") => {
		const next = { ...selection, [slot]: undefined };
		setSelection(next);
		saveTitleModelSelection(next);
	};
	const row = (slot: "primary" | "fallback", label: string, hint: string) => {
		const model = catalog.find((item) => matchesRef(item, selection[slot]));
		const modelName = model ? pickerModelName(model) : undefined;
		return <div className="settings-row">
			<div className="settings-row-text"><span className="settings-row-title">{label}</span><span className="settings-row-hint">{hint}</span></div>
			<div className={`title-model-actions${model ? " has-value" : ""}`}>
				<Button variant="ghost" className="title-model-trigger" aria-label={t("titleModel.choose", { label })} title={modelName} disabled={!catalog.length} onClick={() => setPicking(slot)}>
					<span className="title-model-name">{modelName ?? (catalog.length ? t("titleModel.unset") : t("titleModel.noModels"))}</span>
				</Button>
				{model && <IconButton variant="ghost" size="compact" className="title-model-clear" aria-label={t("titleModel.clear", { label })} title={t("titleModel.exclude")} onClick={() => clear(slot)}><Icon name="close" size={12} /></IconButton>}
			</div>
		</div>;
	};
	const fallback = catalog.find((item) => matchesRef(item, selection.fallback));
	return <section className="settings-group title-model-settings" aria-labelledby="title-generation-heading">
		<div className="settings-row"><h3 id="title-generation-heading" className="settings-row-title">{t("titleModel.automatic")}</h3></div>
		{row("primary", t("titleModel.primary"), t("titleModel.primaryHint"))}
		<details className="settings-disclosure title-model-backup">
			<summary className="process-disclosure"><DisclosureLabel status={fallback ? pickerModelName(fallback) : selection.fallback ? t("titleModel.unavailable") : t("titleModel.unset")}>{t("titleModel.fallback")}</DisclosureLabel></summary>
			{row("fallback", t("titleModel.fallback"), t("titleModel.fallbackHint"))}
		</details>
		{picking && <Dialog className="model-catalog-dialog" aria-label={t("titleModel.dialog")} onClose={() => setPicking(undefined)}>
			<ModelPicker
				models={catalog}
				current={catalog.find((item) => matchesRef(item, selection[picking]))}
				onManage={() => { setPicking(undefined); onManage(); }}
				onSelect={(model) => choose(picking, model)}
				onClose={() => setPicking(undefined)}
				favorites={favorites}
				onToggleFavorite={toggleFavorite}
			/>
		</Dialog>}
	</section>;
}
