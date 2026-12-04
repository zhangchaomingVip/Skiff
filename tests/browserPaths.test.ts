import test from "node:test";
import assert from "node:assert/strict";
import { displayPath, pathProblem, splitPath } from "../src/browser/paths";

test("the Windows long-path prefix never reaches the screen or the clipboard", () => {
	assert.equal(displayPath("\\\\?\\C:\\Users\\me\\AppData\\Roaming\\npm\\node_modules\\agent-browser\\bin\\agent-browser-win32-x64.exe"), "C:\\Users\\me\\AppData\\Roaming\\npm\\node_modules\\agent-browser\\bin\\agent-browser-win32-x64.exe");
	assert.equal(displayPath("\\\\?\\UNC\\build\\tools\\agent-browser.exe"), "\\\\build\\tools\\agent-browser.exe");
	assert.equal(displayPath("C:/mock/agent-browser.exe"), "C:/mock/agent-browser.exe");
});

test("a path splits so the file name survives the collapsed middle", () => {
	assert.deepEqual(splitPath("C:\\Tools\\agent-browser.exe"), { head: "C:\\Tools\\", tail: "agent-browser.exe" });
	assert.deepEqual(splitPath("/usr/local/bin/agent-browser"), { head: "/usr/local/bin/", tail: "agent-browser" });
	assert.deepEqual(splitPath("agent-browser"), { head: "", tail: "agent-browser" });
});

test("an override has to be absolute, and an empty field stays automatic", () => {
	assert.equal(pathProblem(""), undefined);
	assert.equal(pathProblem("   "), undefined);
	assert.equal(pathProblem("C:\\Tools\\agent-browser.exe"), undefined);
	assert.equal(pathProblem("D:/tools/agent-browser.exe"), undefined);
	assert.equal(pathProblem("\\\\build\\tools\\agent-browser.exe"), undefined);
	assert.equal(pathProblem("/usr/local/bin/agent-browser"), undefined);
	assert.equal(pathProblem("tools\\agent-browser.exe"), "absolutePathRequired");
	assert.equal(pathProblem(".\\agent-browser.exe"), "absolutePathRequired");
});
