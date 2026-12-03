import assert from "node:assert/strict";
import { join } from "node:path";
import { displayHarnessVersion, newerHarnessVersion } from "../src/chat/harnessVersion.ts";

// Opt-in read-only check against npm, in the parent harness's isolated desktop.
// Never clicks Upgrade or changes the user's installed applications.
export async function verifyHarnessUpdates(page, artifacts) {
	await page.locator(".settings-trigger").click();
	await page.getByRole("button", { name: "应用", exact: true }).click();
	const versions = await page.evaluate(async () => {
		const results = [];
		for (const engine of ["pi", "codex", "claude"]) {
			const latest = await window.__TAURI_INTERNALS__.invoke("harness_latest_version", { engine });
			const status = await window.__TAURI_INTERNALS__.invoke("harness_status", { engine, path: null }).catch(() => null);
			results.push({ engine, latest, status });
		}
		return results;
	});
	const names = { pi: "Pi", codex: "Codex", claude: "Claude" };
	for (const { engine, latest, status } of versions) {
		assert.match(latest, /^\d+\.\d+\.\d+$/);
		if (!status) continue;
		const row = page.getByRole("row", { name: `${names[engine]} 引擎`, exact: true });
		await row.getByText(displayHarnessVersion(status.version), { exact: true }).waitFor();
		const update = newerHarnessVersion(status.version, latest);
		if (update) await row.getByText(`有新版本 ${update}`, { exact: true }).waitFor();
		else assert.equal(await row.locator(".harness-new-version").count(), 0);
	}
	await page.screenshot({ path: join(artifacts, "harness-updates-cdp.png") });
	console.log("PASS native application updates: IPC, npm stable versions, installed-version comparison, rendered hints");
}
