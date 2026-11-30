import { createContext, useContext } from "react";
import type { ModelInfo } from "./types";
import type { HarnessKind } from "./harnessConfig";
import type { CodexPermissionMode, CodexPermissionsState } from "./codexPermissions";

export interface HarnessControls {
	engine: HarnessKind;
	status: string;
	locked: boolean;
	canSelect: boolean;
	catalogError?: string;
	refreshModels?: () => Promise<void>;
	select: (engine: HarnessKind) => Promise<boolean>;
	selectModel: (model: ModelInfo) => Promise<boolean>;
	manage: () => void;
}

export interface ModelContextValue {
	permissions?: { state: CodexPermissionsState; cwd: string; disabled: boolean; select: (mode: CodexPermissionMode) => Promise<boolean>; refresh: () => Promise<void>; reconnect: () => void };
	harness?: HarnessControls;
	models?: ModelInfo[];
	/** Includes disabled relays and legacy aliases for historical pricing. */
	pricingModels?: ModelInfo[];
	current?: ModelInfo;
	configurationHint?: string;
	select?: (model: ModelInfo) => void;
	/** Opens the provider settings dialog. */
	manage: () => void;
}

/**
 * Model metadata and the settings entry point are provided once at the app
 * root, so the composer and menus stay free of extra plumbing.
 */
export const ModelContext = createContext<ModelContextValue>({
	manage: () => {},
});

export const useModelContext = () => useContext(ModelContext);
