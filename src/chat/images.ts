import { message as productMessage } from "../i18n/message";
import type { ImageAttachment } from "./types";
import { MAX_IMAGES, MAX_IMAGE_BYTES } from "./attachmentLimits";

export { MAX_IMAGES, MAX_IMAGE_BYTES } from "./attachmentLimits";
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

export async function readImages(files: File[], currentCount: number): Promise<ImageAttachment[]> {
	if (currentCount + files.length > MAX_IMAGES) throw new Error(productMessage("flow:imageLimit", { count: MAX_IMAGES }));
	for (const file of files) {
		if (!IMAGE_TYPES.includes(file.type)) throw new Error(productMessage("runtimeContent:onlyPngJpegWebpAndGifImagesAre"));
		if (!file.size || file.size > MAX_IMAGE_BYTES) throw new Error(productMessage("runtimeContent:imagesMustBeNonemptyAndNoLargerThan"));
	}
	return Promise.all(files.map((file) => new Promise<ImageAttachment>((resolve, reject) => {
		const reader = new FileReader();
		reader.onerror = () => reject(new Error(productMessage("flow:imageReadFailed", { name: file.name })));
		reader.onload = () => resolve({ id: crypto.randomUUID(), name: file.name, type: "image", mimeType: file.type, data: String(reader.result).split(",")[1] });
		reader.readAsDataURL(file);
	})));
}
