import { message as productMessage } from "../i18n/message";
import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "../rpc/invoke";
import type { PiSessionActions, SessionOwner } from "./usePiSession";
import { useSessionValue } from "./useSessionValue";

export type WebSearchProvider = "tavily" | "exa" | "deepseek" | "custom";

/** One engine row: the secret never leaves Rust, only a trailing hint comes back. */
export interface WebSearchEngine {
	provider: WebSearchProvider;
	/** Key for hosted engines, address for the self-built one. */
	configured: boolean;
	keyHint?: string;
	baseUrl?: string;
}

interface Status {
	agentDir?: string;
	provider?: WebSearchProvider;
	configured: boolean;
	keyHint?: string;
	baseUrl?: string;
	extensionInstalled: boolean;
	enabled: boolean;
	/** Engines that can run right now. */
	configuredProviders?: WebSearchProvider[];
	/** Every engine with its own state, in display order. */
	engines?: WebSearchEngine[];
}

/** Answer of one live key check, which is per engine and never switches it. */
interface Validation {
	provider: WebSearchProvider;
	ok: boolean;
	message: string;
}

/** What a row needs before it can run; hosted engines a key, the self-built one
 * an address. A saved key is only replaced when the form actually reveals it. */
export interface WebSearchCredential {
	provider: WebSearchProvider;
	/** `undefined` keeps whatever is stored, which is what editing only an address expects. */
	apiKey?: string;
	baseUrl?: string;
}

export interface WebSearchControls {
	/** pi actually loaded the Skiff extension, so `/web` exists. */
	available: boolean;
	/** Engine in use; credentials are stored per engine in Rust. */
	provider: WebSearchProvider;
	/** Every engine and whether it can run; settings renders one row each. */
	engines: WebSearchEngine[];
	/** The active engine can run. */
	configured: boolean;
	extensionInstalled: boolean;
	/** Also governs `read_url`, which has no switch of its own. */
	enabled: boolean;
	/** Last live check per engine; re-saving an engine drops its own result. */
	validations: Partial<Record<WebSearchProvider, Validation>>;
	/** Engine currently being saved or checked. */
	validating?: WebSearchProvider;
	statusLoaded: boolean;
	busy: boolean;
	error?: string;
	toggle: (next: boolean) => Promise<void>;
	select: (provider: WebSearchProvider) => Promise<void>;
	/** Stores one engine's credential and makes it the active engine. */
	save: (credential: WebSearchCredential) => Promise<void>;
	clear: (provider: WebSearchProvider) => Promise<void>;
	install: () => Promise<void>;
	refresh: () => Promise<void>;
	/** Live key check; costs engine credits, so call it only after a save or by request. */
	verify: (provider: WebSearchProvider) => Promise<void>;
}

/**
 * Keeps local configuration, per-engine health, and the live pi command list in
 * one place so the composer and settings dialog always show the same state.
 */
