import { renderMessage } from "../i18n/message";
import { useTranslation } from "../i18n/react";
import { forwardRef, useState } from "react";
import { settingsProviderEndpointLabel, settingsProviderEndpointTitle } from "../chat/settingsModels";
import type { RelaySpec } from "../chat/useProviders";
import { defaultImageModel, imageGenerationNative, type ImageConcurrencyLimit, type ImageService, type ImageServiceInput } from "../workbench/imageGeneration";
import { imageResolutions, imageSizePresets, maxImageSizes, parseImageSizes } from "../workbench/imageSizes";
import type { GenerationStudio } from "../workbench/useGenerationStudio";
import { useSettingsEditor, type SettingsEditorHandle } from "./settingsEditor";
import { ConfirmDialog } from "./ConfirmDialog";
import { Icon } from "./Icon";
import { Button, IconButton, Input, SegmentedControl, Select } from "./ui";
import { ServiceConnectionFields } from "./ServiceConnectionFields";

let modelKeySeed = 0;
const nextModelKey = () => `img-model-${++modelKeySeed}`;

type DraftModel = { key: string; id: string; sizes: string[]; sizeDraft: string };
type Draft = { kind: "service"; input: Omit<ImageServiceInput, "models">; models: DraftModel[]; original: string };

const draftSnapshot = (input: Draft["input"], models: DraftModel[]) => JSON.stringify([input, models.map(({ id, sizes, sizeDraft }) => [id, sizes, sizeDraft])]);

const CONCURRENCY_LIMITS = [3, 5, 10, 0] as const;

