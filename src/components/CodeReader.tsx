import { useTranslation } from "../i18n/react";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Compartment, EditorSelection, EditorState } from "@codemirror/state";
import { drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, highlightSpecialChars, keymap, lineNumbers } from "@codemirror/view";
import { bracketMatching, codeFolding, foldAll, foldedRanges, foldEffect, foldGutter, foldKeymap, forceParsing, syntaxHighlighting, unfoldAll } from "@codemirror/language";
import { standardKeymap } from "@codemirror/commands";
import { getSearchQuery, gotoLine, openSearchPanel, SearchQuery, search, searchKeymap, setSearchQuery } from "@codemirror/search";
import { codeFingerprint, codeLanguageForPath, codeLanguages } from "../workbench/codeLanguages";
import type { CodeReaderMemory } from "../workbench/codeReaderState";
import { codeAccessibility, codeHighlight, codePhrases, codeTheme, readOnlyCode, refreshCodePanelLabels } from "../workbench/codeReaderExtensions";
import { currentLanguage } from "../i18n/core";
import { Button, Popover, Select } from "./ui";
import { CopyButton } from "./CopyButton";
import { Icon } from "./Icon";
import "./code-reader.css";

export const CodeReader = memo(function CodeReader({ content, path, memory, focused, onFocusReading, toolsSlot }: {
	content: string; path: string; memory: CodeReaderMemory; focused: boolean; onFocusReading: () => void; toolsSlot: HTMLElement | null;
}) {
	const { t, i18n } = useTranslation("readers");
	const parent = useRef<HTMLDivElement>(null);
	const viewRef = useRef<EditorView>();
	const toolsButton = useRef<HTMLButtonElement>(null);
	const [toolsOpen, setToolsOpen] = useState(false);
	const languageSlot = useMemo(() => new Compartment(), []);
	const wrapSlot = useMemo(() => new Compartment(), []);
	const themeSlot = useMemo(() => new Compartment(), []);
	const phrasesSlot = useMemo(() => new Compartment(), []);
	const readerLanguage = useRef(currentLanguage());
	readerLanguage.current = currentLanguage();
	const phrases = useMemo(() => codePhrases(() => readerLanguage.current), []);
	const fingerprint = useMemo(() => codeFingerprint(content), [content]);
	const lineCount = useMemo(() => content.split("\n").length, [content]);
	const [languageOverride, setLanguageOverride] = useState(memory.language ?? "");
	const [wrap, setWrap] = useState(memory.wrap ?? false);
	const [hasFolds, setHasFolds] = useState(false);
	const [position, setPosition] = useState({ line: 1, column: 1 });
	const [languageStatus, setLanguageStatus] = useState<"loading" | "ready" | "error">("loading");
	const [retry, setRetry] = useState(0);
	const detected = codeLanguageForPath(path);
	const selected = codeLanguages.find((item) => item.id === (languageOverride || detected)) ?? codeLanguages[0];
	const detectedLabel = detected === "text" ? t("plainText") : codeLanguages.find((item) => item.id === detected)!.label;
	const darkTheme = () => EditorView.theme({}, { dark: document.documentElement.dataset.theme === "dark" });
	useLayoutEffect(() => {
		if (!parent.current) return;
		const unchanged = fingerprint === memory.fingerprint;
		const selection = memory.selection;
		let state = EditorState.create({
			doc: content,
			extensions: [
				readOnlyCode, codeTheme, phrasesSlot.of([phrases, codeAccessibility(currentLanguage())]), syntaxHighlighting(codeHighlight),
				EditorState.tabSize.of(4),
				lineNumbers(), highlightActiveLineGutter(), highlightActiveLine(), highlightSpecialChars(), drawSelection(), bracketMatching(),
				codeFolding(), foldGutter(), search({ top: true }),
				languageSlot.of([]), wrapSlot.of(memory.wrap ? EditorView.lineWrapping : []), themeSlot.of(darkTheme()),
				keymap.of([{ key: "Mod-g", run: gotoLine }, ...searchKeymap, ...foldKeymap, ...standardKeymap]),
				EditorView.updateListener.of((update) => {
					if (update.selectionSet) {
						const head = update.state.selection.main.head;
						const line = update.state.doc.lineAt(head);
						setPosition({ line: line.number, column: head - line.from + 1 });
					}
					setHasFolds(foldedRanges(update.state).size > 0);
				}),
				EditorView.domEventHandlers({
					// Content is not an editable/drop target. Copy and selection remain native.
					beforeinput: (event) => { event.preventDefault(); return true; },
					paste: (event) => { event.preventDefault(); return true; },
					cut: (event) => { event.preventDefault(); return true; },
					drop: (event) => { event.preventDefault(); return true; },
				}),
			],
		});
		const limit = state.doc.length;
		const head = Math.min(selection?.head ?? 0, limit);
		state = state.update({
			selection: EditorSelection.single(Math.min(selection?.anchor ?? 0, limit), head),
			effects: [
				...(unchanged ? memory.folds ?? [] : []).filter((fold) => fold.from >= 0 && fold.from < fold.to && fold.to <= limit).map((fold) => foldEffect.of(fold)),
				...(memory.query ? [setSearchQuery.of(new SearchQuery(memory.query))] : []),
			],
		}).state;
		const line = state.doc.lineAt(head);
		setPosition({ line: line.number, column: head - line.from + 1 });
		setHasFolds(foldedRanges(state).size > 0);
		const view = new EditorView({
			state, parent: parent.current,
			scrollTo: unchanged && memory.scroll ? memory.scroll : memory.topLine ? EditorView.scrollIntoView(state.doc.line(Math.min(memory.topLine, state.doc.lines)).from, { y: "start" }) : undefined,
		});
		viewRef.current = view;
		const saveScroll = () => {
			if (!view.scrollDOM.clientHeight || !view.dom.getClientRects().length) return;
			memory.scroll = view.scrollSnapshot();
			memory.topLine = view.state.doc.lineAt(memory.scroll.value.range.head).number;
		};
		view.scrollDOM.addEventListener("scroll", saveScroll, { passive: true });
		const themeObserver = new MutationObserver(() => { view.dispatch({ effects: themeSlot.reconfigure(darkTheme()) }); view.requestMeasure(); });
		themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-typography"] });
		const keyboard = (event: KeyboardEvent) => {
			if (!view.dom.getClientRects().length || document.querySelector("dialog[open]") || event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.altKey) return;
			if (event.key.toLowerCase() === "f") { event.preventDefault(); openSearchPanel(view); }
			if (event.key.toLowerCase() === "g" && !event.shiftKey) { event.preventDefault(); gotoLine(view); }
		};
		window.addEventListener("keydown", keyboard);
		return () => {
			saveScroll();
			memory.fingerprint = fingerprint;
			memory.selection = { anchor: view.state.selection.main.anchor, head: view.state.selection.main.head };
			memory.folds = [];
			foldedRanges(view.state).between(0, view.state.doc.length, (from, to) => { memory.folds!.push({ from, to }); });
			const query = getSearchQuery(view.state);
			memory.query = { search: query.search, caseSensitive: query.caseSensitive, regexp: query.regexp, wholeWord: query.wholeWord };
			themeObserver.disconnect();
			window.removeEventListener("keydown", keyboard);
			view.scrollDOM.removeEventListener("scroll", saveScroll);
			view.destroy();
			viewRef.current = undefined;
		};
	}, [content, fingerprint, memory, languageSlot, wrapSlot, themeSlot, phrasesSlot, phrases]);
	useLayoutEffect(() => {
		const view = viewRef.current;
		if (!view) return;
		view.dispatch({ effects: phrasesSlot.reconfigure([phrases, codeAccessibility(currentLanguage())]) });
		refreshCodePanelLabels(view);
	}, [i18n.resolvedLanguage, phrasesSlot, phrases]);
	useEffect(() => {
		const view = viewRef.current;
		if (!view) return;
		let active = true;
		setLanguageStatus("loading");
		view.dispatch({ effects: languageSlot.reconfigure([]) });
		void selected.load().then((extension) => {
			if (!active || viewRef.current !== view) return;
			view.dispatch({ effects: languageSlot.reconfigure(extension) });
			setLanguageStatus("ready");
		}).catch(() => { if (active && viewRef.current === view) setLanguageStatus("error"); });
		return () => { active = false; };
	}, [selected, retry, content, memory, languageSlot]);
	const toggleWrap = () => {
		const next = !wrap;
		memory.wrap = next; setWrap(next);
		viewRef.current?.dispatch({ effects: wrapSlot.reconfigure(next ? EditorView.lineWrapping : []) });
	};
	const toggleFolds = () => {
		const view = viewRef.current;
		if (!view) return;
		if (hasFolds) unfoldAll(view);
		else { forceParsing(view, view.state.doc.length, 50); foldAll(view); }
	};
	const runTool = (action: () => void) => { setToolsOpen(false); action(); };
	return <div className="code-reader" data-language={selected.id} data-language-status={languageStatus}>
		{toolsSlot && createPortal(<>
			<Button ref={toolsButton} size="compact" variant="ghost" aria-label={t("codeTools")} title={t("codeTools")} aria-haspopup="dialog" aria-expanded={toolsOpen} onClick={() => setToolsOpen((open) => !open)}><Icon name="sliders" size={14} /></Button>
			{toolsOpen && <Popover anchor={toolsButton} onClose={() => setToolsOpen(false)} className="code-reader-tools" style={{ width: 248 }} aria-label={t("codeTools")}>
				<label className="code-reader-language"><span>{t("codeLanguage")}</span><Select aria-label={t("codeLanguage")} value={languageOverride} onChange={(event) => { memory.language = event.target.value; setLanguageOverride(event.target.value); }}>
					<option value="">{t("auto", { language: detectedLabel })}</option>
					{codeLanguages.map((item) => <option key={item.id} value={item.id}>{item.id === "text" ? t("plainText") : item.label}</option>)}
				</Select></label>
				<div className="code-reader-actions">
					<Button size="compact" variant="ghost" title={t("findCode")} onClick={() => runTool(() => viewRef.current && openSearchPanel(viewRef.current))}>{t("find")}</Button>
					<Button size="compact" variant="ghost" title={t("goToLine")} onClick={() => runTool(() => viewRef.current && gotoLine(viewRef.current))}>{t("jump")}</Button>
					<Button size="compact" variant="ghost" title={t("wrapCode")} aria-pressed={wrap} onClick={toggleWrap}>{t("wrap")}</Button>
					<Button size="compact" variant="ghost" disabled={languageStatus !== "ready" || selected.id === "text"} onClick={toggleFolds}>{hasFolds ? t("unfoldAll") : t("foldAll")}</Button>
					<CopyButton text={content} label={t("copyFile")} />
					<Button size="compact" variant="ghost" aria-pressed={focused} onClick={() => runTool(onFocusReading)}>{focused ? t("exitFocus") : t("focus")}</Button>
				</div>
			</Popover>}
		</>, toolsSlot)}
		{languageStatus === "error" && <div className="code-reader-notice" role="status">{t("highlightFailed")}<Button size="compact" variant="ghost" onClick={() => setRetry((value) => value + 1)}>{t("retryHighlight")}</Button></div>}
		<div className="code-reader-editor source-preview" ref={parent} />
		<div className="code-reader-status"><span>{t("position", position)}</span><span>{t("lines", { count: lineCount })}{languageStatus === "loading" ? t("highlightLoading") : ""}</span></div>
	</div>;
});