export function useWebSearch(actions: PiSessionActions, connected: boolean, reconnect: () => void, owner: SessionOwner, isCurrent: () => boolean): WebSearchControls {
	const [available, setAvailable] = useSessionValue(owner, isCurrent, () => false);
	const [status, setStatus] = useState<Status>();
	const [validations, setValidations] = useState<Partial<Record<WebSearchProvider, Validation>>>({});
	const [validating, setValidating] = useState<WebSearchProvider>();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string>();
	const statusRequest = useRef(0);

	/** An engine's check result goes away as soon as its credential changes. */
	const dropValidation = useCallback((provider: WebSearchProvider) => {
		setValidations((current) => {
			if (!(provider in current)) return current;
			const next = { ...current };
			delete next[provider];
			return next;
		});
	}, []);

	/**
	 * Reads the stored configuration only. Never calls a search engine: a live
	 * check costs credits, so it is reserved for saving or an explicit request.
	 */
	const refresh = useCallback(async () => {
		const requestId = ++statusRequest.current;
		setError(undefined);
		try {
			const next = await invoke<Status>("get_web_search_status");
			if (requestId !== statusRequest.current) return;
			setStatus(next);
		} catch (e) {
			if (requestId === statusRequest.current) setError(String(e));
		}
	}, []);

	/** Live check of one engine; costs credits, so only on save or by request. */
	const verify = useCallback(async (provider: WebSearchProvider) => {
		setValidating(provider);
		setError(undefined);
		try {
			const next = await invoke<Validation>("validate_web_search", { provider });
			setValidations((current) => ({ ...current, [provider]: next }));
		} catch (e) {
			setValidations((current) => ({ ...current, [provider]: { provider, ok: false, message: String(e) } }));
		} finally {
			setValidating(undefined);
		}
	}, []);

	useEffect(() => {
		if (!connected) {
			setAvailable(false);
			return;
		}
		let cancelled = false;
		void actions
			.getCommands()
			.then((commands) => {
				if (!cancelled) setAvailable(commands.some((command) => command.source === "extension" && command.name === "web"));
			})
			.catch(() => { if (!cancelled) setAvailable(false); });
		return () => { cancelled = true; };
	}, [actions, connected, setAvailable]);

	useEffect(() => { void refresh(); }, [refresh]);

	const toggle = useCallback(async (next: boolean) => {
		if (!isCurrent() || !connected) return;
		if (!available) {
			setError(productMessage("runtimeContent:thisChatHasNotLoadedTheWebSearch"));
			return;
		}
		// A failed check disables the switch visually, so an explicit error explains why.
		const checked = validations[status?.provider ?? "tavily"];
		if (next && checked && !checked.ok) {
			setError(checked.message);
			return;
		}
		setBusy(true);
		setError(undefined);
		try {
			await actions.setWebSearch(next);
			setStatus((current) => (current ? { ...current, enabled: next } : current));
		} catch (e) {
			setError(String(e));
		} finally {
			setBusy(false);
		}
	}, [actions, available, connected, isCurrent, status, validations, setBusy, setError]);

	const select = useCallback(async (provider: WebSearchProvider) => {
		if (!isCurrent() || provider === status?.provider) return;
		setBusy(true);
		setError(undefined);
		try {
			await invoke("set_web_search_provider", { provider });
			await refresh();
		} catch (e) {
			setError(String(e));
		} finally {
			setBusy(false);
		}
	}, [status, refresh, isCurrent, setBusy, setError]);

	const save = useCallback(async (credential: WebSearchCredential) => {
		if (!isCurrent()) return;
		setBusy(true);
		setError(undefined);
		try {
			await invoke("save_web_search_key", { provider: credential.provider, apiKey: credential.apiKey, baseUrl: credential.baseUrl ?? null });
			dropValidation(credential.provider);
			await refresh();
			// Saving is the one entry that checks automatically: a wrong key is worth
			// knowing about, and the check costs a single request.
			await verify(credential.provider);
		} finally {
			setBusy(false);
		}
	}, [refresh, verify, dropValidation, isCurrent, setBusy, setError]);

	const clear = useCallback(async (provider: WebSearchProvider) => {
		if (!isCurrent()) return;
		setBusy(true);
		setError(undefined);
		try {
			await invoke("clear_web_search_key", { provider });
			dropValidation(provider);
			await refresh();
		} catch (e) {
			setError(String(e));
		} finally {
			setBusy(false);
		}
	}, [refresh, dropValidation, isCurrent, setBusy, setError]);

	const install = useCallback(async () => {
		if (!isCurrent()) return;
		setBusy(true);
		setError(undefined);
		try {
			const changed = await invoke<boolean>("install_web_search_extension");
			if (!isCurrent()) return;
			if (changed || !available) reconnect();
			await refresh();
		} catch (e) {
			setError(String(e));
		} finally {
			setBusy(false);
		}
	}, [available, reconnect, refresh, isCurrent, setBusy, setError]);

	const provider = status?.provider ?? "tavily";
	return {
		available,
		provider,
		engines: status?.engines ?? [],
		configured: status?.configured ?? false,
		extensionInstalled: status?.extensionInstalled ?? false,
		enabled: status?.enabled ?? false,
		validations,
		validating,
		statusLoaded: status !== undefined,
		busy,
		error,
		toggle,
		select,
		save,
		clear,
		install,
		refresh,
		verify,
	};
}
