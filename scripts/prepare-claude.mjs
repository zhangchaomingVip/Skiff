import { copyFile, mkdir, readdir, writeFile, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const sdk = dirname(require.resolve("@anthropic-ai/claude-agent-sdk"));
const output = new URL("../src-tauri/claude-runtime/", import.meta.url);
await mkdir(output, { recursive: true });
for (const file of await readdir(sdk)) {
	if (/\.(mjs|json)$/.test(file) || /^(LICENSE|README)/i.test(file)) await copyFile(join(sdk, file), new URL(file, output));
}
await copyFile(new URL("../src-tauri/claude/helper.mjs", import.meta.url), new URL("helper.mjs", output));
const nodeTarget = new URL(process.platform === "win32" ? "node.exe" : "node", output);
let sameRuntime = false;
try { sameRuntime = (await readFile(nodeTarget)).equals(await readFile(process.execPath)); } catch {}
// Windows locks a running executable; don't rewrite an identical runtime used by another chat.
if (!sameRuntime) await copyFile(process.execPath, nodeTarget);
// Node distributions place their notices beside the executable (Windows) or under share/doc.
const candidates = [join(dirname(process.execPath), "LICENSE"), join(dirname(process.execPath), "../share/doc/node/LICENSE")];
let licensed = false;
for (const path of candidates) { try { await copyFile(path, new URL("NODE-LICENSE", output)); licensed = true; break; } catch {} }
if (!licensed) {
	const cache = new URL(`../.node-license-${process.versions.node}`, output);
	let license;
	try { license = await readFile(cache, "utf8"); } catch {
		const response = await fetch(`https://raw.githubusercontent.com/nodejs/node/v${process.versions.node}/LICENSE`, { signal: AbortSignal.timeout(15000) });
		if (!response.ok) throw new Error("Unable to obtain this Node version's distribution notices.");
		license = await response.text(); await writeFile(cache, license);
	}
	await writeFile(new URL("NODE-LICENSE", output), license);
}
console.log("Claude SDK helper and Node runtime prepared.");
