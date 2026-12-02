// Loaded explicitly by Skiff; standalone pi sessions keep their default prompt.
export const SKIFF_PREAMBLE = "You are a coding assistant in Skiff. Inspect files, run commands, and modify code. For codebase searches, prefer `rg` over recursive `grep`.";

const MODEL_LOOKUP_HINT = "You can inspect PI_* environment variables for current model and session details.";

// Pi builds <tools> and <rules> only inside its default preamble branch, so replacing
// the preamble would drop every tool snippet and rule. Capture both instead of forking
// pi's rule assembly — but re-derive them on every run: tools are activated and removed
// mid-session (opening a browser pane adds the browser tool plus its rules), and a copy
// frozen at capture time would keep describing a tool set the model no longer has.
const CAPTURED_SECTIONS = ["tools", "rules"];

// Skiff installs its own pages and passes the directory here, so this section never
// names the engine's documentation: the agent only reads what Skiff chose to document.
function docsSection(directory) {
	return [
		"Skiff documentation (read the page that matches the task; these are absolute paths):",
		`- Directory: ${directory}`,
		"- Read skills.md before creating or editing a skill, and upstream.md when the user asks how Skiff itself works.",
	].join("\n");
}

function capturedSection(prompt, name) {
	return new RegExp(`<${name}>\\r?\\n([\\s\\S]*?)\\r?\\n</${name}>`).exec(prompt)?.[1];
}

/** Take pi's own tool and rule text from a live render of the current tool set. */
function captureContributions(event, options) {
	const hadPreambleKey = Object.hasOwn(options, "customPrompt");
	const previous = { customPrompt: options.customPrompt, sections: { ...options.sections } };
	options.customPrompt = undefined;
	for (const name of CAPTURED_SECTIONS) delete options.sections[name];
	const rendered = event.systemPrompt ?? "";
	const captured = CAPTURED_SECTIONS.map((name) => capturedSection(rendered, name));
	// Restore first: an incomplete capture must never leave the prompt without tools.
	if (hadPreambleKey || previous.customPrompt !== undefined) options.customPrompt = previous.customPrompt;
	else delete options.customPrompt;
	for (const name of CAPTURED_SECTIONS) {
		if (previous.sections[name] === undefined) delete options.sections[name];
		else options.sections[name] = previous.sections[name];
	}
	if (captured.some((text) => text === undefined)) return false;
	options.customPrompt = SKIFF_PREAMBLE;
	for (const [index, name] of CAPTURED_SECTIONS.entries()) options.sections[name] = captured[index];
	return true;
}

export default function systemPrompt(pi) {
	pi.on("before_agent_start", (event) => {
		const options = event.systemPromptOptions;
		if (!options) return;
		const sections = options.sections ?? (options.sections = {});
		const guidelines = options.toolGuidelines;
		// Edit the structured tool contribution, not the rendered prompt: user
		// instructions, project context, skills and other tool rules stay intact.
		if (guidelines) {
			for (const tool of ["bash", "powershell"]) {
				if (guidelines[tool]) {
					guidelines[tool] = guidelines[tool].filter((rule) => rule.trim() !== MODEL_LOOKUP_HINT);
				}
			}
		}
		// Own the preamble only when it is pi's own: a user-provided SYSTEM.md or
		// --system-prompt stays authoritative.
		if (options.customPrompt === undefined || options.customPrompt === SKIFF_PREAMBLE) {
			captureContributions(event, options);
		}
		// Replace the whole docs section instead of appending rules to it.
		const docsDirectory = process.env.SKIFF_AGENT_DOCS;
		if (docsDirectory) sections.docs = docsSection(docsDirectory);
		// The product identity must survive a preamble Skiff does not own.
		if (options.customPrompt !== SKIFF_PREAMBLE) {
			const append = options.appendSystemPrompt ?? "";
			if (!append.includes(SKIFF_PREAMBLE)) options.appendSystemPrompt = [SKIFF_PREAMBLE, append].filter(Boolean).join("\n\n");
		}
	});
}
