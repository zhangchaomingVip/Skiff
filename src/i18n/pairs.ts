/** Keep paired catalog entries type-safe, including literal interpolation parameters. */
export function translationColumn<T extends Record<string, readonly [string, string]>, I extends 0 | 1>(entries: T, index: I): { [K in keyof T]: T[K][I] } {
	return Object.fromEntries(Object.entries(entries).map(([key, values]) => [key, values[index]])) as { [K in keyof T]: T[K][I] };
}
