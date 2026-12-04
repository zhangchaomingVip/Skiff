import type { EditorView } from "@codemirror/view";

/** Small per-file UI state; no EditorView, full document or parser tree is retained. */
export interface CodeReaderMemory {
	fingerprint?: string;
	language?: string;
	wrap?: boolean;
	selection?: { anchor: number; head: number };
	folds?: { from: number; to: number }[];
	scroll?: ReturnType<EditorView["scrollSnapshot"]>;
	topLine?: number;
	query?: { search: string; caseSensitive: boolean; regexp: boolean; wholeWord: boolean };
}
