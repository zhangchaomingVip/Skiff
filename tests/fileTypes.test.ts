import assert from "node:assert/strict";
import test from "node:test";
import { fileTypeForPath } from "../src/workbench/fileTypes";

test("file icons recognise common extensions case-insensitively and use the last suffix", () => {
	const cases = {
		"README.md": "markdown",
		"src/main.PY": "python",
		"vite.config.mts": "typescript",
		"package.json": "json",
		"pnpm-lock.yaml": "yaml",
		"index.html": "html",
		"tailwind.config.css": "css",
		"scripts/set_proxy.sh": "shell",
		"Greeter.java": "java",
		"src/lib.rs": "rust",
		"main.go": "go",
		"query.sql": "sql",
		"diagram.SVG": "image",
	} as const;
	for (const [path, type] of Object.entries(cases)) assert.equal(fileTypeForPath(path), type, path);
});

test("file icons handle extensionless names, configuration files and generic fallbacks", () => {
	assert.equal(fileTypeForPath("dev.Dockerfile"), "docker");
	assert.equal(fileTypeForPath("Containerfile"), "docker");
	assert.equal(fileTypeForPath("nginx.conf"), "config");
	assert.equal(fileTypeForPath("eslint.config.mjs"), "config");
	assert.equal(fileTypeForPath("env.development.gateway.example"), "config");
	assert.equal(fileTypeForPath(".env.development"), "config");
	assert.equal(fileTypeForPath(".gitignore"), "config");
	assert.equal(fileTypeForPath("LICENSE"), "text");
	assert.equal(fileTypeForPath("README"), "text");
	assert.equal(fileTypeForPath("notes.unknown"), "file");
	assert.equal(fileTypeForPath("Makefile"), "file");
	assert.equal(fileTypeForPath("C:\\project\\src\\component.tsx"), "typescript");
});
