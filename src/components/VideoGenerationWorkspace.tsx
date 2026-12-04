import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { useEffect, useId, useRef } from "react";
import type { GenerationStudio } from "../workbench/useGenerationStudio";
import type { VideoJob } from "../workbench/videoGeneration";
import { Icon } from "./Icon";
import { GenerationPicker, ReferenceAddMenu, hasCanvasTarget, modelKey, modelOptions, splitModelKey } from "./GenerationPicker";
import { Button, IconButton, Input, Select, TextArea } from "./ui";
import type { ComposerProps } from "./GenerationWorkspace";
import { useReferenceDrop } from "./useReferenceDrop";

export function VideoControls({ studio, onConfigure, onSubmitted, variant, onOpenHistory }: ComposerProps) {
	const { t, i18n } = useTranslation("media");
	const id = useId();
	const input = useRef<HTMLInputElement>(null);
	const promptInput = useRef<HTMLTextAreaElement>(null);
	const drop = useReferenceDrop(studio.uploadReference);
	const { videos, drafts: { video: draft } } = studio;
	const services = videos.config?.services ?? [];
	const service = services.find((item) => item.id === draft.serviceId);
	const model = service?.models.find((item) => item.id === draft.modelId);
	const configured = !!service?.configured && !!model;
	const update = (patch: Partial<typeof draft>) => studio.updateDraft("video", patch);
	const canGenerate = configured && !studio.canvasLimitReached && !videos.loading && !videos.submitting && !videos.running && !!draft.prompt.trim() && model.durations.includes(draft.duration) && model.ratios.includes(draft.ratio) && (!studio.reference || model.referenceEnabled);
	const status = videos.loading ? t("workspace.videoLoading") : videos.running ? t("workspace.videoRunning") : configured ? "" : service?.connectionError ?? t("workspace.videoUnconfigured");
	// Same growth rule as the image panel: a few lines at rest, capped and scrollable.
	useEffect(() => {
		const node = promptInput.current;
		if (!node) return;
		node.style.height = "auto";
		node.style.height = `${Math.min(variant === "hero" ? 168 : 200, node.scrollHeight)}px`;
	}, [draft.prompt, variant, i18n.resolvedLanguage]);
	return <aside className="generation-controls" data-kind="video" data-variant={variant} aria-label={t("workspace.videoParameters")}>
		<header className="generation-controls-header"><span className="generation-mode-icon"><Icon name="video" size={20} /></span><div><h1>{t("workspace.generateVideo")}</h1><p>{t("workspace.videoTagline")}</p></div></header>
		<form className="generation-form" onSubmit={(event) => {
			event.preventDefault();
			if (!canGenerate) return;
			const canvasId = studio.prepareSubmitCanvas(draft.prompt);
			if (canvasId === undefined) return;
			void videos.generate({ serviceId: draft.serviceId, modelId: draft.modelId, prompt: draft.prompt, duration: draft.duration, ratio: draft.ratio, projectRoot: studio.project?.path, canvasId: canvasId || undefined }, studio.reference?.url);
			update({ prompt: "" }); onSubmitted?.();
		}} {...drop.handlers}>
			<div className="generation-fields">
				<div className="generation-field generation-field-prompt"><div className="generation-field-heading"><label htmlFor={`${id}-prompt`}>{t("workspace.prompt")}{i18n.resolvedLanguage !== "en" && <> <span>{uiI18n.t("workspaceContent:prompt")}</span></>}</label></div><TextArea ref={promptInput} id={`${id}-prompt`} rows={variant === "panel" ? 2 : 1} maxLength={32000} value={draft.prompt} aria-keyshortcuts="Control+Enter Meta+Enter" placeholder={hasCanvasTarget(studio) ? t("workspace.videoFollowup") : t("workspace.videoPlaceholder")} onChange={(event) => update({ prompt: event.target.value })} onPaste={(event) => { const file = Array.from(event.clipboardData.files).find((item) => item.type.startsWith("image/")); if (!file) return; event.preventDefault(); studio.uploadReference(file); }} onKeyDown={(event) => {
						if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
							event.preventDefault(); event.stopPropagation();
							if (canGenerate && !event.repeat) event.currentTarget.form?.requestSubmit();
						}
					}} /><p className="generation-field-hint">{t("workspace.videoPromptHint")}</p></div>
				<div className="generation-field generation-field-reference" data-filled={!!studio.reference}><span className="generation-field-label">{t("workspace.firstFrame")} <small>{t("workspace.optional")}</small></span><Input ref={input} className="generation-file-input" type="file" accept="image/png,image/jpeg,image/webp,image/gif" aria-label={t("workspace.uploadFirstFrame")} onChange={(event) => { const file = event.target.files?.[0]; if (file) studio.uploadReference(file); event.target.value = ""; }} />
					<div className={`generation-reference ${studio.reference ? "has-image" : "is-empty"} ${drop.dragging ? "is-dragging" : ""}`}>
						{studio.reference ? <><button type="button" className="generation-reference-image" aria-label={t("workspace.replaceFirstFrameName", { name: studio.reference.name })} onClick={() => input.current?.click()}><img src={studio.reference.url} alt={studio.reference.name} /></button><div className="generation-reference-caption"><span title={studio.reference.name}>{studio.reference.name}</span><IconButton size="compact" variant="ghost" aria-label={t("workspace.removeFirstFrame")} onClick={studio.removeReference}><Icon name="close" size={13} /></IconButton></div></> : <button type="button" className="generation-reference-upload" aria-label={t("workspace.addStartingFrame")} onClick={() => input.current?.click()}><Icon name="video" size={15} /><strong>{t("workspace.addFirstFrame")}</strong><span>{t("workspace.uploadVideoHint")}</span></button>}
					</div><p className="generation-field-hint">{t("workspace.videoReferenceHint")}</p>
				</div>
				<div className="generation-settings">
					<ReferenceAddMenu label={studio.reference ? t("workspace.replaceFirstFrame") : t("workspace.addFirstFrame")} onUpload={() => input.current?.click()} onHistory={onOpenHistory} />
					{services.length ? <div className="generation-field generation-field-model"><label htmlFor={`${id}-model`}>{t("workspace.model")}</label><GenerationPicker id={`${id}-model`} label={t("workspace.model")} icon="spark" value={service && model ? modelKey(service.id, model.id) : ""} placeholder={t("workspace.selectModel")} options={modelOptions(services, t("picker.missingKey"))} onChange={(value) => { const [serviceId, modelId] = splitModelKey(value); const next = services.find((item) => item.id === serviceId)?.models.find((item) => item.id === modelId); update({ serviceId, modelId, duration: next?.durations.includes(draft.duration) ? draft.duration : next?.durations[0] ?? 5, ratio: "9:16" }); }} />{!configured && <Button size="compact" variant="ghost" className="generation-configure-link" onClick={onConfigure}>{t("workspace.configure")}</Button>}</div>
						: <div className="generation-field generation-field-model"><Button size="compact" variant="ghost" className="generation-configure-link" onClick={onConfigure}><Icon name="plus" size={13} />{t("workspace.configureVideo")}</Button></div>}
					<fieldset className="generation-field generation-ratios"><legend>{t("workspace.ratio")}</legend><div role="group" aria-label={t("workspace.ratio")}><Button size="compact" variant="ghost" aria-pressed={draft.ratio === "9:16"} onClick={() => update({ ratio: "9:16" })}>9:16</Button></div></fieldset>
					{variant === "hero"
						? <div className="generation-field generation-field-params"><GenerationPicker id={`${id}-duration`} label={t("workspace.duration")} value={String(draft.duration)} placeholder={t("workspace.ratioDuration", { ratio: draft.ratio, seconds: draft.duration })} options={(model?.durations.length ? model.durations : [5]).map((duration) => ({ value: String(duration), label: t("workspace.seconds", { count: duration, seconds: duration }), display: t("workspace.ratioDuration", { ratio: draft.ratio, seconds: duration }) }))} onChange={(value) => update({ duration: Number(value) })} /></div>
						: <div className="generation-field generation-field-duration"><label htmlFor={`${id}-duration`}>{t("workspace.duration")}</label><Select id={`${id}-duration`} value={draft.duration} onChange={(event) => update({ duration: Number(event.target.value) })}>{(model?.durations.length ? model.durations : [5]).map((duration) => <option key={duration} value={duration}>{t("workspace.seconds", { count: duration, seconds: duration })}</option>)}</Select><p className="generation-field-hint">{t("workspace.durationHint")}</p></div>}
				</div>
				{studio.reference && !model?.referenceEnabled && <p className="generation-field-hint" role="status">{t("workspace.videoReferenceDisabled")}</p>}
				{studio.referenceError && <p className="generation-error" role="alert">{studio.referenceError}<IconButton size="compact" variant="ghost" aria-label={t("workspace.closeFileNotice")} onClick={studio.clearReferenceError}><Icon name="close" /></IconButton></p>}
			</div>
			{status && <p className="generation-service-status" id={`${id}-connection`} role="status">{status}</p>}
			<footer className="generation-submit"><Button type="submit" variant="primary" size="primary" title={variant === "hero" ? t("workspace.generateVideo") : undefined} aria-label={t("workspace.generateVideo")} disabled={!canGenerate} loading={videos.submitting} aria-describedby={status ? `${id}-connection` : undefined}><Icon name={variant === "hero" ? "arrow" : "video"} /><span className="generation-submit-label">{t("workspace.generateVideo")}</span></Button></footer>
		</form>
		{drop.dragging && <div className="generation-dropzone" aria-hidden="true"><span className="generation-dropzone-icon"><Icon name="video" size={20} /></span><strong>{t("workspace.dropVideo")}</strong><small>{t("workspace.formats")}</small></div>}
	</aside>;
}

/** Restores a settled job's prompt and, when the model still exists, its route. */
export function reuseVideo(studio: GenerationStudio, job: VideoJob) {
	const service = studio.videos.config?.services.find((item) => item.id === job.serviceId);
	const model = service?.models.find((item) => item.id === job.modelId);
	studio.updateDraft("video", { prompt: job.prompt, ...(model ? { serviceId: service!.id, modelId: model.id, duration: job.duration, ratio: "9:16" } : {}) });
}
