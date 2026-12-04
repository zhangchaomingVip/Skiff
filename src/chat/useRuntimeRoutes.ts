import { message as productMessage } from "../i18n/message";
import { useCallback, useEffect, useMemo, useRef } from "react";
import type { usePiSession } from "./usePiSession";
import type { Conversation } from "./workspace";
import type { ProvidersConfig } from "./useProviders";
import { useSessionValue } from "./useSessionValue";
import { modelsFromOffers, resolveSelection, type RuntimeOffer } from "./modelOffers";
import type { ModelInfo } from "./types";

/** Exact provider/model reconciliation. Legacy route IDs only resolve migration aliases. */
export function useRuntimeRoutes(session: ReturnType<typeof usePiSession>, chat: Conversation, offers: readonly RuntimeOffer[], configuration: { config?: ProvidersConfig; ready: boolean; deferReload?: boolean }, updateChat: (id: string, patch: Partial<Conversation>) => void) {
	const { state, actions, owner, isCurrent } = session;
	const [notice, setNotice] = useSessionValue<string | undefined>(owner, isCurrent, () => undefined);
	const applied = useRef<ProvidersConfig>();
	const requested = chat.selectedModel;
	const resolved = resolveSelection(requested, [...offers]);
	const model = useMemo(() => resolved.offer ? modelsFromOffers([resolved.offer])[0] : undefined, [resolved.offer]);
	const relay = configuration.config?.relays.find((item) => item.id === requested?.provider.replace(/^skiff-relay-/, "") || item.models?.some((entry) => entry.modelId === requested?.id && entry.legacyProviderKeys?.includes(requested?.provider ?? "")));
	const entry = relay?.models?.find((item) => item.modelId === (requested?.modelId ?? requested?.id));
	const blocked = !configuration.ready ? productMessage("runtimeContent:loadingModelConfiguration") : !configuration.config ? productMessage("runtimeContent:modelConfigurationFailedToLoadReloadTheConfiguration") : !requested ? productMessage("runtimeContent:selectAProviderAndModelFirst") : !model ? !relay ? productMessage("runtimeContent:theSelectedProviderOrModelWasDeletedSelect") : !relay.enabled ? productMessage("runtimeContent:theProviderIsDisabledEnableItOrSelect") : entry && !entry.enabled ? productMessage("runtimeContent:theModelIsDisabledEnableItOrSelect") : productMessage("runtimeContent:theSelectedModelIsUnavailableCheckItsConfiguration") : state.model?.provider !== model.provider || state.model.id !== model.id ? productMessage("runtimeContent:theModelIsNotReadySelectItAgain") : undefined;
	useEffect(() => {
		// Save settings immediately, but coalesce pi restarts until the dialog
		// closes. Reconnecting here would lock and reflow the settings being used.
		if (configuration.deferReload) return;
		if (!model || session.pending || state.isStreaming || state.activeRun || !configuration.config || applied.current === configuration.config || (!session.connected && session.phase !== "error")) return;
		applied.current = configuration.config;
		if (requested && (requested.provider !== model.provider || requested.routeId || requested.offerId)) updateChat(chat.id, { selectedModel: { provider: model.provider, id: model.id, modelId: model.id } });
		if (!session.connected || session.loadedConfig !== configuration.config) session.reconnect(model);
		else if (state.model?.provider !== model.provider || state.model.id !== model.id) void actions.setModel(model);
	}, [configuration.config, configuration.deferReload, session.connected, session.phase, session.pending, state.isStreaming, state.activeRun, state.model, model?.provider, model?.id]);
	const selectModel = useCallback(async (selected: ModelInfo) => {
		const offer = resolveSelection(selected, [...offers]).offer;
		if (!offer || !isCurrent() || !configuration.ready || !configuration.config) return false;
		const next = modelsFromOffers([offer])[0];
		if (!session.connected) {
			if (session.loading || session.pending || state.isStreaming || state.activeRun) return false;
			updateChat(chat.id, { selectedModel: { provider: next.provider, id: next.id, modelId: next.id } });
			setNotice(undefined);
			session.reconnect(next);
			return true;
		}
		const ok = await actions.setModel(next);
		if (ok && isCurrent()) {
			updateChat(chat.id, { selectedModel: { provider: next.provider, id: next.id, modelId: next.id } });
			setNotice(undefined);
		}
		return ok && isCurrent();
	}, [actions, offers, configuration.ready, configuration.config, isCurrent, chat.id, updateChat, session.connected, session.loading, session.pending, session.reconnect, state.isStreaming, state.activeRun]);
	const prompt = useCallback<typeof actions.prompt>(async (text, images, delivery) => {
		if (blocked || !model || state.model?.provider !== model.provider || state.model.id !== model.id) { setNotice(blocked ?? productMessage("runtimeContent:theModelIsSyncingSendAgainShortly")); return false; }
		if (images?.length && !model.vision) { setNotice(productMessage("runtimeContent:theCurrentModelDoesNotSupportImagesSelect")); return false; }
		return actions.prompt(text, images, delivery);
	}, [actions, blocked, model, state.model]);
	const wrappedActions = useMemo(() => ({ ...actions, setModel: selectModel, prompt }), [actions, selectModel, prompt]);
	return useMemo(() => ({ actions: wrappedActions, modelNotice: blocked ?? notice, setModelNotice: setNotice, needsConfirmation: !!state.dialogs?.length, modelBlocked: blocked }), [wrappedActions, blocked, notice, setNotice, state.dialogs]);
}
