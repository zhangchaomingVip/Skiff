/** Validate logical messages; languages may use different CLDR plural suffixes. */
export function validateTranslations(source: unknown, target: unknown): string[] {
	const errors: string[] = [];
	const collect = (input: unknown, label: string, locale: string) => {
		const messages = new Map<string, Set<string>>();
		const plurals = new Map<string, Set<string>>();
		const visit = (value: unknown, path: string) => {
			if (value && typeof value === "object" && !Array.isArray(value)) {
				for (const [key, child] of Object.entries(value)) visit(child, path ? `${path}.${key}` : key);
				return;
			}
			if (typeof value !== "string" || !value.trim()) { errors.push(`${label}:${path}: empty or invalid translation`); return; }
			const key = path.replace(/_(zero|one|two|few|many|other)$/, "");
			if (key !== path) {
				const forms = plurals.get(key) ?? new Set<string>();
				forms.add(path.slice(key.length + 1));
				plurals.set(key, forms);
			}
			const params = new Set([...value.matchAll(/{{\s*-?\s*([\w.]+)(?:,[^}]+)?\s*}}/g)].map((match) => match[1]));
			const previous = messages.get(key);
			if (previous && [...new Set([...params, ...previous])].some((param) => params.has(param) !== previous.has(param))) errors.push(`${label}:${path}: plural interpolation mismatch`);
			messages.set(key, params);
		};
		visit(input, "");
		for (const [key, forms] of plurals) {
			for (const category of new Intl.PluralRules(locale).resolvedOptions().pluralCategories) {
				if (!forms.has(category)) errors.push(`${label}:${key}: missing plural form ${category}`);
			}
		}
		return messages;
	};
	const left = collect(source, "source", "zh-CN"), right = collect(target, "target", "en");
	for (const key of new Set([...left.keys(), ...right.keys()])) {
		const a = left.get(key), b = right.get(key);
		if (!a || !b) { errors.push(`${key}: ${a ? "missing" : "unexpected"} translation`); continue; }
		if ([...new Set([...a, ...b])].some((param) => a.has(param) !== b.has(param))) errors.push(`${key}: interpolation mismatch`);
	}
	return errors;
}
