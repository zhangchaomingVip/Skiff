import { i18n as uiI18n } from "../i18n/core";
import { renderMessage } from "../i18n/message";
import type { TFunction } from "i18next";
import { useTranslation } from "../i18n/react";
import { formatLocale } from "../i18n/format";
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { VideoControls, reuseVideo } from "./VideoGenerationWorkspace";
import { createPortal } from "react-dom";
import type { GenerationAsset, GenerationKind, GenerationStudio } from "../workbench/useGenerationStudio";
import { Icon } from "./Icon";
import { GenerationPicker, ReferenceAddMenu, hasCanvasTarget, modelKey, modelOptions, splitModelKey } from "./GenerationPicker";
import { ConfirmDialog } from "./ConfirmDialog";
import { CopyButton } from "./CopyButton";
import { ImageLightbox } from "./ImageLightbox";
import { assetCanvasId } from "../workbench/designCanvases";
import { Button, Dialog, IconButton, Input, Popover, TextArea, Tooltip } from "./ui";
import { useReferenceDrop } from "./useReferenceDrop";
import "./generation-workspace.css";
import { imageJobPending, sizeRatio, type ImageJob } from "../workbench/imageGeneration";
import { imageResolution, imageResolutions } from "../workbench/imageSizes";
import { videoJobActive, videoJobUnsettled, type VideoJob } from "../workbench/videoGeneration";

const imageAccept = "image/png,image/jpeg,image/webp,image/gif";
const imageRatios = ["1:1", "9:16", "16:9", "3:4", "4:3", "3:2", "2:3", "21:9"];
const qualityValues = ["auto", "low", "medium", "high"] as const;

function imageRatio(size: string) {
	const ratio = sizeRatio(size);
	return imageRatios.find((option) => sizeRatio(option.replace(":", "x")) === ratio) ?? ratio;
}

function RatioBox({ size }: { size: string }) {
	const [width, height] = size.split(/[x:]/).map(Number);
	const longest = Math.max(width, height) || 1;
	return <span className="generation-ratio-glyph" aria-hidden="true"><span className="generation-ratio-shape" style={{ width: `${width / longest * 100}%`, height: `${height / longest * 100}%` }} /></span>;
}

/** Ratio and resolution share one chip so the composer stays on a single row;
 *  the panel follows the reference picker instead of two always-open chip rows. */
function ImageSizeMenu({ size, sizes, quality, onQuality, onChange, onConfigure }: { size: string; sizes: string[]; quality?: string; onQuality: (quality: string) => void; onChange: (size: string) => void; onConfigure: () => void }) {
	const { t, i18n } = useTranslation("media");
	const qualityOptions = qualityValues.map(value => ({ value, label: t(`quality.${value}`) }));
	const qualityLabel = quality && quality !== "auto" ? qualityOptions.find((option) => option.value === quality)?.label : undefined;
	const [open, setOpen] = useState(false);
	const [pointer, setPointer] = useState(false);
	const trigger = useRef<HTMLButtonElement>(null);
	const menu = useRef<HTMLDivElement>(null);
	const configured = sizes.length > 0;
	const resolution = imageResolution(size);
	const ratio = size ? imageRatio(size) : "1:1";
	const ratios = [...imageRatios, ...new Set(sizes.map(imageRatio).filter((value) => !imageRatios.includes(value)))];
	const available = sizes.filter((value) => imageResolution(value) === resolution);
	useEffect(() => {
		if (!open) return;
		(menu.current?.querySelector<HTMLElement>('[aria-pressed="true"]') ?? menu.current?.querySelector<HTMLElement>("button"))?.focus();
	}, [open]);
	return <>
		<button type="button" ref={trigger} className="generation-picker-trigger generation-size-trigger" disabled={!configured} aria-haspopup="dialog" aria-expanded={open} aria-label={configured ? t("workspace.parameterSummary", { ratio, resolution, quality: qualityLabel ? t("workspace.qualitySuffix", { quality: qualityLabel }) : "" }) : t("workspace.parameters")} title={size ? `${ratio} · ${size.replace("x", " × ")}` : undefined} onClick={(event) => { setPointer(event.detail > 0); setOpen((value) => !value); }}>
			{configured && size ? <RatioBox size={size} /> : <Icon name="image" size={13} />}
			<span className="generation-picker-value">{configured ? `${ratio} · ${resolution}${qualityLabel ? ` · ${qualityLabel}` : ""}` : t("workspace.selectSize")}</span>
			<span className="chev-caret" aria-hidden="true"><Icon name="chevron" size={11} /></span>
		</button>
		{open && createPortal(<Popover anchor={trigger} className="generation-size-menu" aria-label={t("workspace.sizeMenu")} onClose={() => setOpen(false)}>
			<div ref={menu} data-pointer={pointer || undefined} onKeyDown={() => setPointer(false)}>
				<p className="generation-picker-title">{t("workspace.ratio")}</p>
				<div className="generation-size-ratios" role="group" aria-label={t("workspace.ratio")}>{ratios.map((option) => {
					const match = available.find((value) => imageRatio(value) === option);
					return <Button key={option} size="compact" variant="ghost" className="generation-size-option" aria-pressed={!!match && ratio === option} disabled={!match} title={match ? `${option} · ${match.replace("x", " × ")}` : t("workspace.ratioUnavailable", { resolution })} onClick={() => { if (match) onChange(match); }}><RatioBox size={option} /><span>{option}</span></Button>;
				})}</div>
				<p className="generation-picker-title">{t("workspace.resolution")}</p>
				<div className="generation-size-resolutions" role="group" aria-label={t("workspace.resolution")}>{imageResolutions.map((option) => {
					const matches = sizes.filter((value) => imageResolution(value) === option);
					return <Button key={option} size="compact" variant="ghost" className="generation-size-option" aria-label={matches.length ? option : t("workspace.configureResolution", { resolution: option })} aria-pressed={resolution === option && sizes.length > 0} title={matches.length ? matches.map((value) => value.replace("x", " × ")).join(i18n.resolvedLanguage === "en" ? ", " : "、") : t("workspace.resolutionHint", { resolution: option })} onClick={() => { if (matches.length) onChange(matches.find((value) => imageRatio(value) === ratio) ?? matches[0]); else { setOpen(false); onConfigure(); } }}>{option}{!matches.length && <small>{t("workspace.unconfigured")}</small>}</Button>;
				})}</div>
				{quality !== undefined && <><p className="generation-picker-title">{t("workspace.quality")}</p>
				<div className="generation-size-resolutions" role="group" aria-label={t("workspace.quality")}>{qualityOptions.map((option) => <Button key={option.value} size="compact" variant="ghost" className="generation-size-option" aria-pressed={quality === option.value} onClick={() => onQuality(option.value)}>{option.label}</Button>)}</div></>}
				<p className="generation-size-output">{size ? t("workspace.outputSize", { size: size.replace("x", " × ") }) : t("workspace.sizeHint")}</p>
			</div>
		</Popover>, trigger.current?.closest("dialog") ?? document.body)}
	</>;
}

