import test from "node:test";
import assert from "node:assert/strict";

const extensionUrl = new URL("../src-tauri/src/pi_extensions/system_prompt.js", import.meta.url).href;
const { default: setup, SKIFF_PREAMBLE } = await import(extensionUrl);
const hint = "You can inspect PI_* environment variables for current model and session details.";
const docsDirectory = "C:\\Users\\dev\\.pi\\agent\\skiff-docs";
const originalDocs = process.env.SKIFF_AGENT_DOCS;

test.afterEach(() => {
	if (originalDocs === undefined) delete process.env.SKIFF_AGENT_DOCS;
	else process.env.SKIFF_AGENT_DOCS = originalDocs;
});

function load(docs: string | null = docsDirectory) {
	if (docs === null) delete process.env.SKIFF_AGENT_DOCS;
	else process.env.SKIFF_AGENT_DOCS = docs;
	let handler!: (event: any) => unknown;
	setup({ on: (name: string, callback: typeof handler) => { assert.equal(name, "before_agent_start"); handler = callback; } });
	return handler;
}

test("Skiff removes only the shell model-lookup hint, preserving other prompt contributions and tools", () => {
	const handler = load();
	const options = {
		toolGuidelines: { bash: [hint, "Keep shell rules"], powershell: [` ${hint} `], read: ["Use read to examine files instead of cat or sed."] },
		selectedTools: ["read", "bash", "powershell", "edit", "write"],
		appendSystemPrompt: `User-authored text may mention ${hint}`,
		contextFiles: [{ path: "AGENTS.md", content: "Project instructions" }],
		skills: [{ name: "example", description: "Keep skills" }],
		sections: { custom: "Keep custom sections" },
	};
	const expected = structuredClone(options);
	expected.toolGuidelines.bash = ["Keep shell rules"];
	expected.toolGuidelines.powershell = [];
	// Without a rendered prompt there is nothing to capture, so the identity falls back
	// to the addendum instead of replacing a preamble Skiff cannot see.
	expected.appendSystemPrompt = `${SKIFF_PREAMBLE}\n\n${options.appendSystemPrompt}`;
	// The docs section has its own coverage; strip it so this test compares the rest.
	const stripDocs = () => { assert.match((options.sections as any).docs, /Skiff documentation/); delete (options.sections as any).docs; };
	assert.equal(handler({ systemPromptOptions: options }), undefined, "Must not force-replace the complete prompt");
	stripDocs();
	assert.deepEqual(options, expected);
	handler({ systemPromptOptions: options });
	stripDocs();
	assert.deepEqual(options, expected, "Repeated runs must be idempotent");
});

const builtinTools = "read: Read file contents\nbash: Execute bash commands";
const builtinRules = "- Use read to examine files instead of cat or sed.\n- Be concise in your responses";
const renderedPrompt = [
	"You are a coding assistant running inside pi, a coding agent harness.",
	`<tools>\n${builtinTools}\n</tools>`,
	`<rules>\n${builtinRules}\n</rules>`,
	"<docs>",
	"Pi documentation (read only when the user asks about the harness itself, its SDK, extensions, themes, skills, or TUI):",
	"- Additional docs: C:\\npm\\node_modules\\@scope\\pi\\docs",
	"</docs>",
].join("\n");
function piEvent(systemPrompt: string, overrides: Record<string, unknown> = {}) {
	const options: any = { toolGuidelines: {}, promptGuidelines: [], sections: {}, appendSystemPrompt: "", selectedTools: ["read", "bash"], ...overrides };
	return { systemPrompt, systemPromptOptions: options, options };
}

test("Skiff owns the preamble and keeps pi's tool and rule sections verbatim", () => {
	const handler = load();
	const event = piEvent(renderedPrompt);
	handler(event);
	assert.equal(event.options.customPrompt, SKIFF_PREAMBLE);
	assert.equal(event.options.sections.tools, builtinTools, "Tool snippets must be copied byte-for-byte");
	assert.equal(event.options.sections.rules, builtinRules, "Rule bullets must be copied byte-for-byte");
	assert.equal(event.options.appendSystemPrompt, "", "The preamble carries the identity; no duplicate addendum");
});

