export type TranslationShape<T> = { [K in keyof T]: T[K] extends string ? string : TranslationShape<T[K]> } & {
	// Chinese uses _other; English adds _one. Resource checks enforce CLDR completeness.
	[K in keyof T as K extends `${infer Key}_other` ? `${Key}_${"zero" | "one" | "two" | "few" | "many"}` : never]?: string;
};