export function artworkTitle(asset: GenerationAsset, t: TFunction<"media">, importedIndex = 1) {
	const prompt = asset.prompt?.trim().replace(/\s+/g, " ");
	if (!prompt) {
		if (asset.job || asset.videoJob) return t("workspace.inspiration");
		const name = asset.name.split(/[\\/]/).pop()?.trim() ?? "";
		const stem = name.replace(/\.[^.]+$/, "").replace(/ \(\d+\)$/, "");
		const opaque = /^(?:\{?[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\}?|[\da-f]{16,})$/i.test(stem);
		return !name || opaque ? t("workspace.importedTitle", { index: String(importedIndex).padStart(2, "0") }) : name;
	}
	const letters = Array.from(prompt);
	return letters.length > 20 ? `${letters.slice(0, 20).join("")}…` : prompt;
}

export function MediaView({ asset, playing = false }: { asset: Pick<GenerationAsset, "kind" | "url" | "name">; playing?: boolean }) {
	const { t } = useTranslation("media");
	const [failed, setFailed] = useState(false);
	const videoRef = useRef<HTMLVideoElement>(null);
	useEffect(() => {
		if (playing && videoRef.current) {
			videoRef.current.play().catch(() => {});
		}
	}, [playing, asset.url]);
	if (failed) return <div className="generation-media-failed" role="status"><Icon name={asset.kind === "image" ? "image" : "video"} size={24} /><span>{t("workspace.previewFailed")}</span></div>;
	return asset.kind === "image" ? <img src={asset.url} alt={asset.name} loading={playing ? "eager" : "lazy"} decoding="async" onError={() => setFailed(true)} /> : <video ref={videoRef} src={asset.url} aria-label={asset.name} controls={playing} autoPlay={playing} muted loop playsInline preload="metadata" onError={() => setFailed(true)} />;
}

export interface ComposerProps {
	studio: GenerationStudio;
	onConfigure: () => void;
	/** Fired after a valid submit, so the home can hand the new work over to the
	 *  canvas that the draft targets. */
	onSubmitted?: () => void;
	/** hero: the always-open launcher card. panel: the canvas composer the user
	 *  expands on demand. */
	variant?: "hero" | "panel";
	/** Image/video switch, rendered as the first chip of the launcher toolbar. */
	modeSwitch?: ReactNode;
	/** Opens the history drawer so a past work can fill the reference slot. */
	onOpenHistory?: () => void;
}
export function GenerationControls({ kind, ...props }: ComposerProps & { kind: GenerationKind }) {
	return kind === "video" ? <VideoControls {...props} /> : <ImageGenerationControls {...props} />;
}
function ImageGenerationControls({ studio, onConfigure, onSubmitted, variant, onOpenHistory }: ComposerProps) {
	const { t, i18n } = useTranslation("media");
	const id = useId();
	const promptInput = useRef<HTMLTextAreaElement>(null);
	const referenceInput = useRef<HTMLInputElement>(null);
	const drop = useReferenceDrop(studio.uploadImageReference);
	const draft = studio.drafts.image;
	const update = (patch: Partial<typeof draft>) => studio.updateDraft("image", patch);
	const { images } = studio;
	const services = images.config?.services ?? [];
	const service = services.find((item) => item.id === draft.serviceId);
	const model = service?.models.find((item) => item.id === draft.modelId);
	const configured = !!service?.configured && !!model;
	const canGenerate = configured && !studio.canvasLimitReached && !images.loading && !images.atCapacity && !images.submitting && !!draft.prompt.trim() && !!model?.sizes.includes(draft.size);
	// The model chip already names the service, so the footer only speaks up when
	// it has something to say: loading, queueing or a missing configuration.
	const status = images.loading ? t("workspace.imageLoading") : images.running ? t("workspace.imageCapacity", { running: images.runningCount, limit: images.concurrencyLimit || t("workspace.unlimited"), hint: t(images.atCapacity ? "workspace.atCapacity" : "workspace.canContinue") }) : configured ? "" : service?.connectionError ?? t("workspace.imageUnconfigured");
	// The expanded canvas panel starts at three lines and grows with the text,
	// then scrolls inside the same box instead of pushing the works away.
	useEffect(() => {
		const input = promptInput.current;
		if (!input) return;
		input.style.height = "auto";
		input.style.height = `${Math.min(variant === "hero" ? 168 : 200, input.scrollHeight)}px`;
	}, [draft.prompt, variant, i18n.resolvedLanguage]);
	return <aside className="generation-controls" data-kind="image" data-variant={variant} aria-label={t("workspace.imageParameters")}>
		<header className="generation-controls-header"><span className="generation-mode-icon"><Icon name="imageSpark" size={20} /></span><div><h1>{t("workspace.imageHeading")}</h1><p>{t("workspace.imageTagline")}</p></div></header>
		<form className="generation-form" onSubmit={(event) => {
			event.preventDefault();
			if (!canGenerate) return;
			const canvasId = studio.prepareSubmitCanvas(draft.prompt);
			if (canvasId === undefined) return;
			void images.generate({ serviceId: draft.serviceId, modelId: draft.modelId, prompt: draft.prompt, size: draft.size, quality: draft.quality, projectRoot: studio.project?.path, canvasId: canvasId || undefined }, studio.imageReference);
			update({ prompt: "" }); onSubmitted?.();
		}} {...drop.handlers}>
			<div className="generation-fields">
				<div className="generation-field generation-field-prompt">
					<div className="generation-field-heading"><label htmlFor={`${id}-prompt`}>{t("workspace.prompt")}{i18n.resolvedLanguage !== "en" && <> <span>{uiI18n.t("workspaceContent:prompt")}</span></>}</label>{draft.prompt && <Tooltip text={t("workspace.clearPrompt")}><IconButton size="compact" variant="ghost" aria-label={t("workspace.clearPrompt")} onClick={() => { update({ prompt: "" }); promptInput.current?.focus(); }}><Icon name="close" size={14} /></IconButton></Tooltip>}</div>
					<TextArea ref={promptInput} id={`${id}-prompt`} rows={variant === "panel" ? 2 : 1} maxLength={32000} value={draft.prompt} aria-keyshortcuts="Control+Enter Meta+Enter" placeholder={hasCanvasTarget(studio) ? t("workspace.imageFollowup") : t("workspace.imagePlaceholder")} onChange={(event) => update({ prompt: event.target.value })} onPaste={(event) => { const file = Array.from(event.clipboardData.files).find((item) => item.type.startsWith("image/")); if (!file) return; event.preventDefault(); studio.uploadImageReference(file); }} onKeyDown={(event) => {
						if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
							event.preventDefault(); event.stopPropagation();
							if (canGenerate && !event.repeat) event.currentTarget.form?.requestSubmit();
						}
					}} />
					<p className="generation-field-hint">{t("workspace.imagePromptHint")}</p>
				</div>
				<div className="generation-field generation-field-reference" data-filled={!!studio.imageReference}>
					<span className="generation-field-label">{t("workspace.reference")} <small>{studio.imageReference ? t("workspace.imageToImage") : t("workspace.optionalImage")}</small></span>
					<Input ref={referenceInput} className="generation-file-input" type="file" accept={imageAccept} aria-label={t("workspace.uploadImageReference")} onChange={(event) => { const file = event.target.files?.[0]; if (file) studio.uploadImageReference(file); event.target.value = ""; }} />
					<div className={`generation-reference ${studio.imageReference ? "has-image" : "is-empty"} ${drop.dragging ? "is-dragging" : ""}`}>
						{studio.imageReference ? <>
							<button type="button" className="generation-reference-image" aria-label={t("workspace.replaceReferenceName", { name: studio.imageReference.name })} onClick={() => referenceInput.current?.click()}><MediaView key={studio.imageReference.url} asset={{ ...studio.imageReference, kind: "image" }} /></button>
							<div className="generation-reference-caption"><span title={studio.imageReference.name}>{studio.imageReference.name}</span><IconButton size="compact" variant="ghost" aria-label={t("workspace.removeImageReference")} onClick={studio.removeImageReference}><Icon name="close" size={13} /></IconButton></div>
						</> : <button type="button" className="generation-reference-upload" aria-label={t("workspace.addReference")} onClick={() => referenceInput.current?.click()}><Icon name="image" size={15} /><strong>{t("workspace.addReference")}</strong><span>{t("workspace.imageUploadHint")}</span></button>}
					</div>
					<p className="generation-field-hint">{studio.imageReference ? t("workspace.imageReferenceHint") : t("workspace.imageNoReferenceHint")}</p>
					{studio.imageReferenceError && <div className="generation-error" role="alert"><span>{renderMessage(studio.imageReferenceError)}</span><IconButton size="compact" variant="ghost" aria-label={t("workspace.closeReferenceError")} onClick={studio.clearImageReferenceError}><Icon name="close" /></IconButton></div>}
				</div>
				<div className="generation-settings">
					<ReferenceAddMenu label={studio.imageReference ? t("workspace.replaceReference") : t("workspace.addReference")} onUpload={() => referenceInput.current?.click()} onHistory={onOpenHistory} />
					{services.length ? <div className="generation-field generation-field-model"><label htmlFor={`${id}-model`}>{t("workspace.model")}</label><GenerationPicker id={`${id}-model`} label={t("workspace.model")} icon="spark" value={service && model ? modelKey(service.id, model.id) : ""} placeholder={t("workspace.selectModel")} options={modelOptions(services, t("picker.missingKey"))} onChange={(value) => { const [serviceId, modelId] = splitModelKey(value); const next = services.find((item) => item.id === serviceId)?.models.find((item) => item.id === modelId); update({ serviceId, modelId, size: next?.sizes.includes(draft.size) ? draft.size : next?.sizes[0] ?? "" }); }} />{!configured && <Button size="compact" variant="ghost" className="generation-configure-link" onClick={onConfigure}>{t("workspace.configure")}</Button>}</div>
						: <div className="generation-field generation-field-model"><Button size="compact" variant="ghost" className="generation-configure-link" onClick={onConfigure}><Icon name="plus" size={13} />{t("workspace.configureImage")}</Button></div>}
					<ImageSizeMenu size={draft.size} sizes={model?.sizes ?? []} quality={configured ? draft.quality : undefined} onQuality={(quality) => update({ quality: quality as typeof draft.quality })} onChange={(size) => update({ size })} onConfigure={onConfigure} />
				</div>
			</div>
			{variant !== "hero" && status && <p className="generation-service-status" id={`${id}-service`} role="status">{status}</p>}
			<footer className="generation-submit"><Button type="submit" variant="primary" size="primary" title={variant === "hero" ? t("workspace.generateImageShortcut") : undefined} aria-label={t("workspace.generateImage")} disabled={!canGenerate} aria-describedby={variant !== "hero" && status ? `${id}-service` : undefined} loading={images.submitting}><Icon name={variant === "hero" ? "arrow" : "spark"} /><span className="generation-submit-label">{t("workspace.generateImage")}</span></Button></footer>
		</form>
		{drop.dragging && <div className="generation-dropzone" aria-hidden="true"><span className="generation-dropzone-icon"><Icon name="image" size={20} /></span><strong>{t("workspace.dropImage")}</strong><small>{t("workspace.formats")}</small></div>}
	</aside>;
}

