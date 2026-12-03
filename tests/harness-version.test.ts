import test from "node:test";
import assert from "node:assert/strict";
import { displayHarnessVersion, newerHarnessVersion } from "../src/chat/harnessVersion.ts";

test("CLI version labels omit branding and keep prerelease identifiers", () => {
	assert.equal(displayHarnessVersion("2.1.333 (Claude Code)"), "2.1.333");
	assert.equal(displayHarnessVersion("codex-cli 0.172.0"), "0.172.0");
	assert.equal(displayHarnessVersion("pi v1.5.0"), "1.5.0");
	assert.equal(displayHarnessVersion("codex 0.173.0-alpha.2+build.3"), "0.173.0-alpha.2+build.3");
});

test("update hints compare numeric releases without suggesting downgrades", () => {
	assert.equal(newerHarnessVersion("2.1.333 (Claude Code)", "2.1.334"), "2.1.334");
	assert.equal(newerHarnessVersion("codex-cli 0.99.0", "0.100.0"), "0.100.0");
	assert.equal(newerHarnessVersion("1.5.0", "1.5.0"), undefined);
	assert.equal(newerHarnessVersion("2.0.0", "1.99.99"), undefined);
	assert.equal(newerHarnessVersion("0.173.0-alpha.2", "0.173.0"), "0.173.0");
	assert.equal(newerHarnessVersion("0.174.0-alpha.2", "0.173.0"), undefined);
	assert.equal(newerHarnessVersion("1.5.0+build.9", "1.5.0"), undefined);
	assert.equal(newerHarnessVersion("unknown", "1.5.0"), undefined);
	for (const latest of [undefined, "", "oops", "1.6.0-beta.1", "1.6.0 untrusted"]) {
		assert.equal(newerHarnessVersion("1.5.0", latest), undefined);
	}
});
