import assert from "node:assert/strict";
import test from "node:test";
import { cacheHitRate, calendarWeeks, codexStatisticsTargets, collectStatistics, groupStatistics, heatLevel, rangeStart, showCost, statisticsCalendar, statisticsTargets, statisticsTrend, summarizeStatistics, totalTokens, type StatisticsProjection } from "../src/chat/sessionStatistics";
import { snapshotForOffer } from "../src/chat/routeSnapshot";
import type { RuntimeOffer } from "../src/chat/modelOffers";
import type { Conversation, Project } from "../src/chat/workspace";

const now = new Date(2026, 10, 19, 12).getTime();
const date = (days: number) => new Date(2026, 10, 19 + days, 12).getTime();
const projects: Project[] = [{ id: "a", name: "Project A", path: "D:\\ProjectA" }, { id: "b", name: "Project B", path: "/project-b", hiddenAt: now }];
const offer: RuntimeOffer = { providerKey: "relay-family-a", relayId: "relay-a", relayName: "Relay A", familyId: "a", familyName: "A", modelId: "model-a", inputCost: 4, outputCost: 8, cacheReadCost: 1, cacheWriteCost: 5, currency: "USD", maxTokens: 1000, contextWindow: 30000 };
const modelB = { ...offer, providerKey: "relay-family-b", modelId: "model-b", currency: "CNY" as const };
const snapshot = snapshotForOffer(offer);
const chat = (id: string, projectId: string): Conversation => ({ id, projectId, title: `Chat ${id}`, sessionFile: `${id}.jsonl`, hasMessages: true, updatedAt: now });
const original = { ...chat("original", "a"), archivedAt: now, routeSnapshots: [snapshot, snapshot] };
const fork = chat("fork", "b");
const chats = [fork, original];
const use = { input: 100, output: 50, cacheRead: 400, cacheWrite: 50 };
const row = { provider: offer.providerKey, model: offer.modelId, timestamp: date(-1), usage: use, entryTimestamp: "original-entry-ts", id: "entry", assistantIndex: 0 };
const image = { id: "one", serviceId: "relay-a", serviceName: "Image Relay", modelId: "image-model", projectRoot: "d:/projecta/", createdAt: date(-40), completedAt: date(-1) };
const video = { ...image, serviceName: "Video Relay", modelId: "video-model", projectRoot: null, completedAt: null };
const data: StatisticsProjection = { skippedSessions: 0, skippedMedia: 0, images: [image, image], videos: [video], sessions: [
	{ chatId: "fork", forked: true, startedAt: new Date(now).toISOString(), requests: [row, { ...row, id: "entry-2", provider: modelB.providerKey, model: modelB.modelId }] },
	{ chatId: "original", forked: false, startedAt: new Date(date(-2)).toISOString(), requests: [row, { provider: "retired", model: "same-id-rather-than-same-provider", stopReason: "error", assistantIndex: 1, timestamp: date(-1) }, { provider: "unknown", model: "no-timestamp" }] },
] };

test("only indexed Codex turns contribute once; turns and Pi requests stay distinct and Codex is never priced from Pi offers", () => {
	const codex: Conversation = { ...chat("codex", "a"), engine: "codex", codexThreadId: "thread", archivedAt: now };
	const turn = { chatId: codex.id, threadId: "thread", turnId: "turn", startedAt: date(-1), provider: offer.providerKey, model: offer.modelId, status: "stop", usage: use, complete: true, durationMs: 1200 };
	assert.deepEqual(codexStatisticsTargets([...chats, codex, { ...codex, id: "draft", codexThreadId: undefined }]), [{ chatId: codex.id, threadId: "thread" }]);
	assert.deepEqual(statisticsTargets([codex], projects), []);
	const rows = collectStatistics({ ...data, codexTurns: [turn, turn, { ...turn, turnId: "wrong", threadId: "external" }, { ...turn, turnId: "interrupted", status: "incomplete", usage: null, complete: false }] }, [...chats, codex], projects, [offer]);
	const codexRows = rows.filter(row => row.kind === "turn");
	assert.equal(codexRows.length, 2); assert.equal(codexRows[0].cost, undefined);
	assert.equal(codexRows[0].project.label, "Project A"); assert.equal(codexRows[0].durationMs, 1200);
	assert.notEqual(codexRows[0].provider.key, rows.find(row => row.kind === "request")!.provider.key);
	assert.notEqual(codexRows[0].model.key, rows.find(row => row.kind === "request")!.model.key);
	const totals = summarizeStatistics(rows); assert.equal(totals.turn, 2); assert.equal(totals.request, 4); assert.equal(totals.incomplete, 1);
	assert.equal(totalTokens(summarizeStatistics(codexRows).tokens), 600);
	assert.equal(statisticsTrend(codexRows, "7", now).points.reduce((n, p) => n + p.totals.turn, 0), 2);
	assert.equal(statisticsCalendar(codexRows, now, "turn").maximum, 2);
	assert.equal(groupStatistics(codexRows, "provider")[0].totals.unpriced, 2);
});