function reuseJob(studio: GenerationStudio, job: ImageJob) {
	const service = studio.images.config?.services.find((item) => item.id === job.serviceId);
	const model = service?.models.find((item) => item.id === job.modelId);
	studio.updateDraft("image", { prompt: job.prompt, ...(model ? { serviceId: service!.id, modelId: model.id, size: model.sizes.includes(job.size) ? job.size : model.sizes[0], quality: job.quality } : {}) });
}

/** Both mouse and touch entry points share one menu and the same asset. */
function ImageResultCard({ asset, studio, active, onPreview, onUseReference }: { asset: GenerationAsset; studio: GenerationStudio; active: boolean; onPreview: () => void; onUseReference: () => void }) {
	const { t } = useTranslation("media");
	const trigger = useRef<HTMLButtonElement>(null);
	const id = useId();
	const [menu, setMenu] = useState<{ point?: { x: number; y: number }; last?: boolean }>();
	const [feedback, setFeedback] = useState<"copied" | "failed" | "favorited" | "unfavorited">();
	const lock = useRef(false);
	useEffect(() => { if (!active) setMenu(undefined); }, [active]);
	useEffect(() => {
		if (!menu) return;
		const items = document.getElementById(id)?.querySelectorAll<HTMLButtonElement>("[role^=menuitem]:not(:disabled)");
		if (items?.length) items[menu.last ? items.length - 1 : 0].focus();
	}, [menu, id]);
	const close = () => { setMenu(undefined); trigger.current?.focus(); };
	const open = (next: NonNullable<typeof menu>) => { setFeedback(undefined); setMenu(next); };
	const run = async (action: () => void | Promise<unknown>, success?: "copied" | "favorited" | "unfavorited") => {
		if (lock.current) return;
		lock.current = true; setFeedback(undefined);
		try { await action(); if (success) setFeedback(success); else close(); }
		catch { setFeedback("failed"); }
		finally { lock.current = false; }
	};
	const copy = async () => {
		const image = new Image(); image.crossOrigin = "anonymous"; image.src = asset.url;
		await image.decode();
		const canvas = document.createElement("canvas");
		canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
		const context = canvas.getContext("2d");
		if (!context) throw new Error("IMAGE_CANVAS_UNAVAILABLE");
		context.drawImage(image, 0, 0);
		const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error("IMAGE_CLIPBOARD_ENCODING_FAILED")), "image/png"));
		await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
	};
	return <article className="generation-card design-result-card" data-kind="image" onContextMenu={(event) => {
		event.preventDefault(); event.stopPropagation();
		open(event.clientX || event.clientY ? { point: { x: event.clientX, y: event.clientY } } : {});
	}}>
		<div className="generation-card-media">
			<button type="button" className="generation-card-preview" aria-label={t("workspace.previewImageName", { name: asset.name })} onClick={onPreview}><MediaView asset={asset} /></button>
			<IconButton ref={trigger} size="compact" variant="ghost" className="generation-image-menu-trigger" aria-label={t("workspace.imageActionsName", { name: artworkTitle(asset, t) })} aria-haspopup="menu" aria-expanded={!!menu} aria-controls={menu ? id : undefined} onClick={() => menu ? close() : open({})} onKeyDown={(event) => {
				if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); open({ last: event.key === "ArrowUp" }); }
			}}><Icon name="more" size={16} /></IconButton>
		</div>
		{menu && createPortal(<Popover anchor={trigger} point={menu.point} gap={menu.point ? 0 : 6} id={id} role="menu" aria-label={t("workspace.imageActions")} className="generation-actions-menu" onClose={() => setMenu(undefined)} onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); }} onKeyDown={(event) => {
			if (event.key === "Tab") { close(); return; }
			if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
			event.preventDefault();
			const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("[role^=menuitem]:not(:disabled)"));
			const index = items.indexOf(document.activeElement as HTMLButtonElement);
			const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
			items[next]?.focus();
		}}>
			<Button role="menuitem" tabIndex={-1} variant="ghost" onClick={() => { close(); onUseReference(); }}><Icon name="imageSpark" size={16} />{t("workspace.useReference")}</Button>
			<div className="generation-menu-divider" role="separator" />
			<Button role="menuitem" tabIndex={-1} variant="ghost" onClick={() => void run(copy, "copied")}><Icon name="copy" size={16} />{t("workspace.copy")}</Button>
			<Button role="menuitem" tabIndex={-1} variant="ghost" onClick={() => void run(() => {
				if (asset.job) return studio.images.assetAction("export", asset.id);
				const link = document.createElement("a"); link.href = asset.url; link.download = asset.name; link.click();
			})}><Icon name="down" size={16} />{t("workspace.download")}</Button>
			<div className="generation-menu-divider" role="separator" />
			<Button role="menuitemcheckbox" aria-checked={!!asset.favorite} tabIndex={-1} variant="ghost" onClick={() => void run(() => studio.setAssetFavorite(asset, !asset.favorite), asset.favorite ? "unfavorited" : "favorited")}><Icon name={asset.favorite ? "check" : "star"} size={16} />{asset.favorite ? t("workspace.unfavorite") : t("workspace.favorite")}</Button>
			<div className="generation-menu-divider" role="separator" />
			<Button role="menuitem" tabIndex={-1} variant="ghost" className="generation-menu-remove" disabled={!!studio.images.mutatingId} onClick={() => void run(async () => { if (!await studio.setAssetRemoved(asset, true)) throw new Error("ASSET_REMOVE_FAILED"); })}><Icon name="archive" size={16} />{t("workspace.delete")}</Button>
			{/* The status slot keeps its height even when idle so showing feedback
			    never resizes the popover and makes it jump. */}
			<span className="generation-copy-status" role="status" data-idle={feedback ? undefined : true}>{feedback ? t(`feedback.${feedback}`) : "\u00A0"}</span>
		</Popover>, document.body)}
	</article>;
}

