import { message as productMessage } from "../i18n/message";
import { useCallback, useEffect, useRef, useState } from "react";
import { useImageGeneration } from "./useImageGeneration";
import { useVideoGeneration } from "./useVideoGeneration";
import { videoGenerationNative, videoJobLabels, videoJobUnsettled, type VideoJob } from "./videoGeneration";
import { imageAssetUrl, imageGenerationNative, imageJobPending, sizeRatio, type ImageJob } from "./imageGeneration";
import { addDesignCanvas, archiveDesignCanvas, conversationName, designCanvasKey, isArchivedDesignCanvas, maxDesignCanvases, readDesignCanvases, removeDesignCanvas, renameDesignCanvas, restoreDesignCanvas, touchDesignCanvas, ungroupedCanvasId, type DesignCanvasState } from "./designCanvases";
import { designAssetsNative, fileToDataUrl, type DesignAssetRecord } from "./designAssets";
import { invoke } from "../rpc/invoke";
import type { Project } from "../chat/workspace";
import { invalidateProjectFiles } from "./projectFiles";
import { projectGitCache } from "./useProjectGitStatus";
import { favoriteKey, readDesignFavorites, saveAssetFavorite } from "./designFavorites";

export type GenerationKind = "image" | "video";
export const generationRatios = ["1:1", "16:9", "9:16", "4:3"] as const;
export type GenerationRatio = typeof generationRatios[number];

export interface GenerationDraft {
	prompt: string;
	modelId: string;
	serviceId: string;
	size: string;
	quality: string;
	ratio: GenerationRatio;
	duration: number;
}

export interface GenerationAsset {
	id: string;
	kind: GenerationKind;
	url: string;
	name: string;
	prompt?: string;
	ratio?: GenerationRatio;
	createdAt: number;
	job?: ImageJob;
	videoJob?: VideoJob;
	removed?: boolean;
	favorite?: boolean;
	path?: string;
	/** Owning design canvas; undefined means the ungrouped bucket. */
	canvasId?: string;
	/** True for media imported from disk, which is persisted by the shell. */
	imported?: boolean;
}

export interface GenerationReference {
	url: string;
	name: string;
	assetId?: string;
}

const imageTypes = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const videoTypes = new Set(["video/mp4", "video/webm", "video/ogg", "video/quicktime"]);

function validateMedia(file: File, kind: GenerationKind) {
	if (!(kind === "image" ? imageTypes : videoTypes).has(file.type)) throw new Error(kind === "image" ? productMessage("runtimeContent:chooseAPngJpgWebpOrGifImage") : productMessage("runtimeContent:chooseAnMp4WebmMovOrOggVideo"));
	if (!file.size) throw new Error(productMessage("runtimeContent:thisFileIsEmptyChooseAnotherFile"));
	const limit = kind === "image" ? 20 : 100;
	if (file.size > limit * 1024 * 1024) throw new Error(productMessage("flow:assetTooLarge", { limit, kind: kind === "image" ? productMessage("flow:image") : productMessage("flow:video") }));
}

/** Session-owned local media stays available across tools without persisting blob URLs.
 *  Artwork comes only from this studio; Code project files are never mirrored in. */
