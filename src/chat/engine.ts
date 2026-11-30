import type { usePiSession } from "./usePiSession";

/** Shared UI contract; engine-specific protocols stay behind session hooks. */
export type EngineSession = ReturnType<typeof usePiSession> & { claudeSessionId?: string; codexThreadId?: string; refreshModels?: () => Promise<void>; setPermissionMode?: (mode: import("./codexPermissions").CodexPermissionMode) => Promise<boolean>; refreshPermissions?: () => Promise<void> };

export const engineCapabilities = {
	claude: { edit: false, queue: false, steer: false, modelSelection: true, images: true, commands: false },
	pi: { edit: true, queue: true, steer: false, modelSelection: true, images: true, commands: true },
	codex: { edit: false, queue: false, steer: true, modelSelection: true, images: false, commands: false },
} as const;