/** Settled video jobs report the real file specs instead of the request. */
function videoSpecs(job: VideoJob, t: TFunction<"media">) {
	return [job.actualWidth && job.actualHeight ? `${job.actualWidth} × ${job.actualHeight}` : t("workspace.unknownSize"), job.actualDuration ? t("workspace.seconds", { count: job.actualDuration, seconds: job.actualDuration.toFixed(2) }) : t("workspace.unknownDuration"), job.actualFps ? `${Number(job.actualFps.toFixed(2))} fps` : t("workspace.unknownFps")].join(" · ");
}

function videoUsage(usage: Record<string, unknown>, t: TFunction<"media">) {
	const parts = [];
	if (typeof usage.billing_seconds === "number") parts.push(t("workspace.billedSeconds", { count: usage.billing_seconds, seconds: usage.billing_seconds }));
	if (typeof usage.videos === "number") parts.push(t("workspace.videoCount", { count: usage.videos }));
	if (typeof usage.cost === "number") parts.push(t("workspace.cost", { amount: usage.cost, currency: typeof usage.currency === "string" ? ` ${usage.currency}` : t("workspace.unknownCurrency") }));
	return parts.join(" · ") || t("workspace.usageRecorded");
}

/** The breathing placeholder a running generation shows in the answer slot. */
function PendingImageCard({ job, studio, readOnly }: { job?: ImageJob; studio: GenerationStudio; readOnly: boolean }) {
	const { t } = useTranslation("media");
	const label = !job ? t("workspace.submittingImage") : job.status === "saving" ? t("workspace.savingImage") : t("workspace.generatingImage");
	// The placeholder takes the requested ratio, so the finished image replaces it in place without a jump.
	const [width, height] = (job?.size ?? studio.drafts.image.size).split(/[x:]/).map(Number);
	const ratio = width > 0 && height > 0 ? width / height : 1;
	return <article className="generation-card generation-pending-card" data-status={job?.status ?? "submitting"} aria-busy="true" aria-label={t("workspace.imageBusy")}>
		<div className="generation-pending-preview" aria-hidden="true" style={{ "--pending-ratio": ratio } as CSSProperties}><span className="generation-pending-glow" /><span className="generation-pending-icon"><Icon name="imageSpark" size={28} /></span><span className="generation-pending-caption">{t("workspace.imageTagline")}</span></div>
		<div className="design-result-meta"><strong role="status">{label}</strong>{job && !readOnly && <Button size="compact" variant="ghost" onClick={() => void studio.images.cancel(job.id)}><Icon name="stop" size={12} />{t("workspace.stopWaiting")}</Button>}</div>
	</article>;
}

