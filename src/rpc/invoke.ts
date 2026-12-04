import { currentLanguage } from "../i18n/core";
import { invoke as nativeInvoke, type InvokeArgs, type InvokeOptions } from "@tauri-apps/api/core";
import { readMessage } from "../i18n/message";
import { legacyNativeMessage } from "../i18n/nativeMessages";

/** Keep native error identity across existing string-based error state and RPC adapters. */
export async function invoke<T>(command: string, args?: InvokeArgs, options?: InvokeOptions): Promise<T> {
	try { return await nativeInvoke<T>(command, command === "export_image_generation_asset" || command === "export_video_generation_asset" ? { ...args, uiLanguage: currentLanguage() } : args, options); }
	catch (error) {
		const descriptor = readMessage(error) ?? (typeof error === "string" ? legacyNativeMessage(error) : undefined);
		throw descriptor ? `skiff-message:${JSON.stringify(descriptor)}` : error;
	}
}
