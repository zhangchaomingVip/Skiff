import { useCallback, useEffect, useRef, useState } from "react";
import type { ComponentProps } from "react";
import { createPortal } from "react-dom";
import { darkThemeColors, setDarkThemeColor, setThemeColor, setThemePreference, setThemeStars, themeColors, useDarkThemeColor, useThemeColor, useResolvedTheme, useThemePreference, useThemeStars } from "../theme";
import { SessionStatistics, type SessionStatisticsProps } from "./SessionStatistics";
import { ArchivedSessions } from "./ArchivedSessions";
import { Icon } from "./Icon";
import { PromptSettings } from "./PromptSettings";
import { TitleModelSettings } from "./TitleModelSettings";
import { ProvidersSettingsContent, type ProvidersSettingsProps } from "./ProvidersSettings";
import { Button, Dialog, SegmentedControl } from "./ui";
import { settingsCategories, settingsSectionFor, type SettingsCategory, type SettingsDeferred, type SettingsRestrictions } from "./settingsNavigation";
import type { SettingsEditorHandle } from "./settingsEditor";
import type { WebSearchControls } from "../chat/webSearch";
import { WebSearchSettings } from "./WebSearchSettings";
import { FontSettings } from "./FontSettings";
import { LanguageSettings } from "./LanguageSettings";
import { useTranslation } from "../i18n/react";
import { BrowserSettings } from "./BrowserSettings";
import { ImageGenerationSettings } from "./ImageGenerationSettings";
import { VideoGenerationSettings } from "./VideoGenerationSettings";
import { HarnessSettings } from "./HarnessSettings";
import { AboutSettings } from "./AboutSettings";
import type { GenerationStudio } from "../workbench/useGenerationStudio";

