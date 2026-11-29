import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { testImage } from "./imageFixture.mjs";
import { testVideo } from "./videoFixture.mjs";

export function createSharedConnectionScenario() {
	const requests = [];
	let key = "dummy-shared-first-1234";
	return {
		requests, rotate() { key = "dummy-shared-next-5678"; },
		handle(request, response) {
			if (!/^\/shared(?:-next)?\/v1\//.test(request.url ?? "")) return false;
			requests.push({ method: request.method, url: request.url, authorized: request.headers.authorization === `Bearer ${key}` });
			if (!requests.at(-1).authorized) { response.writeHead(401); response.end("{}"); return true; }
			if (request.url.endsWith("/content")) { response.writeHead(200, { "Content-Type": "video/mp4" }); response.end(testVideo()); return true; }
			let body = "";
			request.on("data", (chunk) => { body += chunk; });
			request.on("end", () => {
				response.writeHead(200, { "Content-Type": "application/json" });
				response.end(JSON.stringify(request.url.includes("/images/") ? { data: [{ b64_json: testImage().toString("base64") }] } : request.method === "POST" ? { id: "shared-video", status: "queued" } : { id: "shared-video", status: "completed", progress: 100 }));
			});
			return true;
		},
	};
}

export async function verifySharedConnections(page, scenario, origin, dir, artifacts) {
	const invoke = (command, args) => page.evaluate(({ command, args }) => window.__TAURI_INTERNALS__.invoke(command, args), { command, args });
	const nav = page.getByRole("navigation", { name: "设置分类" });
	await page.keyboard.press("Control+Comma");
	await nav.getByRole("button", { name: "供应商", exact: true }).click();
	await page.getByRole("button", { name: "添加供应商", exact: true }).click();
	await page.getByRole("button", { name: /^自定义供应商/ }).click();
	await page.locator("#relay-name").fill("CDP 媒体连接");
	await page.locator("#relay-base").fill(`${origin}/shared/v1`);
	await page.locator("#relay-key").fill("dummy-shared-first-1234");
	await page.getByRole("button", { name: "添加", exact: true }).click();
	await page.getByRole("button", { name: "编辑 CDP 媒体连接", exact: true }).waitFor();
	const relay = (await invoke("list_providers")).relays.find((item) => item.name === "CDP 媒体连接");
	assert.equal(relay.models.length, 0, "Media-only providers save without testing a chat model");
	assert.equal(scenario.requests.length, 0);
	await nav.getByRole("button", { name: "图片与视频", exact: true }).click();
	await page.getByRole("button", { name: "添加生成服务", exact: true }).click();
	await page.getByRole("textbox", { name: "服务名称", exact: true }).fill("共用图片");
	await page.getByRole("combobox", { name: "连接方式", exact: true }).selectOption(relay.id);
	assert.equal(await page.getByRole("textbox", { name: "API Key", exact: true }).count(), 0);
	await page.getByRole("textbox", { name: "模型 ID 1", exact: true }).fill("test-image");
	await page.getByRole("button", { name: "保存生成服务", exact: true }).click();
	await page.getByRole("button", { name: "编辑生成服务 共用图片", exact: true }).waitFor();
	await page.getByRole("button", { name: "视频生成", exact: true }).click();
	await page.getByRole("button", { name: "添加视频服务", exact: true }).click();
	await page.getByRole("textbox", { name: "服务名称", exact: true }).fill("共用视频");
	await page.getByRole("combobox", { name: "连接方式", exact: true }).selectOption(relay.id);
	await page.getByRole("button", { name: "保存视频服务", exact: true }).click();
	await page.getByRole("button", { name: "编辑视频服务 共用视频", exact: true }).waitFor();
	const image = (await invoke("get_image_generation_config")).services[0];
	const video = (await invoke("get_video_generation_config")).services[0];
	for (const service of [image, video]) { assert.equal(service.relayId, relay.id); assert.equal(service.configured, true); assert.equal("apiKey" in service, false); }
	for (const file of ["config.json", "video-config.json"]) {
		const stored = JSON.parse(await readFile(join(dir, file), "utf8"));
		assert.equal(stored.services[0].apiKey, ""); assert.equal(stored.services[0].baseUrl, "");
	}
	const runImage = async () => {
		const id = crypto.randomUUID();
		await invoke("start_image_generation", { input: { id, serviceId: image.id, modelId: "test-image", prompt: "shared connection test", size: "1024x1024", quality: "auto" } });
		await page.waitForFunction(async (id) => (await window.__TAURI_INTERNALS__.invoke("list_image_generation_jobs")).find((job) => job.id === id)?.status === "completed", id, { timeout: 30000 });
	};
	await runImage();
	await nav.getByRole("button", { name: "供应商", exact: true }).click();
	await page.getByRole("button", { name: "编辑 CDP 媒体连接", exact: true }).click();
	assert.equal(await page.getByRole("button", { name: "删除", exact: true }).isDisabled(), true);
	assert.match(await page.locator(".settings-workspace").innerText(), /共用图片.*共用视频/);
	await page.locator("#relay-base").fill(`${origin}/shared-next/v1`);
	await page.locator("#relay-key").fill("dummy-shared-next-5678");
	scenario.rotate();
	await page.getByRole("button", { name: "保存", exact: true }).click();
	await page.getByRole("button", { name: "编辑 CDP 媒体连接", exact: true }).waitFor();
	await nav.getByRole("button", { name: "图片与视频", exact: true }).click();
	await page.getByText("Key …5678", { exact: true }).waitFor();
	assert.equal((await invoke("get_video_generation_config")).services[0].baseUrl, `${origin}/shared-next/v1`);
	await runImage();
	const videoId = crypto.randomUUID();
	await invoke("start_video_generation", { input: { id: videoId, serviceId: video.id, modelId: "muse-video", prompt: "shared video test", duration: 5, ratio: "9:16" } });
	await page.waitForFunction(async (id) => (await window.__TAURI_INTERNALS__.invoke("list_video_generation_jobs")).find((job) => job.id === id)?.status === "completed", videoId, { timeout: 30000 });
	assert.ok(scenario.requests.every((request) => request.authorized));
	assert.ok(scenario.requests.some((request) => request.url.startsWith("/shared-next/v1/videos")));
	await assert.rejects(invoke("delete_relay", { relayId: relay.id }), /引用/);
	const preview = await invoke("preview_relay_batch", { relayIds: [relay.id] });
	await assert.rejects(invoke("batch_relays", { relayIds: [relay.id], operation: "delete", expectedToken: preview.token }), /引用/);
	await invoke("set_relay_enabled", { relayId: relay.id, enabled: false });
	assert.equal((await invoke("get_image_generation_config")).services[0].configured, false);
	await assert.rejects(invoke("start_image_generation", { input: { id: crypto.randomUUID(), serviceId: image.id, modelId: "test-image", prompt: "blocked", size: "1024x1024", quality: "auto" } }), /停用/);
	await invoke("set_relay_enabled", { relayId: relay.id, enabled: true });
	await page.screenshot({ path: join(artifacts, "shared-connections-cdp.png") });
	await invoke("delete_image_generation_service", { id: image.id });
	await invoke("delete_video_generation_service", { id: video.id });
	await invoke("delete_relay", { relayId: relay.id });
	console.log("PASS shared connections: media-only provider, reference UI, no duplicate credentials, native image/video requests, rotation, disabled source and deletion guards");
}