function PendingVideoCard({ job, studio, onAbandon }: { job?: VideoJob; studio: GenerationStudio; onAbandon?: (job: VideoJob) => void }) {
	const { t } = useTranslation("media");
	const label = job ? t(`videoStatus.${job.status}`) : t("workspace.preparingVideo");
	const progress = job && job.progress != null && videoJobActive(job) && job.status !== "downloading" ? ` ${job.progress}%` : "";
	return <article className="generation-card generation-pending-card" data-status={job?.status ?? "submitting"} aria-busy="true" aria-label={t("workspace.videoBusy")}>
		<div className="generation-pending-preview" aria-hidden="true"><span className="generation-pending-glow" /><span className="generation-pending-icon"><Icon name="video" size={26} /></span><span className="generation-pending-caption">{t("workspace.videoTagline")}</span></div>
		<div className="design-result-meta">
			<strong role="status">{label}{progress}</strong>
			{onAbandon && job && <>
				{videoJobActive(job) && job.status !== "submitting" && <Button size="compact" variant="ghost" disabled={studio.videos.controlling} onClick={() => void studio.videos.control(job.id, "pause")}>{job.status === "downloading" ? t("workspace.pauseDownload") : t("workspace.pauseQuery")}</Button>}
				{(job.status === "paused" || job.status === "download_failed") && job.remoteId && <Button size="compact" disabled={studio.videos.controlling} onClick={() => void studio.videos.control(job.id, "resume")}>{job.remoteStatus === "completed" ? t("workspace.retryDownload") : t("workspace.resumeQuery")}</Button>}
				{(job.status === "paused" || job.status === "submission_unknown") && <Button size="compact" variant="ghost" disabled={studio.videos.controlling} onClick={() => onAbandon(job)}>{t("workspace.endTracking")}</Button>}
			</>}
		</div>
	</article>;
}

