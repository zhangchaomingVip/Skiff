# AGENTS.md

Skiff is an AI desktop shell built with React, TypeScript, Vite, and Tauri 2 (Rust), running agents through pi, Codex CLI, or Claude Code.

## Code Map

- `src/components/`: UI; `src/chat/`: session state, message parsing, and event reducer.
- `src/rpc/RpcClient.ts` / `CodexRpc.ts`: engine-specific RPC bridges; `src-tauri/src/`: native logic, CLI lifecycle, and provider configuration. `src/chat/harnessConfig.ts` and `src-tauri/src/harness.rs` manage harness paths/defaults and passive program detection.
- `src/rpc/ClaudeRpc.ts`, `src/chat/useClaudeSession.ts`, `src-tauri/claude/helper.mjs`: Claude Agent SDK bridge. `npm run prepare:claude` bundles SDK and the build-host Node runtime as Tauri resources; keep `src-tauri/claude-runtime/` generated and ignored. Claude uses its own config/login and `CLAUDE_CONFIG_DIR`; never snapshot its auth/endpoint into SDK `settings.env`, which would override CC Switch updates. Run `node tests/claude.integration.mjs` and `npm run test:cdp -- --claude` for this path with temporary config and local mocks.
- `src-tauri/src/provider_config.rs`: relay/model config and pi projection (v7: relays own their models; `legacy` reads v3–v6 files); `src-tauri/src/pi_extensions/provider_runtime.js`: the runtime adapter that dispatches each relay to the pi API matching its protocol.
- `src-tauri/src/agent_docs/`: pages the prompt's docs section points at (installed to `<app data>/agent-docs`); add one only when a real user task needs it.
- `src/tokens.css`: design tokens; reuse existing tokens and UI components.
- `tests/`: automated tests and mock bridge previews; `features/` and `docs/`: designs and research.

## Development and Checks

Run commands from the repository root. Use Node.js 24 (recommended); desktop development also requires Rust, platform Tauri prerequisites, and a configured pi CLI.

| Command | Purpose |
| --- | --- |
| `npm ci` | Install locked dependencies |
| `npm run dev` | Frontend development on port 1420 |
| `npm run tauri -- dev` | Desktop development |
| `npm run build` | TypeScript checks and frontend build |
| `npm test` | Node automated tests |
| `npm run test:cdp` | Full-chain desktop verification over CDP (real window, real Rust, real pi) |
| `npm run test:styles` / `npm run check:ui` | Style audit / test UI type checks |
| `cargo check --manifest-path src-tauri/Cargo.toml` | Native code checks |
| `cargo test --manifest-path src-tauri/Cargo.toml --lib` | Rust unit tests |

Run checks relevant to the change. For UI changes, verify interactions and both themes: run `npm run dev -- --port 1421` and open `/tests/preview.html?theme=light` or `?theme=dark`. The mock bridge avoids real model calls; a separate port isolates desktop storage. For real-pi regression checks, run `node tests/pi.integration.mjs <pi-cli.js>` with temporary configuration and a local mock service.

### Full-chain verification (`npm run test:cdp`)

`tests/app.cdp.mjs` covers the layer the other harnesses cannot reach: WebView2 UI → Tauri IPC → Rust → `pi --mode rpc`. It starts `npm run tauri -- dev` itself with `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222`, attaches with `chromium.connectOverCDP`, drives the real window, and asserts a streamed reply lands in the DOM while a local mock OpenAI server records the request.

- Use it for anything touching `RpcClient`, the Tauri commands, pi lifecycle/`prepare_runtime`, family projection, streaming event plumbing, or composer send flow — the mock-bridge previews only prove UI logic.
- Isolation: it writes a temporary `PI_CODING_AGENT_DIR` (with a `skiff-families.json` relay pointing at `127.0.0.1`) and deletes it afterwards, so real sessions and credentials are untouched. Keep it that way; never point it at the user's real agent directory.
- The WebView2 profile is **not** isolated — one user-data directory holds the real `localStorage`, so `skiff.workspace.v1` is the developer's actual project/chat list. The harness therefore snapshots every localStorage key before seeding (also written to `dist/cdp-localstorage-backup.json`), and restores it in `finally`, waiting ~8s before killing the process because Chromium flushes localStorage asynchronously. Never seed state without that restore step; losing the workspace index means losing project assignments, titles, pins and archived flags (pi transcripts survive in `~/.pi/agent/sessions`, but the catalogue does not).
- Requires Playwright, kept project-local and out of version control: `npm i --prefix .playwright-cli playwright-core` (no browser download — the harness only attaches over CDP). Ports 1420 and 9222 must be free.
- Timing: a warm cargo build finishes in ~70s; a cold build can take many minutes and the script waits up to 15 minutes for the CDP endpoint.
- Artifacts: screenshot in `dist/cdp-verify.png`, dev log in `dist/cdp-dev.log`. Read the log tail before assuming a UI bug.
- Writing new flows: an empty chat opens the chat view directly (there is no separate home/launcher page; new chats come from `newDraft`/Ctrl+N), so `.composer-input` is present as soon as a chat is active. Select the harness through `选择 Harness` before the first message; this control disappears permanently after sending. Then open `选择模型`: pi shows current-provider models and favorites, with `更多模型…` opening the searchable full catalog; Codex lists all models directly. The bottom chip contains only the model and thinking level, so do not infer the harness from its text. A full-catalog selection returns to the quick menu; close it with Escape before sending. The trigger remains browsable while busy, with `aria-busy` indicating model-change availability. Prefer clicking real controls over seeding extra state. `page.reload()` is fine but logs a harmless Tauri IPC/postMessage fallback.

## Change Guidelines

- Read relevant implementation and designs first. Keep changes focused; preserve existing work and avoid unrelated formatting.
- Use tabs, double quotes, and semicolons in TypeScript. Components use PascalCase, functions camelCase, and hooks the `use` prefix. Follow existing Rust conventions.
- Separate RPC transport, session state, and rendering. Add regression coverage for behavior changes, especially streaming, usage math, attachments, history restoration, and cleanup.
- Use commit prefixes such as `feat:`, `fix:`, and `docs:`. PRs should describe behavior changes, validation results, and unverified areas; include screenshots for UI changes.

## Configuration and Safety

- Install and configure pi separately. Select its launcher with `SKIFF_PI_PATH` or `PI_CLI_PATH`; respect `PI_CODING_AGENT_DIR`.
- Codex is separately installed/configured; respect `SKIFF_CODEX_PATH` and `CODEX_HOME`. Harness settings can override either CLI path for subsequently started processes. Never project pi providers into Codex or overwrite its credentials/configuration.
- Preserve existing provider configuration and credentials. Keep API keys out of source, logs, screenshots, and frontend `VITE_` variables.
- A relay's `protocol` is one of `openai` (default), `kimi`, `openai-responses`, `anthropic`, `google-genai`, `vertex`. It selects the pi API for projection, the request shape for connection tests, and the model-list endpoint; unknown or absent values fall back to `openai`. Anthropic's SDK appends `/v1`, so its stored base URL is trimmed before projection.
- Review native commands and `src-tauri/capabilities/` permissions when changing process or system access.
- Do not commit generated files such as `dist/` or `src-tauri/target/`.