export function useGenerationStudio(project?: Project) {
	const [favorites, setFavorites] = useState(() => readDesignFavorites(localStorage));
	const setAssetFavorite = (asset: GenerationAsset, favorite: boolean) => setFavorites(saveAssetFavorite(localStorage, asset, favorite));
	const images = useImageGeneration();
	const videos = useVideoGeneration();
	const [drafts, setDrafts] = useState<Record<GenerationKind, GenerationDraft>>({
		image: { prompt: "", modelId: "", serviceId: "", size: "", quality: "auto", ratio: "1:1", duration: 5 },
		video: { prompt: "", modelId: "", serviceId: "", size: "", quality: "auto", ratio: "9:16", duration: 5 },
	});
	useEffect(() => {
		if (!images.config) return;
		setDrafts((current) => {
			const previous = current.image;
			const services = images.config!.services;
			const service = services.find((item) => item.id === previous.serviceId) ?? services.find((item) => item.id === images.config!.defaultServiceId) ?? services[0];
			const model = service?.models.find((item) => item.id === previous.modelId) ?? service?.models.find((item) => item.id === service.defaultModel) ?? service?.models[0];
			return { ...current, image: { ...previous, serviceId: service?.id ?? "", modelId: model?.id ?? "", size: model?.sizes.includes(previous.size) ? previous.size : model?.sizes[0] ?? "" } };
		});
	}, [images.config]);
	useEffect(() => {
		if (!videos.config) return;
		setDrafts((current) => {
			const previous = current.video;
			const services = videos.config!.services;
			const service = services.find((item) => item.id === previous.serviceId) ?? services.find((item) => item.id === videos.config!.defaultServiceId) ?? services[0];
			const model = service?.models.find((item) => item.id === previous.modelId) ?? service?.models.find((item) => item.id === service.defaultModel) ?? service?.models[0];
			return { ...current, video: { ...previous, serviceId: service?.id ?? "", modelId: model?.id ?? "", duration: model?.durations.includes(previous.duration) ? previous.duration : model?.durations[0] ?? 5, ratio: "9:16" } };
		});
	}, [videos.config]);
	const [canvasState, setCanvasState] = useState<DesignCanvasState>(() => ({ ...readDesignCanvases(localStorage), activeId: ungroupedCanvasId }));
	const canvasStateRef = useRef(canvasState);
	const [view, setView] = useState<"home" | "canvas" | "assets" | "archives">("home");
	const [canvasError, setCanvasError] = useState<string>();
	const updateCanvasState = (next: DesignCanvasState, persist = true) => {
		if (next === canvasStateRef.current) return false;
		if (persist) {
			try { localStorage.setItem(designCanvasKey, JSON.stringify(next)); }
			catch { setCanvasError(productMessage("runtimeContent:couldNotSaveTheChatRecordTryAgain")); return false; }
		}
		canvasStateRef.current = next;
		setCanvasState(next);
		setCanvasError(undefined);
		return true;
	};
	const canvases = canvasState.canvases;
	const activeCanvases = canvases.filter((canvas) => !isArchivedDesignCanvas(canvas));
	const canvasId = canvasState.activeId;
	const canvasLimitReached = view === "home" && canvases.length >= maxDesignCanvases;
	const openCanvas = (id: string) => {
		const current = canvasStateRef.current;
		if (id && !current.canvases.some((canvas) => canvas.id === id && !isArchivedDesignCanvas(canvas))) return;
		updateCanvasState({ ...current, activeId: id }, false);
		setView("canvas");
	};
	const openAssets = () => setView("assets");
	const openArchives = () => setView("archives");
	const openGallery = () => {
		updateCanvasState({ ...canvasStateRef.current, activeId: ungroupedCanvasId }, false);
		setView("home");
	};
	/** Where a submit lands: the open conversation, or a new one named after the prompt
	 *  when sending from home. Sending from home also opens that conversation. */
	const prepareSubmitCanvas = (prompt: string) => {
		const current = canvasStateRef.current;
		if (view === "canvas") {
			const id = current.activeId;
			if (!id) return ungroupedCanvasId;
			if (current.canvases.some((canvas) => canvas.id === id && !isArchivedDesignCanvas(canvas)) && updateCanvasState(touchDesignCanvas(current, id))) return id;
			return undefined;
		}
		if (view !== "home") return undefined;
		const next = addDesignCanvas(current, conversationName(prompt));
		if (!updateCanvasState(next)) return undefined;
		setView("canvas");
		return next.activeId;
	};
	const renameCanvas = (id: string, name: string) => { updateCanvasState(renameDesignCanvas(canvasStateRef.current, id, name)); };
	const deleteCanvas = (id: string) => {
		const current = canvasStateRef.current;
		if (updateCanvasState(removeDesignCanvas(current, id)) && view === "canvas" && current.activeId === id) setView("home");
	};
	const canvasArchiveReason = (id: string) => {
		if (images.loading || videos.loading) return productMessage("runtimeContent:checkingGenerationJobStatus");
		if (!images.jobsLoaded || !videos.jobsLoaded) return productMessage("runtimeContent:generationJobStatusIsTemporarilyUnavailable");
		if (images.submission?.canvasId === id) return productMessage("runtimeContent:submittingImage");
		if (videos.submission?.canvasId === id) return productMessage("runtimeContent:submittingVideo");
		if (images.jobs.some((job) => job.canvasId === id && imageJobPending(job))) return productMessage("runtimeContent:imageGenerationOrSavingIsInProgress");
		const video = videos.jobs.find((job) => job.canvasId === id && videoJobUnsettled(job));
		return video ? videoJobLabels[video.status] : undefined;
	};
	const archiveCanvas = (id: string) => {
		if (!id || canvasArchiveReason(id)) return false;
		const current = canvasStateRef.current;
		if (!updateCanvasState(archiveDesignCanvas(current, id))) return false;
		if (view === "canvas" && current.activeId === id) setView("home");
		return true;
	};
	const restoreCanvas = (id: string) => {
		if (updateCanvasState(restoreDesignCanvas(canvasStateRef.current, id))) setView("canvas");
	};
	const [imported, setImported] = useState<DesignAssetRecord[]>([]);
	const refreshImported = useCallback(async () => {
		try { setImported(await designAssetsNative.list()); }
		catch { /* A preview without shell storage keeps the rest of the studio usable. */ }
	}, []);
	useEffect(() => { void refreshImported(); }, [refreshImported]);
	const [reference, setReference] = useState<GenerationReference>();
	const [referenceError, setReferenceError] = useState<string>();
	const [imageReference, setImageReference] = useState<GenerationReference>();
	const [imageReferenceError, setImageReferenceError] = useState<string>();
	const [errors, setErrors] = useState<Partial<Record<GenerationKind, string>>>({});
	const urls = useRef(new Set<string>());
	const referenceRef = useRef<GenerationReference>();
	const imageReferenceRef = useRef<GenerationReference>();
	useEffect(() => () => { for (const url of urls.current) URL.revokeObjectURL(url); urls.current.clear(); }, []);
	const createUrl = (file: File) => {
		const url = URL.createObjectURL(file);
		urls.current.add(url);
		return url;
	};
	const updateDraft = (kind: GenerationKind, patch: Partial<GenerationDraft>) => setDrafts((current) => ({ ...current, [kind]: { ...current[kind], ...patch } }));
	const clearError = (kind: GenerationKind) => setErrors((current) => ({ ...current, [kind]: undefined }));
	const replaceReference = (next?: GenerationReference) => {
		const previous = referenceRef.current;
		if (previous && !previous.assetId) { URL.revokeObjectURL(previous.url); urls.current.delete(previous.url); }
		referenceRef.current = next;
		setReference(next);
		setReferenceError(undefined);
	};
	/** Imports are persisted by the shell, so they survive reloads and joins the
	 *  active canvas like a generated work. */
	const importAssets = async (kind: GenerationKind, files: File[]) => {
		try {
			for (const file of files) validateMedia(file, kind);
			const created: DesignAssetRecord[] = [];
			for (const file of files) created.push(await designAssetsNative.import({ kind, name: file.name, mime: file.type, dataUrl: await fileToDataUrl(file), canvasId: canvasId || undefined }));
			setImported((current) => [...created, ...current]);
			clearError(kind);
		} catch (error) { setErrors((current) => ({ ...current, [kind]: String(error instanceof Error ? error.message : error) })); }
	};
	const uploadReference = (file: File) => {
		try { validateMedia(file, "image"); replaceReference({ url: createUrl(file), name: file.name }); }
		catch (error) { setReferenceError(String(error instanceof Error ? error.message : error)); }
	};
	const replaceImageReference = (next?: GenerationReference) => {
		const previous = imageReferenceRef.current;
		if (previous && !previous.assetId) { URL.revokeObjectURL(previous.url); urls.current.delete(previous.url); }
		imageReferenceRef.current = next; setImageReference(next); setImageReferenceError(undefined);
	};
	const uploadImageReference = (file: File) => {
		try { validateMedia(file, "image"); replaceImageReference({ url: createUrl(file), name: file.name }); }
		catch (error) { setImageReferenceError(String(error instanceof Error ? error.message : error)); }
	};
	const useImageForImage = (asset: GenerationAsset) => {
		if (asset.kind !== "image") return;
		replaceImageReference({ url: asset.url, name: asset.name, assetId: asset.id });
	};
	const useImageForVideo = (asset: GenerationAsset) => {
		if (asset.kind !== "image") return;
		replaceReference({ url: asset.url, name: asset.name, assetId: asset.id });
		// An imported image has no prompt; keep any motion direction already drafted.
		if (asset.prompt) updateDraft("video", { prompt: asset.prompt });
		updateDraft("video", { ratio: "9:16" });
	};
	const setAssetRemoved = async (asset: GenerationAsset, removed: boolean) => {
		if (asset.kind !== "image") return false;
		if (asset.job) return images.setRemoved(asset.id, removed);
		if (asset.imported) {
			const next = await designAssetsNative.setRemoved(asset.id, removed);
			setImported((current) => current.map((item) => item.id === next.id ? next : item));
			return true;
		}
		return false;
	};
	/** Moves a work between canvases; empty target means ungrouped. */
	const moveAsset = async (asset: GenerationAsset, target: string) => {
		if (target && !canvasStateRef.current.canvases.some((canvas) => canvas.id === target && !isArchivedDesignCanvas(canvas))) return;
		if (asset.job) { await imageGenerationNative.setCanvas(asset.id, target || undefined); await images.refresh(); return; }
		if (asset.videoJob) { await videoGenerationNative.setCanvas(asset.id, target || undefined); await videos.refresh(); return; }
		if (asset.imported) {
			const next = await designAssetsNative.setCanvas(asset.id, target || undefined);
			setImported((current) => current.map((item) => item.id === next.id ? next : item));
		}
	};
	const generated: GenerationAsset[] = images.jobs.filter((job) => job.status === "completed" && job.path).map((job) => ({ id: job.id, kind: "image", url: imageAssetUrl(job.path!), name: `skiff-${job.id.slice(0, 8)}.png`, prompt: job.prompt, ratio: generationRatios.find((ratio) => ratio === sizeRatio(job.actualSize ?? job.size)), createdAt: job.createdAt, job, canvasId: job.canvasId }));
	const generatedVideos: GenerationAsset[] = videos.jobs.filter((job) => job.status === "completed" && job.path).map((job) => ({ id: job.id, kind: "video", url: imageAssetUrl(job.path!), name: `skiff-${job.id.slice(0, 8)}.mp4`, prompt: job.prompt, ratio: "9:16", createdAt: job.createdAt, videoJob: job, canvasId: job.canvasId }));
	const importedAssets: GenerationAsset[] = imported.map((asset) => ({ id: asset.id, kind: asset.kind, url: imageAssetUrl(asset.path), name: asset.name, createdAt: asset.createdAt, removed: asset.removed, path: asset.path, canvasId: asset.canvasId, imported: true }));
	const saveToProject = async (asset: GenerationAsset, target: Project) => {
		const source = asset.path ?? asset.job?.path ?? asset.videoJob?.path;
		if (!source) throw new Error(productMessage("runtimeContent:saveTheWorkToTheDesignAssetLibrary"));
		const path = await invoke<string>("save_design_asset_to_project", { root: target.path, source, name: asset.name });
		invalidateProjectFiles(target.id); void projectGitCache.refreshChanged(target.path); return path;
	};
	return { project, drafts, updateDraft, assets: [...generatedVideos, ...generated, ...importedAssets].map((asset) => ({ ...asset, favorite: favorites.has(favoriteKey(asset)) })), importAssets, reference, uploadReference, removeReference: () => replaceReference(), useImageForVideo, referenceError, clearReferenceError: () => setReferenceError(undefined), imageReference, uploadImageReference, removeImageReference: () => replaceImageReference(), useImageForImage, imageReferenceError, clearImageReferenceError: () => setImageReferenceError(undefined), errors, clearError, images, videos, setAssetRemoved, setAssetFavorite, moveAsset, saveToProject, canvases, activeCanvases, canvasId, view, canvasLimitReached, canvasError, openCanvas, openAssets, openGallery, openArchives, prepareSubmitCanvas, renameCanvas, deleteCanvas, canvasArchiveReason, archiveCanvas, restoreCanvas, refreshImported };
}

export type GenerationStudio = ReturnType<typeof useGenerationStudio>;