/** A settled job that produced nothing still belongs to the conversation. Real
 *  errors become a gentle draft card that leads the user straight back into
 *  editing; their technical reason stays one click away for debugging. */
function FailedTurn({ label, message, actionLabel, prominent, onAction }: { label: string; message?: string; actionLabel: string; prominent: boolean; onAction?: () => void }) {
	const { t } = useTranslation("media");
	const [expanded, setExpanded] = useState(false);
	const collapsible = prominent && !!message;
	return <article className="design-failure" data-prominent={prominent || undefined} role="status">
		<Icon name={prominent ? "alert" : "info"} size={16} />
		<div>
			<strong>{label}</strong>
			{!prominent && message && <p>{renderMessage(message)}</p>}
			{collapsible && <button type="button" className="design-failure-toggle" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>{expanded ? t("workspace.hideReason") : t("workspace.showReason")}<span className="chev-caret" aria-hidden="true"><Icon name="chevron" size={11} /></span></button>}
			{collapsible && expanded && <p className="design-failure-reason">{renderMessage(message)}</p>}
		</div>
		{onAction && <Button size="compact" variant={prominent ? "primary" : "ghost"} onClick={onAction}><Icon name="edit" size={14} />{actionLabel}</Button>}
	</article>;
}

type ThreadStatus = "done" | "pending" | "submitting" | "failed";
interface ThreadTurn {
	key: string;
	kind: GenerationKind;
	status: ThreadStatus;
	prompt: string;
	createdAt: number;
	asset?: GenerationAsset;
	imageJob?: ImageJob;
	videoJob?: VideoJob;
	/** Failure, cancellation or interruption copy for a settled job. */
	label?: string;
	message?: string;
}

interface GenerationThreadProps {
	studio: GenerationStudio;
	kind: GenerationKind;
	canvasId: string;
	active: boolean;
	actions?: {
		onImageToVideo: (asset: GenerationAsset) => void;
		onImageToImage: (asset: GenerationAsset) => void;
		onSaveToProject: (asset: GenerationAsset) => void;
		saving: boolean;
	};
}

/** One prompt bubble on the right, its work on the left, newest at the bottom.
 *  Canvases scope the flow and in-flight jobs join the timeline in place, so the
 *  studio reads as a conversation instead of a management dashboard. */
/** Long prompts fold to four lines so every turn keeps a similar footprint in the flow. */
function BubblePrompt({ text }: { text: string }) {
	const ref = useRef<HTMLParagraphElement>(null);
	const { t } = useTranslation("media");
	const [expanded, setExpanded] = useState(false);
	const [overflowing, setOverflowing] = useState(false);
	useEffect(() => {
		const node = ref.current;
		if (!node || expanded) return;
		const check = () => setOverflowing(node.scrollHeight - node.clientHeight > 2);
		check();
		const observer = new ResizeObserver(check);
		observer.observe(node);
		return () => observer.disconnect();
	}, [text, expanded]);
	return <>
		<p ref={ref} className="design-bubble-prompt" data-collapsed={!expanded || undefined}>{text}</p>
		{(overflowing || expanded) && <button type="button" className="design-bubble-toggle" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>{expanded ? t("workspace.collapse") : t("workspace.expand")}</button>}
	</>;
}

