import { createContext, useContext } from "react";
import type { ModelInfo } from "./types";

export interface ModelContextValue {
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
