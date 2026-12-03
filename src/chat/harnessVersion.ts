/** Keep CLI branding out of the version column while preserving prerelease tags. */
export function displayHarnessVersion(value: string): string {
	return value.replace(/^(?:codex(?:-cli)?|pi)\s+v?/i, "").replace(/\s*\(Claude Code\)\s*$/i, "").trim();
}

/** The registry's latest channel is a stable release; never suggest a downgrade. */
export function newerHarnessVersion(installed: string, latest?: string): string | undefined {
	if (!latest || !/^\d+\.\d+\.\d+$/.test(latest)) return undefined;
	const current = displayHarnessVersion(installed).match(/^v?(\d+)\.(\d+)\.(\d+)(-[\da-z.-]+)?(?:\+[\da-z.-]+)?(?:\s.*)?$/i);
	if (!current) return undefined;
	const next = latest.split(".").map(Number);
	for (let index = 0; index < 3; index++) {
		const part = Number(current[index + 1]);
		if (next[index] !== part) return next[index] > part ? latest : undefined;
	}
	return current[4] ? latest : undefined;
}
