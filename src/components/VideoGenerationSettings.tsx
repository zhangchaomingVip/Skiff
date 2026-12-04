import { renderMessage } from "../i18n/message";
import { useTranslation } from "../i18n/react";
import { forwardRef, useState } from "react";
import { settingsProviderEndpointLabel, settingsProviderEndpointTitle } from "../chat/settingsModels";
import { defaultVideoModel, videoGenerationNative, type VideoService, type VideoServiceInput } from "../workbench/videoGeneration";
import type { GenerationStudio } from "../workbench/useGenerationStudio";
import { useSettingsEditor, type SettingsEditorHandle } from "./settingsEditor";
import { ConfirmDialog } from "./ConfirmDialog";
import { Icon } from "./Icon";
import { Button, IconButton, Input } from "./ui";
import type { RelaySpec } from "../chat/useProviders";
import { ServiceConnectionFields } from "./ServiceConnectionFields";

type Draft = { kind: "service"; input: VideoServiceInput; original: string };
export const VideoGenerationSettings = forwardRef<SettingsEditorHandle, { videos: GenerationStudio["videos"]; relays?: RelaySpec[]; onLockChange: (locked: boolean, pending: boolean) => void }>(function VideoGenerationSettings({ videos, relays = [], onLockChange }, ref) {
	const { t, i18n } = useTranslation("media");
	const joinModels = (models: string[]) => models.join(i18n.resolvedLanguage === "en" ? ", " : "、");
	const { draft, setDraft, pending, error, setError, contentRef, closeDraft, mutate, rememberEditorTrigger } = useSettingsEditor<Draft>({ ref, onLockChange, isDirty: (value) => JSON.stringify(value.input) !== value.original });
	const [removing, setRemoving] = useState<VideoService>();
	const services = videos.config?.services ?? [];
	const edit = (service?: VideoService) => {
		rememberEditorTrigger();
		const input: VideoServiceInput = service ? { id: service.id, name: service.name, baseUrl: service.baseUrl, relayId: service.relayId, models: structuredClone(service.models), defaultModel: service.defaultModel, apiKey: "", makeDefault: videos.config?.defaultServiceId === service.id } : { name: t("settings.videoDefaultName"), baseUrl: "https://api.aisenyu.com/v1", apiKey: "", models: [structuredClone(defaultVideoModel)], defaultModel: defaultVideoModel.id, makeDefault: !services.length };
		setDraft({ kind: "service", input, original: JSON.stringify(input) });
	};
	const setDefault = (service: VideoService) => void mutate(async () => {
		videos.setConfig(await videoGenerationNative.save({
			id: service.id,
			name: service.name,
			baseUrl: service.baseUrl,
			relayId: service.relayId,
			models: service.models,
			defaultModel: service.defaultModel,
			apiKey: "",
			makeDefault: true,
		}));
		return true;
	});
	const patch = (input: Partial<VideoServiceInput>) => setDraft((current) => current && ({ ...current, input: { ...current.input, ...input } }));
	return <section ref={contentRef} className="settings-page image-generation-settings" aria-labelledby="video-generation-title">
		<h2 id="video-generation-title">{t("settings.videoTitle")}</h2><p className="muted">{t("settings.videoDescription")}</p>
		{!draft ? <>
			<div className="image-settings-section-head">
				<h3>{t("settings.videoServices")}{services.length > 0 && <span className="image-settings-count">{services.length}</span>}</h3>
				<Button variant="primary" data-settings-focus="video:add" onClick={() => edit()} disabled={pending || videos.loading || !videos.config}><Icon name="plus" size={14} />{t("settings.addVideo")}</Button>
			</div>
			{!!services.length && <section className="provider-list family-card image-provider-list" aria-label={t("settings.videoList")}>{services.map((service) => {
				const isDefault = videos.config?.defaultServiceId === service.id;
				const primaryModel = service.defaultModel || service.models[0]?.id || "";
				const modelSummary = service.models.length > 1 ? t("settings.modelSummary", { model: primaryModel, count: service.models.length }) : primaryModel || t("settings.modelCount", { count: service.models.length });
				const allModelsTitle = joinModels(service.models.map((model) => model.id));
				return <div className={`provider-row provider-relay-row${isDefault ? " is-default" : ""}`} key={service.id}>
					<div className="provider-relay-main">
						<span className="provider-avatar"><Icon name="video" size={20} /></span>
						<span className="provider-row-text">
							<span className="provider-row-title">
								<strong title={service.name}>{service.name}</strong>
								{isDefault && <span className="provider-tag image-default-tag">{t("settings.default")}</span>}
								{service.relayId && <span className="provider-tag">{t("settings.reference", { name: relays.find((relay) => relay.id === service.relayId)?.name ?? t("settings.providerUnavailable") })}</span>}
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
							{!isDefault && <IconButton type="button" variant="ghost" size="compact" className="image-set-default-button" disabled={pending || videos.loading} onClick={() => setDefault(service)} aria-label={t("settings.defaultVideoName", { name: service.name })} title={t("settings.defaultVideo")}><Icon name="star" size={15} /></IconButton>}
							<IconButton type="button" variant="ghost" size="compact" disabled={pending || videos.loading} onClick={() => edit(service)} data-settings-focus={`video:${service.id}`} aria-label={t("settings.editVideoName", { name: service.name })} title={t("settings.editVideo")}><Icon name="edit" size={15} /></IconButton>
							<IconButton type="button" variant="ghost" size="compact" disabled={pending || videos.loading} onClick={() => setRemoving(service)} aria-label={t("settings.deleteVideoName", { name: service.name })} title={t("settings.deleteVideo")}><Icon name="trash" size={15} /></IconButton>
						</div>
					</div>
				</div>;
			})}</section>}
			{videos.config && !services.length && <p className="muted">{t("settings.emptyVideo")}</p>}
		</> : <form onSubmit={(event) => { event.preventDefault(); void mutate(async () => { videos.setConfig(await videoGenerationNative.save(draft.input)); closeDraft(); return true; }); }}>
			<div className="image-settings-actions"><Button onClick={closeDraft} disabled={pending}><Icon name="arrowLeft" />{t("settings.back")}</Button></div>
			<fieldset className="settings-config" disabled={pending}><div className="settings-group">
				<div className="settings-row is-stacked"><label htmlFor="video-service-name" className="settings-row-title">{t("settings.name")}</label><Input id="video-service-name" required maxLength={64} value={draft.input.name} onChange={(event) => patch({ name: event.target.value })} /></div>
				<ServiceConnectionFields kind="video" value={draft.input} relays={relays ?? []} hasSavedKey={!!services.find((service) => service.id === draft.input.id && !service.relayId && service.configured)} onChange={patch} />
				{draft.input.models.map((model, index) => <div className="settings-row is-stacked" key={index}><label htmlFor={`video-model-${index}`} className="settings-row-title">{t("settings.modelId", { index: index + 1 })}</label><Input id={`video-model-${index}`} required value={model.id} onChange={(event) => patch({ models: draft.input.models.map((value, position) => position === index ? { ...value, id: event.target.value } : value), defaultModel: draft.input.defaultModel === model.id ? event.target.value : draft.input.defaultModel })} /><span className="settings-row-hint">{t("settings.videoModelHint")}</span></div>)}
				{draft.input.models.map((model, index) => <div className="settings-row" key={`reference-${index}`}><div className="settings-row-text"><label className="settings-row-title" htmlFor={`video-reference-${index}`}>{t("settings.videoReference")}</label><span className="settings-row-hint">{t("settings.videoReferenceHint")}</span></div><label className="switch"><input id={`video-reference-${index}`} type="checkbox" checked={model.referenceEnabled} onChange={(event) => patch({ models: draft.input.models.map((item, position) => position === index ? { ...item, referenceEnabled: event.target.checked } : item) })} /><span className="slider" /></label></div>)}
				<div className="settings-row"><label className="settings-row-title" htmlFor="video-default">{t("settings.defaultVideo")}</label><label className="switch"><input id="video-default" type="checkbox" checked={draft.input.makeDefault} onChange={(event) => patch({ makeDefault: event.target.checked })} /><span className="slider" /></label></div>
			</div><div className="image-settings-actions"><Button type="submit" variant="primary" loading={pending}>{t("settings.saveVideo")}</Button><Button onClick={closeDraft}>{t("settings.cancel")}</Button></div></fieldset>
		</form>}
		{(error || videos.error) && <div className="image-settings-error">
			<p role="alert" className="generation-gallery-error">{renderMessage(error ?? videos.error)}</p>
			{videos.error && !draft && <Button type="button" variant="ghost" size="compact" disabled={pending || videos.loading} loading={videos.loading} onClick={() => void videos.refresh()}>{t("settings.reload")}</Button>}
		</div>}
		{removing && <ConfirmDialog title={t("settings.deleteVideoTitle", { name: removing.name })} description={t("settings.deleteVideoDescription")} onClose={() => setRemoving(undefined)} onConfirm={() => { void mutate(async () => { try { videos.setConfig(await videoGenerationNative.remove(removing.id)); return true; } catch (reason) { setError(String(reason)); return false; } }); }} />}
	</section>;
});