export const ImageGenerationSettings = forwardRef<SettingsEditorHandle, {
	images: GenerationStudio["images"];
	relays?: RelaySpec[];
	onLockChange: (locked: boolean, pending: boolean) => void;
}>(function ImageGenerationSettings({ images, relays, onLockChange }, ref) {
	const { t, i18n } = useTranslation("media");
	const joinModels = (models: string[]) => models.join(i18n.resolvedLanguage === "en" ? ", " : "、");
	const { draft, setDraft, pending, error, setError, contentRef, closeDraft, mutate, rememberEditorTrigger } = useSettingsEditor<Draft>({
		ref,
		onLockChange,
		isDirty: (value) => draftSnapshot(value.input, value.models) !== value.original,
	});
	const [removing, setRemoving] = useState<ImageService>();
	const services = images.config?.services ?? [];

	const edit = (service?: ImageService) => {
		rememberEditorTrigger();
		const input: Draft["input"] = service
			? { id: service.id, name: service.name, baseUrl: service.baseUrl, relayId: service.relayId, defaultModel: service.defaultModel, apiKey: "", makeDefault: images.config?.defaultServiceId === service.id }
			: { name: "OpenAI", baseUrl: "https://api.openai.com/v1", apiKey: "", defaultModel: defaultImageModel.id, makeDefault: !services.length };
		const models: DraftModel[] = (service ? service.models : [defaultImageModel]).map((model) => ({
			key: nextModelKey(),
			id: model.id,
			sizes: [...model.sizes],
			sizeDraft: "",
		}));
		setDraft({ kind: "service", input, models, original: draftSnapshot(input, models) });
	};

	const setDefault = (service: ImageService) => void mutate(async () => {
		const next = await imageGenerationNative.save({
			id: service.id,
			name: service.name,
			baseUrl: service.baseUrl,
			relayId: service.relayId,
			models: service.models,
			defaultModel: service.defaultModel,
			apiKey: "",
			makeDefault: true,
		});
		images.setConfig(next);
		return true;
	});

	const patch = (input: Partial<Draft["input"]>) => setDraft((current) => current && ({ ...current, input: { ...current.input, ...input } }));
	const patchModel = (modelKey: string, updater: (model: DraftModel) => DraftModel) => setDraft((current) => current && ({
		...current,
		models: current.models.map((item) => item.key === modelKey ? updater(item) : item),
	}));

	const commitSizeDraft = (modelKey: string) => setDraft((current) => {
		if (!current) return current;
		return {
			...current,
			models: current.models.map((item) => {
				if (item.key !== modelKey) return item;
				const parsed = parseImageSizes(item.sizeDraft);
				if (!parsed.length) return item;
				const merged = [...new Set([...item.sizes, ...parsed])].slice(0, maxImageSizes);
				return { ...item, sizes: merged, sizeDraft: "" };
			}),
		};
	});

	const submit = () => mutate(async () => {
		if (!draft) return false;
		const models = draft.models.map((model) => ({
			id: model.id.trim(),
			sizes: [...new Set([...model.sizes, ...parseImageSizes(model.sizeDraft)])],
		}));
		const next = await imageGenerationNative.save({ ...draft.input, models });
		images.setConfig(next);
		closeDraft();
		return true;
	});

	return <section ref={contentRef} className="settings-page image-generation-settings" aria-labelledby="image-generation-title">
		<h2 id="image-generation-title">{t("settings.imageTitle")}</h2>
		<p className="muted">{t("settings.imageDescription")}</p>
		{!draft ? <>
			<div className="settings-group">
				<div className="settings-row">
					<div className="settings-row-text">
						<span className="settings-row-title">{t("settings.concurrency")}</span>
						<span id="image-concurrency-hint" className="settings-row-hint">{t("settings.concurrencyHint")}</span>
					</div>
					<SegmentedControl
						label={t("settings.concurrency")}
						value={String(images.config?.concurrencyLimit ?? 5) as `${ImageConcurrencyLimit}`}
						disabled={pending || images.loading || !images.config}
						options={CONCURRENCY_LIMITS.map(limit => ({ value: String(limit) as `${ImageConcurrencyLimit}`, label: limit ? t("settings.concurrentCount", { count: limit }) : t("settings.unlimited") }))}
						onChange={(value) => {
							const limit = Number(value) as ImageConcurrencyLimit;
							void mutate(async () => { images.setConfig(await imageGenerationNative.setConcurrency(limit)); return true; });
						}}
					/>
				</div>
			</div>
			<div className="image-settings-section-head">
				<h3>{t("settings.services")}{services.length > 0 && <span className="image-settings-count">{services.length}</span>}</h3>
				<Button variant="primary" data-settings-focus="image:add" onClick={() => edit()} disabled={pending || images.loading || !images.config}><Icon name="plus" size={14} />{t("settings.addImage")}</Button>
			</div>
			{!!services.length && <section className="provider-list family-card image-provider-list" aria-label={t("settings.imageList")}>{services.map((service) => {
				const isDefault = images.config?.defaultServiceId === service.id;
				const primaryModel = service.defaultModel || service.models[0]?.id || "";
				const modelSummary = service.models.length > 1 ? t("settings.modelSummary", { model: primaryModel, count: service.models.length }) : primaryModel || t("settings.modelCount", { count: service.models.length });
				const allModelsTitle = joinModels(service.models.map((model) => model.id));
				return <div className={`provider-row provider-relay-row${isDefault ? " is-default" : ""}`} key={service.id}>
					<div className="provider-relay-main">
						<span className="provider-avatar"><Icon name="imageSpark" size={20} /></span>
						<span className="provider-row-text">
							<span className="provider-row-title">
								<strong title={service.name}>{service.name}</strong>
								{isDefault && <span className="provider-tag image-default-tag">{t("settings.default")}</span>}
								{service.relayId && <span className="provider-tag">{t("settings.reference", { name: relays?.find((relay) => relay.id === service.relayId)?.name ?? t("settings.providerUnavailable") })}</span>}
							</span>
							<small className="provider-row-meta">
								<span className="provider-row-endpoint" title={settingsProviderEndpointTitle(service.baseUrl)}>{settingsProviderEndpointLabel(service.baseUrl)}</span>
								<span className="provider-row-count" title={allModelsTitle}>· {modelSummary}</span>
							</small>
							{service.connectionError && <small className="form-error">{service.connectionError}</small>}
						</span>
					</div>
					<div className="provider-row-side">
						<span className="settings-key-fingerprint" title={t("settings.fingerprint")}>Key {service.keyHint}</span>
						<div className="provider-row-actions">
							{!isDefault && <IconButton type="button" variant="ghost" size="compact" className="image-set-default-button" disabled={pending || images.loading} onClick={() => setDefault(service)} aria-label={t("settings.defaultImageName", { name: service.name })} title={t("settings.defaultImage")}><Icon name="star" size={15} /></IconButton>}
							<IconButton type="button" variant="ghost" size="compact" disabled={pending || images.loading} onClick={() => edit(service)} data-settings-focus={`image:${service.id}`} aria-label={t("settings.editImageName", { name: service.name })} title={t("settings.editImage")}><Icon name="edit" size={15} /></IconButton>
							<IconButton type="button" variant="ghost" size="compact" disabled={pending || images.loading} onClick={() => setRemoving(service)} aria-label={t("settings.deleteImageName", { name: service.name })} title={t("settings.deleteImage")}><Icon name="trash" size={15} /></IconButton>
						</div>
					</div>
				</div>;
			})}</section>}
			{images.config && !services.length && <p className="muted">{t("settings.emptyImage")}</p>}
		</> : <form onSubmit={(event) => { event.preventDefault(); void submit(); }}>
			<div className="image-settings-actions"><Button onClick={closeDraft} disabled={pending}><Icon name="arrowLeft" />{t("settings.back")}</Button></div>
			<fieldset className="settings-config" disabled={pending}>
				<div className="settings-group">
					<div className="settings-row is-stacked"><label htmlFor="image-service-name" className="settings-row-title">{t("settings.name")}</label><Input id="image-service-name" required maxLength={64} value={draft.input.name} onChange={(event) => patch({ name: event.target.value })} /></div>
					<ServiceConnectionFields kind="image" value={draft.input} relays={relays ?? []} hasSavedKey={!!services.find((service) => service.id === draft.input.id && !service.relayId && service.configured)} onChange={patch} />
				</div>
				<h3>{t("settings.imageModels")}</h3><p className="muted">{t("settings.modelHint")}</p>
				{draft.models.map((model, index) => {
					const draftSizes = parseImageSizes(model.sizeDraft);
					const combinedCount = new Set([...model.sizes, ...draftSizes]).size;
					return <div className="settings-group" key={model.key}>
						<div className="settings-row is-stacked">
							<label htmlFor={`image-model-${model.key}`} className="settings-row-title">{t("settings.modelId", { index: index + 1 })}</label>
							<Input id={`image-model-${model.key}`} required value={model.id} onChange={(event) => {
								const nextId = event.target.value;
								setDraft((current) => current && ({
									...current,
									input: { ...current.input, defaultModel: current.input.defaultModel === model.id ? nextId : current.input.defaultModel },
									models: current.models.map((item) => item.key === model.key ? { ...item, id: nextId } : item),
								}));
							}} />
						</div>
						<div className="settings-row is-stacked">
							<div className="image-sizes-label-row">
								<label htmlFor={`image-sizes-${model.key}`} className="settings-row-title">{t("settings.sizes", { index: index + 1 })}</label>
								<span className="settings-row-hint">{model.sizes.length} / {maxImageSizes}</span>
							</div>
							{model.sizes.length > 0 && <div className="image-size-chips" role="list" aria-label={t("settings.configuredSizes", { index: index + 1 })}>
								{model.sizes.map((size) => <span className="image-size-chip" role="listitem" key={size}>
									<span>{size}</span>
									<button type="button" className="image-size-chip-remove" aria-label={t("settings.removeSize", { size })} title={t("settings.remove", { value: size })} onClick={() => patchModel(model.key, (item) => ({ ...item, sizes: item.sizes.filter((value) => value !== size) }))}><Icon name="close" size={11} /></button>
								</span>)}
							</div>}
							<div className="image-size-input-row">
								<Input
									id={`image-sizes-${model.key}`}
									required={model.sizes.length === 0}
									placeholder={t("settings.sizePlaceholder")}
									value={model.sizeDraft}
									onChange={(event) => patchModel(model.key, (item) => ({ ...item, sizeDraft: event.target.value }))}
									onKeyDown={(event) => {
										if (event.key === "Enter" && model.sizeDraft.trim()) {
											event.preventDefault();
											commitSizeDraft(model.key);
										}
									}}
								/>
								<Button type="button" size="compact" disabled={!draftSizes.length || combinedCount > maxImageSizes} onClick={() => commitSizeDraft(model.key)}>{t("settings.add")}</Button>
							</div>
							<span className="settings-row-hint">{t("settings.sizesHint")}</span>
						</div>
						<div className="image-settings-actions" role="group" aria-label={t("settings.presets", { index: index + 1 })}>{imageResolutions.map((resolution) => {
							const merged = [...new Set([...model.sizes, ...imageSizePresets[resolution]])];
							return <Button key={resolution} size="compact" disabled={merged.length > maxImageSizes || merged.length === model.sizes.length} title={merged.length > maxImageSizes ? t("settings.sizeLimit") : joinModels(imageSizePresets[resolution])} onClick={() => patchModel(model.key, (item) => ({ ...item, sizes: merged }))}>{t("settings.addResolution", { resolution })}</Button>;
						})}</div>
						<p className="settings-row-hint">{t("settings.presetHint")}</p>
						{draft.models.length > 1 && <div className="image-settings-actions"><Button onClick={() => setDraft((current) => {
							if (!current) return current;
							const models = current.models.filter((item) => item.key !== model.key);
							return {
								...current,
								input: { ...current.input, defaultModel: current.input.defaultModel === model.id ? models[0].id : current.input.defaultModel },
								models,
							};
						})}>{t("settings.removeModel", { index: index + 1 })}</Button></div>}
					</div>;
				})}
				<div className="image-settings-actions"><Button disabled={draft.models.length >= 32} onClick={() => setDraft((current) => current && ({ ...current, models: [...current.models, { key: nextModelKey(), id: "", sizes: ["1024x1024"], sizeDraft: "" }] }))}><Icon name="plus" />{t("settings.addModel")}</Button></div>
				<div className="settings-group">
					<div className="settings-row is-stacked"><label htmlFor="image-default-model" className="settings-row-title">{t("settings.defaultModel")}</label><Select id="image-default-model" value={draft.input.defaultModel} onChange={(event) => patch({ defaultModel: event.target.value })}>{draft.models.map((model) => <option key={model.key} value={model.id}>{model.id || t("settings.missingModel")}</option>)}</Select></div>
					<div className="settings-row">
						<label className="settings-row-title" htmlFor="image-service-default">{t("settings.defaultImage")}</label>
						<label className="switch"><input id="image-service-default" type="checkbox" checked={draft.input.makeDefault} onChange={(event) => patch({ makeDefault: event.target.checked })} /><span className="slider" /></label>
					</div>
				</div>
				<div className="image-settings-actions"><Button type="submit" variant="primary" loading={pending}>{t("settings.saveImage")}</Button><Button onClick={closeDraft}>{t("settings.cancel")}</Button></div>
			</fieldset>
		</form>}
		{(error || images.error) && <div className="image-settings-error">
			<p role="alert" className="generation-gallery-error">{renderMessage(error ?? images.error)}</p>
			{images.error && !draft && <Button type="button" variant="ghost" size="compact" disabled={pending || images.loading} loading={images.loading} onClick={() => void images.refresh()}>{t("settings.reload")}</Button>}
		</div>}
		{removing && <ConfirmDialog title={t("settings.deleteImageTitle", { name: removing.name })} description={t("settings.deleteImageDescription")} onClose={() => setRemoving(undefined)} onConfirm={() => { void mutate(async () => { try { images.setConfig(await imageGenerationNative.remove(removing.id)); return true; } catch (reason) { setError(String(reason)); return false; } }); }} />}
	</section>;
});
