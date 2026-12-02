import test from "node:test";
import assert from "node:assert/strict";
import { nextCompletedUnread } from "../src/taskbarState.ts";

const chats = new Set(["chat-a", "chat-b"]);

test("marks conversation done when it finishes while window is unfocused and clears on focus", () => {
	const afterFinish = nextCompletedUnread({
		previousRunning: new Set(["chat-a"]),
		currentRunning: new Set(),
		currentUnread: new Set(),
		existingChatIds: chats,
		viewingChatId: "chat-a",
		windowFocused: false,
	});
	assert.deepEqual([...afterFinish], ["chat-a"]);

	const afterFocus = nextCompletedUnread({
		previousRunning: new Set(),
		currentRunning: new Set(),
		currentUnread: afterFinish,
		existingChatIds: chats,
		viewingChatId: "chat-a",
		windowFocused: true,
	});
	assert.deepEqual([...afterFocus], []);
});

test("stays idle when conversation finishes while user is actively viewing it", () => {
	const next = nextCompletedUnread({
		previousRunning: new Set(["chat-a"]),
		currentRunning: new Set(),
		currentUnread: new Set(),
		existingChatIds: chats,
		viewingChatId: "chat-a",
		windowFocused: true,
	});
	assert.deepEqual([...next], []);
});

test("tracks background chat completion until user switches into that chat", () => {
	const afterBgFinish = nextCompletedUnread({
		previousRunning: new Set(["chat-a"]),
		currentRunning: new Set(),
		currentUnread: new Set(),
		existingChatIds: chats,
		viewingChatId: "chat-b",
		windowFocused: true,
	});
	assert.deepEqual([...afterBgFinish], ["chat-a"]);

	const afterSwitchingIn = nextCompletedUnread({
		previousRunning: new Set(),
		currentRunning: new Set(),
		currentUnread: afterBgFinish,
		existingChatIds: chats,
		viewingChatId: "chat-a",
		windowFocused: true,
	});
	assert.deepEqual([...afterSwitchingIn], []);
});

test("clears done state when conversation restarts or is archived/removed", () => {
	const afterRestart = nextCompletedUnread({
		previousRunning: new Set(),
		currentRunning: new Set(["chat-a"]),
		currentUnread: new Set(["chat-a", "chat-b"]),
		existingChatIds: chats,
		viewingChatId: undefined,
		windowFocused: false,
	});
	assert.deepEqual([...afterRestart], ["chat-b"]);

	const afterArchive = nextCompletedUnread({
		previousRunning: new Set(),
		currentRunning: new Set(),
		currentUnread: afterRestart,
		existingChatIds: new Set(["chat-a"]),
		viewingChatId: undefined,
		windowFocused: false,
	});
	assert.deepEqual([...afterArchive], []);
});
