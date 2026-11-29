import type { usePiSession } from "./usePiSession";

/** Shared UI contract; engine-specific protocols stay behind session hooks. */
export type EngineSession = ReturnType<typeof usePiSession> & { codexThreadId?: string };

export const engineCapabilities = {
	pi: { edit: true, queue: true, steer: false, modelSelection: true, images: true, commands: true },
	codex: { edit: false, queue: false, steer: true, modelSelection: false, images: false, commands: false },
} as const;