export function GenerationThread({ studio, kind, canvasId, active, actions }: GenerationThreadProps) {
	const { t, i18n } = useTranslation("media");
	const locale = formatLocale(i18n.resolvedLanguage === "en" ? "en" : "zh-CN");
	const feed = useRef<HTMLDivElement>(null);
	// Shown only after the reader scrolls up: the flow otherwise stays pinned to the newest turn.
	const [away, setAway] = useState(false);
	// Edges fade only where works actually continue past them, so nothing is ever hard-cut by the composer.
	const [edges, setEdges] = useState({ top: false, bottom: false });
	const trackScroll = () => {
		const node = feed.current;
		if (!node) return;
		const below = node.scrollHeight - node.scrollTop - node.clientHeight;
		setAway(below > 240);
		const next = { top: node.scrollTop > 2, bottom: below > 2 };
		setEdges((current) => current.top === next.top && current.bottom === next.bottom ? current : next);
	};
	const toLatest = () => feed.current?.scrollTo({ top: feed.current.scrollHeight, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
	const [selected, setSelected] = useState<GenerationAsset>();
	const [abandoning, setAbandoning] = useState<VideoJob>();
	const inScope = (item: { canvasId?: string }) => assetCanvasId(item, studio.canvases) === canvasId;
	const isRemoved = (asset: GenerationAsset) => !!(asset.job?.removed ?? asset.removed);
	const scoped = studio.assets.filter(inScope);
	const importedIndices = new Map(scoped.filter((asset) => asset.kind === kind && !asset.job && !asset.videoJob).map((asset, index) => [asset.id, index + 1]));
	const titleOf = (asset: GenerationAsset) => artworkTitle(asset, t, importedIndices.get(asset.id));
	const turns: ThreadTurn[] = [];
	for (const asset of scoped) {
		// Keep images available in video mode so its reference action can select a first frame.
		if (isRemoved(asset)) continue;
		turns.push({
			key: asset.id, kind: asset.kind, status: "done", asset, createdAt: asset.createdAt,
			prompt: asset.prompt ?? "",
		});
	}
	// One conversation holds both kinds: image and video turns share a single timeline.
	{
		const jobs = studio.images.jobs.filter(inScope);
		const pending = jobs.filter(imageJobPending);
		for (const job of pending) turns.push({ key: job.id, kind: "image", status: "pending", imageJob: job, prompt: job.prompt, createdAt: job.createdAt });
		const submission = studio.images.submission;
		if (actions && submission && inScope(submission) && !pending.length) {
			turns.push({ key: "image-submitting", kind: "image", status: "submitting", prompt: submission.prompt, createdAt: Date.now() });
		}
		for (const job of jobs.filter((item) => !imageJobPending(item) && item.status !== "completed" && !item.removed).sort((before, after) => after.createdAt - before.createdAt).slice(0, actions ? 6 : undefined)) {
			turns.push({ key: job.id, kind: "image", status: "failed", imageJob: job, prompt: job.prompt, createdAt: job.createdAt, label: job.status === "cancelled" ? t("workspace.waitingStopped") : job.status === "interrupted" ? t("workspace.interrupted") : t("workspace.failed"), message: job.message });
		}
	}
	{
		const jobs = studio.videos.jobs.filter(inScope);
		const live = jobs.filter(videoJobUnsettled);
		for (const job of live) turns.push({ key: job.id, kind: "video", status: "pending", videoJob: job, prompt: job.prompt, createdAt: job.createdAt });
		const submission = studio.videos.submission;
		if (actions && submission && inScope(submission) && !live.length) {
			turns.push({ key: "video-submitting", kind: "video", status: "submitting", prompt: submission.prompt, createdAt: Date.now() });
		}
		for (const job of jobs.filter((item) => item.status === "failed" || item.status === "abandoned").sort((before, after) => after.createdAt - before.createdAt).slice(0, actions ? 6 : undefined)) {
			turns.push({ key: job.id, kind: "video", status: "failed", videoJob: job, prompt: job.prompt, createdAt: job.createdAt, label: t(`videoStatus.${job.status}`), message: job.message });
		}
	}
	turns.sort((before, after) => before.createdAt - after.createdAt);
	// Only a new turn or a new in-flight task moves the viewport: polling an
	// existing job must never yank a reader away from older prompts.
	const signature = `${turns.length}:${turns.filter((turn) => turn.status !== "done").length}:${turns[turns.length - 1]?.key ?? ""}`;
	useEffect(() => {
		const node = feed.current;
		if (!node) return;
		const frame = requestAnimationFrame(() => { node.scrollTop = node.scrollHeight; setAway(false); trackScroll(); });
		return () => cancelAnimationFrame(frame);
	}, [signature, kind, canvasId]);
	useEffect(() => { if (!active) { setSelected(undefined); setAbandoning(undefined); } }, [active]);
	const reuse = (turn: ThreadTurn) => {
		const imageJob = turn.imageJob ?? turn.asset?.job;
		const videoJob = turn.videoJob ?? turn.asset?.videoJob;
		if (imageJob) reuseJob(studio, imageJob);
		else if (videoJob) reuseVideo(studio, videoJob);
		else studio.updateDraft(turn.kind, { prompt: turn.prompt });
		requestAnimationFrame(() => {
			const input = document.querySelector<HTMLTextAreaElement>(".design-dock textarea");
			input?.focus();
			if (input) input.setSelectionRange(input.value.length, input.value.length);
		});
	};
	// A freshly settled error drops its prompt back into the composer so the user
	// lands in an edit state instead of staring at a red log. Historical failures
	// loaded on mount never steal focus.
	const errorKeys = turns.filter((turn) => turn.status === "failed" && (turn.imageJob?.status === "failed" || turn.videoJob?.status === "failed")).map((turn) => turn.key).sort().join(",");
	const seenErrors = useRef(new Set<string>());
	const hydratedErrors = useRef(false);
	useEffect(() => {
		if (!actions || !active || !errorKeys) return;
		if (!hydratedErrors.current) { for (const key of errorKeys.split(",")) seenErrors.current.add(key); hydratedErrors.current = true; return; }
		for (const key of errorKeys.split(",")) {
			if (seenErrors.current.has(key)) continue;
			seenErrors.current.add(key);
			const turn = turns.find((item) => item.key === key);
			if (turn) reuse(turn);
			break;
		}
	}, [active, errorKeys]);
	// A dead service or an exhausted concurrency cap has no turn of its own, so
	// the flow keeps the one banner that explains why nothing is moving.
	const failure = actions && (kind === "image" ? studio.images.error : studio.videos.error);
	return <section className="design-thread" aria-label={t("workspace.history")}>
		{failure && <p className="design-thread-error" role="alert"><Icon name="alert" size={14} /><span>{renderMessage(failure)}</span><Button size="compact" variant="ghost" onClick={() => void (kind === "image" ? studio.images.refresh() : studio.videos.refresh())}>{t("workspace.reloadStatus")}</Button></p>}
		<div ref={feed} className="design-thread-feed" onScroll={trackScroll} data-fade-top={edges.top || undefined} data-fade-bottom={edges.bottom || undefined}>
			{turns.length ? <ol className="design-thread-list">{turns.map((turn) => <li className="design-turn" key={turn.key} data-status={turn.status}>
				<div className="design-user-message">
					<div className="design-bubble"><BubblePrompt text={turn.prompt || (turn.asset ? t("workspace.importedPrompt", { name: turn.asset.name }) : t("workspace.emptyPrompt"))} /></div>
					<div className="design-prompt-actions">
						{actions && turn.prompt && <Tooltip text={t("workspace.usePrompt")}><IconButton size="compact" variant="ghost" aria-label={t("workspace.usePrompt")} onClick={() => reuse(turn)}><Icon name="edit" size={14} /></IconButton></Tooltip>}
						{turn.prompt && <CopyButton text={turn.prompt} label={t("workspace.copyPrompt")} iconOnly />}
						<time dateTime={new Date(turn.createdAt).toISOString()} title={new Date(turn.createdAt).toLocaleString(locale)}>{new Date(turn.createdAt).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })}</time>
					</div>
				</div>
				<div className="design-result">
					{turn.status === "failed" ? <FailedTurn
						label={actions && (turn.imageJob?.status === "failed" || turn.videoJob?.status === "failed") ? t("workspace.failedEdit") : turn.label ?? t("workspace.failed")}
						message={turn.message}
						actionLabel={turn.imageJob?.status === "failed" || turn.videoJob?.status === "failed" ? t("workspace.editRetry") : t("workspace.usePrompt")}
						prominent={turn.imageJob?.status === "failed" || turn.videoJob?.status === "failed"}
						onAction={actions ? () => reuse(turn) : undefined}
					/>
						: !turn.asset ? (turn.kind === "image" ? <PendingImageCard job={turn.imageJob} studio={studio} readOnly={!actions} /> : <PendingVideoCard job={turn.videoJob} studio={studio} onAbandon={actions ? setAbandoning : undefined} />)
							: turn.asset.kind === "image" && actions ? <ImageResultCard asset={turn.asset} studio={studio} active={active} onPreview={() => setSelected(turn.asset)} onUseReference={() => kind === "video" ? actions.onImageToVideo(turn.asset!) : actions.onImageToImage(turn.asset!)} />
							: <article className="generation-card design-result-card" data-kind={turn.asset.kind}>
								<div className="generation-card-media">
									<button type="button" className="generation-card-preview" aria-label={t(turn.asset.kind === "image" ? "workspace.previewImageName" : "workspace.previewVideoName", { name: turn.asset.name })} onClick={() => setSelected(turn.asset)}><MediaView asset={turn.asset} />{turn.asset.kind === "video" && <span className="generation-card-play"><Icon name="video" size={24} /></span>}</button>
								</div>
							</article>}
				</div>
			</li>)}</ol> : <div className="design-thread-empty">
				<span className="design-thread-empty-icon"><Icon name={kind === "image" ? "imageSpark" : "video"} size={20} /></span>
				<p>{actions ? t("workspace.emptyWorks") : t("workspace.emptyHistory")}</p>
			</div>}
		</div>
		{selected?.kind === "image" && <ImageLightbox key={selected.id} asset={selected} onClose={() => setSelected(undefined)} />}
		{selected?.kind === "video" && <Dialog className="generation-preview-dialog" aria-label={t("workspace.videoPreview")} returnFocusSelector=".design-result-card .generation-card-preview" onClose={() => setSelected(undefined)}>
			<header><div><strong>{titleOf(selected)}</strong><small>{selected.name}</small></div><IconButton size="compact" variant="ghost" aria-label={t("workspace.closePreview")} onClick={() => setSelected(undefined)}><Icon name="close" /></IconButton></header>
			<div className="generation-preview-media"><MediaView key={selected.id} asset={selected} playing /></div>
			<div className="generation-preview-info">
				{selected.prompt && <p>{selected.prompt}</p>}
				{selected.job && <small>{t("workspace.imageReferenceInfo", { reference: selected.job.reference?.name ?? t("workspace.none"), service: selected.job.serviceName, model: selected.job.modelId, size: (selected.job.actualSize ?? selected.job.size).replace("x", " × "), time: new Date(selected.createdAt).toLocaleString(locale) })}</small>}
				{selected.videoJob && <small>{t("workspace.videoInfo", { service: selected.videoJob.serviceName, model: selected.videoJob.modelId, seconds: selected.videoJob.duration, ratio: selected.videoJob.ratio, time: new Date(selected.createdAt).toLocaleString(locale) })}</small>}
				{selected.videoJob && <small>{t("workspace.actualVideo", { specs: videoSpecs(selected.videoJob, t) })}</small>}
				{selected.videoJob?.usage && <small>{t("workspace.serviceUsage", { usage: videoUsage(selected.videoJob.usage, t) })}</small>}
				{typeof selected.job?.usage?.total_tokens === "number" && <small>{t("workspace.usageTokens", { tokens: selected.job.usage.total_tokens })}</small>}
				{actions && selected.videoJob && <div className="generation-saved-actions"><Button size="compact" variant="ghost" onClick={() => reuseVideo(studio, selected.videoJob!)}><Icon name="edit" size={14} />{t("workspace.usePrompt")}</Button><Button size="compact" variant="ghost" onClick={() => void studio.videos.assetAction("export", selected.id)}><Icon name="down" size={14} />{t("workspace.saveAs")}</Button><Button size="compact" variant="ghost" onClick={() => void studio.videos.assetAction("reveal", selected.id)}><Icon name="folderOpen" size={14} />{t("workspace.reveal")}</Button></div>}
			</div>
			{actions && <footer>
				<Button size="compact" disabled={!studio.project || !(selected.path || selected.job?.path) || actions.saving} onClick={() => { setSelected(undefined); actions.onSaveToProject(selected); }}><Icon name="folderPlus" />{t("workspace.saveToProject")}</Button>
				<Button size="compact" variant="ghost" disabled={!!studio.images.mutatingId} onClick={() => { void studio.setAssetRemoved(selected, true); setSelected(undefined); }}><Icon name="archive" size={14} />{t("workspace.removeFromFlow")}</Button>
			</footer>}
		</Dialog>}
		{away && <Tooltip text={t("workspace.latest")}><IconButton size="compact" variant="ghost" className="design-thread-latest" aria-label={t("workspace.latest")} onClick={toLatest}><Icon name="down" size={16} /></IconButton></Tooltip>}
		{actions && abandoning && <ConfirmDialog title={t("workspace.abandonTitle")} description={t("workspace.abandonDescription")} confirmText={t("workspace.abandonConfirm")} onClose={() => setAbandoning(undefined)} onConfirm={() => { void studio.videos.control(abandoning.id, "abandon"); }} />}
	</section>;
}
