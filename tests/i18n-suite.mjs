import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

// Browser suites share OS focus/clipboard resources; run them sequentially.
// Start the isolated preview server on 1421 and build the app before running.
const suites = ["i18n", "i18n-settings", "i18n-connections", "i18n-media", "i18n-shell", "i18n-readers", "i18n-telemetry", "i18n-workspace", "i18n-production"];
for (const suite of suites) {
	console.log(`Running ${suite}`);
	const exitCode = await new Promise((resolve, reject) => {
		const child = spawn(process.execPath, [`tests/${suite}.browser.mjs`, process.argv[2] ?? "http://localhost:1421"], {
			stdio: "inherit", windowsHide: true,
			env: { ...process.env, SKIFF_PLAYWRIGHT_DIR: process.env.SKIFF_PLAYWRIGHT_DIR ?? fileURLToPath(new URL("../.playwright-cli/node_modules/playwright-core", import.meta.url)) },
		});
		child.once("error", reject);
		child.once("exit", code => resolve(code));
	});
	if (exitCode !== 0) { process.exitCode = 1; break; }
}