test("Skiff replaces pi's docs section with a pointer to its own pages", () => {
	const handler = load();
	const event = piEvent(renderedPrompt);
	handler(event);
	const docs = event.options.sections.docs as string;
	assert.match(docs, /Skiff documentation/);
	assert.ok(docs.includes(docsDirectory), "Must point at the directory Skiff installed");
	assert.match(docs, /skills\.md/, "Skill authoring must stay reachable");
	assert.match(docs, /upstream\.md/, "Questions about the agent itself must stay reachable");
	assert.doesNotMatch(docs, /Pi documentation|pi-coding-agent|extensions\.md|themes\.md/, "Must not forward pi's own doc index");
	assert.ok(!docs.includes("</docs>"), "Pi supplies the section tags; nesting them would corrupt the prompt");
	assert.ok(docs.length < 320, `Section must stay a pointer, not a document (${docs.length} chars)`);
});

test("without an installed docs directory pi's section is left untouched", () => {
	const handler = load(null);
	const event = piEvent(renderedPrompt);
	handler(event);
	assert.equal(event.options.sections.docs, undefined, "Skiff must not invent a docs section it cannot back");
	assert.equal(event.options.customPrompt, SKIFF_PREAMBLE, "The rest of the rewrite still applies");
});

test("a user-owned system prompt keeps precedence and receives the identity instead", () => {
	const handler = load();
	const event = piEvent(renderedPrompt, { customPrompt: "User SYSTEM.md prompt", appendSystemPrompt: "Existing addendum" });
	handler(event);
	assert.equal(event.options.customPrompt, "User SYSTEM.md prompt", "A user SYSTEM.md must never be replaced");
	assert.equal(event.options.sections.tools, undefined, "Skiff must not inject pi's captured sections into a foreign prompt");
	assert.equal(event.options.appendSystemPrompt, `${SKIFF_PREAMBLE}\n\nExisting addendum`);
	handler(event);
	assert.equal(event.options.appendSystemPrompt, `${SKIFF_PREAMBLE}\n\nExisting addendum`, "Identity fallback must not accumulate");
});

test("tool and rule sections follow the live tool set instead of freezing the first run", () => {
	const handler = load();
	const options: any = { toolGuidelines: {}, promptGuidelines: [], sections: {}, appendSystemPrompt: "" };
	let rendered = `<tools>
read: Read file contents
</tools>
<rules>
- Use read instead of cat.
</rules>`;
	const event = () => ({ get systemPrompt() { return rendered; }, systemPromptOptions: options });
	handler(event());
	assert.equal(options.sections.tools, "read: Read file contents");
	// Opening a browser pane activates a tool plus its rules mid-session.
	rendered = `<tools>
read: Read file contents
browser: Drive this chat's browser
</tools>
<rules>
- Use read instead of cat.
- Never run the browser CLI yourself.
</rules>`;
	handler(event());
	assert.match(options.sections.tools, /browser: Drive this chat's browser/);
	assert.match(options.sections.rules, /Never run the browser CLI yourself/);
	// Closing it must remove both again.
	rendered = `<tools>
read: Read file contents
</tools>
<rules>
- Use read instead of cat.
</rules>`;
	handler(event());
	assert.doesNotMatch(options.sections.tools, /browser/);
	assert.doesNotMatch(options.sections.rules, /browser CLI/);
});

test("a failing capture keeps the previously known tool and rule text", () => {
	const handler = load();
	const options: any = { toolGuidelines: {}, promptGuidelines: [], sections: {}, appendSystemPrompt: "" };
	const rendered = `<tools>
read: Read file contents
</tools>
<rules>
- Use read instead of cat.
</rules>`;
	handler({ get systemPrompt() { return rendered; }, systemPromptOptions: options });
	handler({ systemPrompt: "Engine changed its section format", systemPromptOptions: options });
	assert.equal(options.sections.tools, "read: Read file contents", "An unreadable render must not wipe the tool list");
	assert.equal(options.sections.rules, "- Use read instead of cat.");
	assert.equal(options.customPrompt, SKIFF_PREAMBLE);
});

test("rewrites are stable across runs and skip prompts without pi's own sections", () => {
	const handler = load();
	const event = piEvent(renderedPrompt);
	handler(event);
	const first = structuredClone(event.options);
	// Later runs render the replaced sections, so pi's original markers are gone.
	handler(piEvent("<docs>\nSkiff documentation\n</docs>", { customPrompt: SKIFF_PREAMBLE, sections: first.sections }));
	assert.deepEqual(event.options.sections, first.sections);

	const fresh = piEvent("A prompt without pi's sections");
	handler(fresh);
	assert.equal(fresh.options.customPrompt, undefined, "Without a capture, the preamble must be left alone");
	assert.equal(fresh.options.appendSystemPrompt, SKIFF_PREAMBLE, "The identity must still reach the model");
});