export function SettingsWorkspace({ initialCategory, restrictions, deferred, prompt, providers, archives, statistics, search, images, videos, onRetryModels, onBrowserSaved, onClose, onCategoryChange }: {
	initialCategory: SettingsCategory;
	restrictions: SettingsRestrictions;
	deferred: SettingsDeferred;
	prompt: ComponentProps<typeof PromptSettings>;
	providers: Omit<ProvidersSettingsProps, "onLockChange" | "focusLocation">;
	archives: ComponentProps<typeof ArchivedSessions>;
	statistics: SessionStatisticsProps;
	search: WebSearchControls;
	images: GenerationStudio["images"];
	videos: GenerationStudio["videos"];
	onRetryModels: () => void;
	onBrowserSaved: () => void;
	onClose: () => void;
	/** Lets the shell reopen preferences on the tab the user left. */
	onCategoryChange?: (category: SettingsCategory) => void;
}) {
	const { t } = useTranslation(["settings", "common"]);
	const [category, setCategoryRaw] = useState(initialCategory);
	const [navigationHost, setNavigationHost] = useState<HTMLElement | null>(null);
	const [narrow, setNarrow] = useState(() => window.innerWidth <= 760);
	useEffect(() => {
		const query = window.matchMedia("(max-width: 760px)");
		// Narrow layouts drop the settings sidebar, so the navigation falls back
		// into the workspace and the stale portal host must be released.
		const update = () => { setNarrow(query.matches); setNavigationHost(document.getElementById("settings-sidebar-navigation")); };
		update();
		query.addEventListener("change", update);
		return () => query.removeEventListener("change", update);
	}, []);
	useEffect(() => { onCategoryChange?.(category); }, [category, onCategoryChange]);
	const [{ locked, pending }, setInteraction] = useState({ locked: false, pending: false });
	const setCategory = useCallback((next: SettingsCategory) => { setInteraction({ locked: false, pending: false }); setCategoryRaw(next); }, []);
	const updateInteraction = useCallback((locked: boolean, pending: boolean) => setInteraction({ locked, pending }), []);
	const editor = useRef<SettingsEditorHandle>(null);
	const [switchTarget, setSwitchTarget] = useState<SettingsCategory>();
	const switchCancel = useRef<HTMLButtonElement>(null);
	const navigationLocked = pending || (locked && editor.current?.dirty === undefined);
	const switchCategory = (next: SettingsCategory) => {
		if (next === category || navigationLocked || restrictions[next]) return;
		if (editor.current?.dirty) setSwitchTarget(next);
		else setCategory(next);
	};
	const theme = useThemePreference();
	const themeColor = useThemeColor();
	const darkThemeColor = useDarkThemeColor();
	const themeStars = useThemeStars();
	const darkActive = useResolvedTheme() === "dark";
	const close = () => { if (!editor.current?.pending) onClose(); };
	const escape = () => { if (editor.current?.pending) return; if (editor.current?.editing) editor.current.back(); else close(); };
	const escapeRef = useRef(escape);
	escapeRef.current = escape;
	// Settings replaces the workspace instead of living in a <dialog>, so the
	// global Escape and the return focus that the dialog used to provide are
	// handled here. Nested dialogs get the key first and close themselves.
	useEffect(() => {
		const parts = () => [...document.querySelectorAll<HTMLElement>(".settings-workspace, .settings-nav")];
		const tabbable = () => parts().flatMap((part) => [...part.querySelectorAll<HTMLElement>('a[href], summary, button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')]).filter((element) => element.getClientRects().length > 0);
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.defaultPrevented || document.querySelector("dialog[open]")) return;
			if (event.key === "Escape") { event.preventDefault(); escapeRef.current(); return; }
			// Settings is not a modal dialog any more, so keep Tab inside the
			// navigation and the content the same way the dialog used to.
			if (event.key !== "Tab") return;
			const items = tabbable();
			if (!items.length) return;
			const active = document.activeElement;
			if (!parts().some((part) => part.contains(active))) { event.preventDefault(); (event.shiftKey ? items[items.length - 1] : items[0]).focus(); return; }
			if (event.shiftKey && active === items[0]) { event.preventDefault(); items[items.length - 1].focus(); }
			else if (!event.shiftKey && active === items[items.length - 1]) { event.preventDefault(); items[0].focus(); }
		};
		window.addEventListener("keydown", onKeyDown);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
			queueMicrotask(() => document.querySelector<HTMLElement>(".settings-trigger")?.focus());
		};
	}, []);
	const noteLabel = (id: string) => { const item = settingsCategories.find((item) => item.id === id); return item ? t(item.labelKey) : id; };
	const section = settingsSectionFor(category);
	const connectionUsage = Object.fromEntries(providers.relays.map((relay) => [relay.id, [
		...(images.config?.services.filter((service) => service.relayId === relay.id).map((service) => t("imageService", { name: service.name })) ?? []),
		...(videos.config?.services.filter((service) => service.relayId === relay.id).map((service) => t("videoService", { name: service.name })) ?? []),
	]]));
	const navigation = <nav className="settings-nav" aria-label={t("navigation")}><Button className="settings-back" variant="ghost" onClick={close} disabled={pending}><Icon name="arrowLeft" size={16} />{t("back")}</Button><h1 className="settings-nav-title" id="settings-title">{t("common:settings")}</h1>{([
				["general", ["appearance", "chat"]],
				["capabilities", ["harness", "providers", "websearch", "images"]],
				["data", ["statistics", "archives"]],
				// An untitled trailing group: one entry needs no heading of its own.
				["", ["about"]],
			] as const).map(([group, ids]) => <div className="settings-nav-group" key={group}>{group && <span>{t(`groups.${group}`)}</span>}{settingsCategories.filter(({ id }) => (ids as readonly string[]).includes(id)).map(({ id, labelKey, icon }) => {
				const parent = settingsSectionFor(id);
				const active = category === id || !!parent && parent === section;
				const destination = active ? category : parent?.categories.find((child) => !restrictions[child]) ?? id;
				return <Button key={id} variant="ghost" aria-pressed={active} disabled={navigationLocked || !!restrictions[destination]} title={navigationLocked ? t("locked") : restrictions[destination]} onClick={() => switchCategory(destination)}><Icon name={icon} size={16} />{t(parent?.labelKey ?? labelKey)}</Button>;
			})}</div>)}
			</nav>;
	return <div className="settings-workspace" aria-labelledby="settings-title" onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); escape(); } }}>
		{navigationHost ? createPortal(navigation, navigationHost) : narrow ? navigation : null}
		<div className="settings-layout">

			<div className={`settings-content${section ? " settings-with-subpages" : ""}`}>
				{section && <header className="settings-section-header">
					<h2>{t(section.labelKey)}</h2>
					<div className="ui-segmented settings-subpages" role="group" aria-label={t(section.labelKey)}>
						{section.categories.map((id) => <Button key={id} variant="ghost" size="compact" aria-pressed={category === id} disabled={navigationLocked || !!restrictions[id]} title={restrictions[id]} onClick={() => switchCategory(id)}>{noteLabel(id)}</Button>)}
					</div>
				</header>}
				{category === "statistics" && <SessionStatistics {...statistics} />}
				{category === "images" && <ImageGenerationSettings images={images} relays={providers.relays} ref={editor} onLockChange={updateInteraction} />}
				{category === "videos" && <VideoGenerationSettings videos={videos} relays={providers.relays} ref={editor} onLockChange={updateInteraction} />}
				{category === "appearance" && <section className="settings-page settings-appearance" aria-labelledby="appearance-title"><h2 id="appearance-title">{t("categories.appearance")}</h2>
					<LanguageSettings />
					<div className="settings-group">
						<div className="settings-row">
							<div className="settings-row-text"><span className="settings-row-title">{t("appearance.theme")}</span></div>
							<SegmentedControl label={t("appearance.appTheme")} value={theme} onChange={(value) => setThemePreference(value)} options={[{ value: "system", label: t("appearance.system") }, { value: "light", label: t("appearance.light") }, { value: "dark", label: t("appearance.dark") }]} />
						</div>
						<div className="settings-row is-stacked">
							<div className="settings-row-text"><span className="settings-row-title">{t("appearance.color")}</span></div>
							<div className="settings-swatches" role="group" aria-label={t("appearance.lightColors")}>{themeColors.map(({ value }) => <Button key={value} variant="setting" className="settings-theme-color" data-theme-color-option={value} aria-pressed={themeColor === value} onClick={() => setThemeColor(value)}>
								<span className="settings-swatch-art" aria-hidden="true">{themeColor === value && <span className="settings-swatch-check"><Icon name="check" size={12} /></span>}</span><span className="settings-swatch-label">{t(`appearance.colors.${value}`)}</span>
							</Button>)}</div>
						</div>
					</div>
					{/* The stars belong to the dark backdrop, so both live in one card. */}
					<div className="settings-group">
						<div className="settings-row is-stacked">
							<div className="settings-row-text"><span className="settings-row-title">{t("appearance.darkBackground")}</span>{!darkActive && <span className="settings-row-hint">{t("appearance.darkOnly")}</span>}</div>
							<div className="settings-swatches" role="group" aria-label={t("appearance.darkBackground")}>{darkThemeColors.map(({ value }) => <Button key={value} variant="setting" className="settings-theme-color" data-dark-theme-color-option={value} aria-pressed={darkThemeColor === value} onClick={() => setDarkThemeColor(value)}>
								<span className="settings-swatch-art" aria-hidden="true">{darkThemeColor === value && <span className="settings-swatch-check"><Icon name="check" size={12} /></span>}</span><span className="settings-swatch-label">{t(`appearance.colors.${value}`)}</span>
							</Button>)}</div>
						</div>
						<div className="settings-row">
							<div className="settings-row-text"><label className="settings-row-title" htmlFor="settings-theme-stars">{t("appearance.stars")}</label></div>
							<label className="switch"><input id="settings-theme-stars" type="checkbox" checked={themeStars} onChange={(event) => setThemeStars(event.target.checked)} /><span className="slider" /></label>
						</div>
					</div>
					<FontSettings />
				</section>}
				{category === "websearch" && <section className="settings-page web-browser-settings" aria-labelledby="web-browser-title"><h2 id="web-browser-title">{t("categories.websearch")}</h2><WebSearchSettings search={search} /><fieldset className="settings-config" disabled={!!restrictions.websearch}><BrowserSettings onSaved={onBrowserSaved} /></fieldset></section>}
				{category === "chat" && <section className="settings-page" aria-labelledby="chat-settings-title"><h2 id="chat-settings-title">{t("categories.chat")}</h2><p className="muted">{t("piOnly")}</p><PromptSettings {...prompt} /><TitleModelSettings onManage={() => setCategory("providers")} /></section>}
				{category === "harness" && <HarnessSettings ref={editor} onLockChange={updateInteraction} onManageProviders={() => switchCategory("providers")} />}
				{category === "providers" && <><fieldset className="settings-config" disabled={!!restrictions.providers}><ProvidersSettingsContent {...providers} connectionUsage={connectionUsage} ref={editor} onLockChange={updateInteraction} /></fieldset>{providers.configError && !locked && <Button disabled={!!restrictions.providers} onClick={onRetryModels}>{t("reload")}</Button>}</>}
				{category === "about" && <AboutSettings />}
				{category === "archives" && <section className="settings-page" aria-labelledby="archives-title"><h2 id="archives-title">{t("categories.archives")}</h2><ArchivedSessions {...archives} busy={archives.busy || !!restrictions.archives} /></section>}
				{Object.entries(restrictions).map(([id, reason]) => reason && <p className="settings-restriction" key={id}>{t("common:note", { label: noteLabel(id), message: reason })}</p>)}
				{Object.entries(deferred).map(([id, reason]) => reason && !(restrictions as Record<string, string | undefined>)[id] && <p className="settings-deferred" key={id}>{t("common:note", { label: noteLabel(id), message: reason })}</p>)}
			</div>
		</div>
		{switchTarget && <Dialog className="project-dialog" aria-labelledby="settings-discard-title" initialFocus={switchCancel} onClose={() => setSwitchTarget(undefined)}>
			<div className="dialog-heading"><h2 id="settings-discard-title">{t("discardTitle")}</h2></div>
			<p>{t("discardDescription")}</p>
			<div className="dialog-actions">
				<Button ref={switchCancel} variant="secondary" onClick={() => setSwitchTarget(undefined)}>{t("keepEditing")}</Button>
				<Button variant="primary" onClick={() => { setCategory(switchTarget); setSwitchTarget(undefined); }}>{t("discard")}</Button>
			</div>
		</Dialog>}
	</div>;
}

