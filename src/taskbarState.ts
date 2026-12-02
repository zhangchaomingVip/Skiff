export interface TaskbarAttentionInput {
	previousRunning: ReadonlySet<string>;
	currentRunning: ReadonlySet<string>;
	currentUnread: ReadonlySet<string>;
	existingChatIds: ReadonlySet<string>;
	viewingChatId: string | undefined;
	windowFocused: boolean;
}

/**
 * Tracks conversations whose agent run finished while the user was not actively
 * viewing them, so the taskbar icon can switch to the amber-leaf completion mark
 * until the user returns to that conversation.
 */
export function nextCompletedUnread(input: TaskbarAttentionInput): Set<string> {
	const next = new Set<string>();
	for (const id of input.currentUnread) {
		if (input.existingChatIds.has(id) && !input.currentRunning.has(id)) next.add(id);
	}
	for (const id of input.previousRunning) {
		if (!input.currentRunning.has(id) && input.existingChatIds.has(id)) {
			const seenNow = input.windowFocused && input.viewingChatId === id;
			if (!seenNow) next.add(id);
		}
	}
	if (input.windowFocused && input.viewingChatId) next.delete(input.viewingChatId);
	return next;
}