test("archives and hidden projects are indexed; drafts and invalid project IDs aren't", () => {
	assert.deepEqual(statisticsTargets([...chats, { ...chat("draft", "a"), sessionFile: undefined }, chat("orphan", "c")], projects), [
		{ chatId: "fork", sessionFile: "fork.jsonl", cwd: "/project-b" }, { chatId: "original", sessionFile: "original.jsonl", cwd: "D:\\ProjectA" },
	]);
});

test("preserves recorded prices, attributes shared fork entries once, and separates media from text usage", () => {
	const rows = collectStatistics(data, chats, projects, [{ ...offer, inputCost: 200 }, modelB]);
	const a = rows.find((row) => row.model.label === offer.modelId)!;
	assert.equal(a.project.label, "Project A");
	assert.equal(a.estimated, false);
	assert.ok(Math.abs(a.cost!.USD! - 0.00145) < 1e-12);
	assert.equal(rows.find((row) => row.model.label === modelB.modelId)?.estimated, true);
	assert.equal(rows.find((row) => row.provider.label === "retired")?.cost, undefined);
	const totals = summarizeStatistics(rows);
	assert.deepEqual([totals.request, totals.image, totals.video, totals.unpriced, totals.estimates], [4, 1, 1, 2, 1]);
	assert.deepEqual(totals.tokens, { input: 200, output: 100, cacheRead: 800, cacheWrite: 100 });
	assert.equal(totalTokens(totals.tokens), 1200);
	assert.equal(cacheHitRate(totals.tokens), 800 / 1100);
	assert.equal(showCost(totals.cost), "¥0.00145 + $0.00145");
	const provider = groupStatistics(rows, "provider");
	assert.equal(provider.find((group) => group.label === "Relay A")?.totals.request, 2);
	assert.equal(provider.find((group) => group.label === "Image Relay · 图片")?.totals.image, 1);
	assert.equal(provider.find((group) => group.label === "Video Relay · 视频")?.totals.video, 1);
	const project = groupStatistics(rows, "project");
	assert.equal(project.find((group) => group.label === "Project A")?.totals.image, 1);
	assert.equal(project.find((group) => group.label === "Project B")?.totals.request, 1);
	assert.equal(project.find((group) => group.label === "未归属项目")?.totals.video, 1);
});

test("groups local calendar dates with zero-filled buckets and uses media completion time when known", () => {
	const rows = collectStatistics(data, chats, projects, []);
	assert.equal(rangeStart("7", now), new Date(2026, 10, 13).getTime());
	const week = statisticsTrend(rows, "7", now);
	assert.equal(week.points.length, 7);
	assert.equal(week.points[0].totals.request, 0);
	assert.equal(week.points[5].totals.image, 1);
	assert.equal(week.points[5].totals.request, 3);
	assert.equal(week.points[5].totals.video, 0);
	const all = statisticsTrend([...rows, { ...rows[0], at: date(-150) }], "all", now);
	assert.equal(all.monthly, true);
	assert.equal(all.points.reduce((sum, point) => sum + point.totals.video, 0), 1);
});

test("the activity calendar always covers the last 53 weeks, independent of any time range", () => {
	const rows = collectStatistics(data, chats, projects, []);
	const calendar = statisticsCalendar(rows, now, "tokens");
	assert.equal(calendar.weeks, calendarWeeks);
	assert.equal(calendar.days.length, 368);
	assert.equal(calendar.days[0].at, new Date(2025, 10, 17).getTime());
	assert.equal(calendar.days.at(-1)?.at, new Date(2026, 10, 19).getTime());
	assert.ok(calendar.days.every((day, index) => day.week === Math.floor(index / 7) && day.weekday === index % 7));
	assert.equal(Math.max(...calendar.days.map((day) => day.week)), calendarWeeks - 1);
	const inside = rows.filter((row) => row.at !== undefined && row.at >= calendar.days[0].at && row.at <= now);
	assert.equal(calendar.days.reduce((sum, day) => sum + day.value, 0), totalTokens(summarizeStatistics(inside).tokens));
	assert.equal(calendar.maximum, Math.max(...calendar.days.map((day) => day.value)));
	assert.equal(calendar.days.reduce((sum, day) => sum + day.totals.image, 0), 1);
	assert.equal(statisticsCalendar(rows, now, "image").maximum, 1);
	assert.equal(statisticsCalendar(rows, now, "video").days.reduce((sum, day) => sum + day.value, 0), 1);
	const outside = { ...rows.find((row) => row.kind === "request")!, at: new Date(2024, 0, 5).getTime() };
	assert.deepEqual(statisticsCalendar([...rows, outside], now, "tokens").days.map((day) => day.value), calendar.days.map((day) => day.value));
	assert.equal(heatLevel(0, 100), 0);
	assert.equal(heatLevel(1, 100), 1);
	assert.equal(heatLevel(50, 100), 2);
	assert.equal(heatLevel(100, 100), 4);
});
