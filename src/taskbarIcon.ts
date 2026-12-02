import { invoke } from "@tauri-apps/api/core";
import { Image } from "@tauri-apps/api/image";
import { getCurrentWindow } from "@tauri-apps/api/window";

/**
 * The taskbar uses the green-leaf PITREE ribbon while idle and switches to the
 * amber-gold leaf mark when a background agent run completes, returning to idle
 * once the user views that conversation.
 *
 * Notes on the plumbing:
 * - The marks ship as frontend assets (`public/`) because `resolveResource` has
 *   no permission entry in this Tauri version.
 * - The PNG is decoded in the webview into raw RGBA and handed over with
 *   `Image.new`, which avoids requiring the `image-png` Cargo feature.
 * - Decoded images are cached; swapping icons must not leak image resources.
 * - Tauri's `setIcon` only changes ICON_SMALL (title bar). The native command
 *   also swaps ICON_BIG, which is what Windows uses for the taskbar button.
 */
const IDLE_SOURCE = "/app-icon.png";
const DONE_SOURCE = "/app-icon-done.png";
const SIZE = 128;
const cache = new Map<string, Promise<Image>>();
let updateVersion = 0;
let updateQueue = Promise.resolve();

const decode = async (url: string) => {
	const bitmap = await createImageBitmap(await (await fetch(url)).blob());
	const canvas = document.createElement("canvas");
	canvas.width = SIZE;
	canvas.height = SIZE;
	const context = canvas.getContext("2d");
	if (!context) throw new Error("Canvas 2D context unavailable");
	context.drawImage(bitmap, 0, 0, SIZE, SIZE);
	bitmap.close();
	const { data } = context.getImageData(0, 0, SIZE, SIZE);
	return Image.new(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), SIZE, SIZE);
};

const load = (source: string) => {
	const cached = cache.get(source);
	if (cached) return cached;
	const pending = decode(source)
		.catch((error: unknown) => { cache.delete(source); throw error; });
	cache.set(source, pending);
	return pending;
};

/** Switches the taskbar and window icon between the idle green leaf and done amber leaf. */
export function setTaskbarIcon(done: boolean) {
	const version = ++updateVersion;
	const source = done ? DONE_SOURCE : IDLE_SOURCE;
	return load(source).then((icon) => {
		updateQueue = updateQueue.catch(() => undefined).then(async () => {
			if (version !== updateVersion) return;
			await Promise.all([
				getCurrentWindow().setIcon(icon),
				invoke("set_taskbar_icon", { done }),
			]);
		});
		return updateQueue;
	});
}
