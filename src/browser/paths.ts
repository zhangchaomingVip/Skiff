// Presentation rules for the agent-browser CLI path shown in settings. Kept free of
// native imports so they can be unit-tested without the Tauri bridge.

/**
 * The resolver canonicalises through Windows, which hands back the `\\?\` long-path
 * prefix (and `\\?\UNC\` for network shares). That prefix is an implementation
 * detail, so it never reaches the screen or the clipboard.
 */
export function displayPath(path: string): string {
	if (/^\\\\\?\\UNC\\/i.test(path)) return `\\\\${path.slice(8)}`;
	return path.replace(/^\\\\\?\\/, "");
}

/**
 * Splits a path so the middle can collapse: the directory part takes the ellipsis
 * and the file name stays readable, which is the part that identifies the binary.
 */
export function splitPath(path: string): { head: string; tail: string } {
	const cut = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/"));
	return cut < 0 ? { head: "", tail: path } : { head: path.slice(0, cut + 1), tail: path.slice(cut + 1) };
}

/** A custom CLI path is optional, but when given it has to be absolute for the resolver. */
export function pathProblem(value: string): "absolutePathRequired" | undefined {
	const path = value.trim();
	if (!path) return undefined;
	return /^[A-Za-z]:[\\/]/.test(path) || path.startsWith("\\\\") || path.startsWith("/")
		? undefined
		: "absolutePathRequired";
}
