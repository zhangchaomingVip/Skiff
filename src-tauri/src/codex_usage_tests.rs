use super::*;
use serde_json::json;

struct Fixture(PathBuf);
impl Fixture {
	fn new() -> Self { Self(std::env::temp_dir().join(format!("skiff-usage-{}", uuid::Uuid::new_v4()))) }
	fn tracker(&self) -> Tracker { Tracker::new(self.0.clone(), "chat".into()) }
	fn rows(&self) -> Vec<TurnUsage> { read(&self.0, &[Target { chat_id: "chat".into(), thread_id: "thread".into() }]).0 }
}
impl Drop for Fixture { fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); } }
fn counters(input: u64, output: u64, cached: u64) -> Value {
	json!({ "inputTokens": input, "outputTokens": output, "cachedInputTokens": cached, "reasoningOutputTokens": output / 2, "totalTokens": input + output })
}
fn usage(turn: &str, total: Value, last: Value) -> Value {
	json!({ "method": "thread/tokenUsage/updated", "params": { "threadId": "thread", "turnId": turn, "tokenUsage": { "total": total, "last": last } } })
}
fn start(tracker: &mut Tracker, id: u64) {
	tracker.sent(&json!({ "id": id, "method": "turn/start", "params": { "threadId": "thread", "model": "model", "input": [{ "text": "PRIVATE_PROMPT" }] } }));
}
fn accept(tracker: &mut Tracker, id: u64, turn: &str) {
	tracker.received(&json!({ "id": id, "result": { "turn": { "id": turn, "status": "inProgress" } } })).unwrap();
}
fn done(tracker: &mut Tracker, turn: &str, status: &str) {
	tracker.received(&json!({ "method": "turn/completed", "params": { "threadId": "thread", "turn": { "id": turn, "status": status } } })).unwrap();
}

#[test]
fn only_confirmed_skiff_turns_are_persisted_and_external_increments_are_excluded() {
	let fixture = Fixture::new(); let mut tracker = fixture.tracker();
	tracker.sent(&json!({ "id": 1, "method": "thread/resume", "params": { "threadId": "thread" } }));
	tracker.received(&json!({ "id": 1, "result": { "thread": { "id": "thread" }, "model": "default", "modelProvider": "relay" } })).unwrap();
	tracker.received(&usage("old", counters(1000, 100, 400), counters(100, 10, 40))).unwrap();
	done(&mut tracker, "old", "completed");
	assert!(fixture.rows().is_empty());
	start(&mut tracker, 2); accept(&mut tracker, 2, "own");
	let event = usage("own", counters(1100, 120, 450), counters(100, 20, 50));
	tracker.received(&event).unwrap(); tracker.received(&event).unwrap();
	// Another client uses the same thread. Its tokens must not enter our next delta.
	tracker.received(&usage("external", counters(2100, 220, 850), counters(1000, 100, 400))).unwrap();
	tracker.received(&usage("own", counters(2200, 240, 900), counters(100, 20, 50))).unwrap();
	done(&mut tracker, "own", "completed"); done(&mut tracker, "own", "completed");
	let rows = fixture.rows(); assert_eq!(rows.len(), 1);
	assert_eq!(rows[0].usage, Some(Tokens { input: 100, output: 40, cache_read: 100, cache_write: 0 }));
	assert!(rows[0].complete); assert_eq!(rows[0].provider.as_deref(), Some("relay"));
	assert_eq!(rows[0].model.as_deref(), Some("model")); assert!(rows[0].duration_ms.is_some());
	assert!(!serde_json::to_string(&rows).unwrap().contains("PRIVATE_PROMPT"));
	assert!(read(&fixture.0, &[Target { chat_id: "other".into(), thread_id: "thread".into() }]).0.is_empty());
}

#[test]
fn early_notifications_are_replayed_once_after_the_matching_start_reply() {
	let fixture = Fixture::new(); let mut tracker = fixture.tracker();
	start(&mut tracker, 1);
	let first = usage("own", counters(100, 20, 40), counters(100, 20, 40));
	tracker.received(&first).unwrap(); tracker.received(&first).unwrap();
	tracker.received(&usage("own", counters(200, 40, 80), counters(100, 20, 40))).unwrap();
	done(&mut tracker, "own", "completed");
	assert!(fixture.rows().is_empty());
	accept(&mut tracker, 1, "own"); accept(&mut tracker, 1, "own");
	let row = fixture.rows().remove(0);
	assert_eq!(row.usage, Some(Tokens { input: 120, output: 40, cache_read: 80, cache_write: 0 })); assert!(row.complete);
	tracker.sent(&json!({ "id": 2, "method": "turn/steer", "params": { "threadId": "thread", "expectedTurnId": "own" } }));
	tracker.received(&json!({ "id": 2, "result": { "turnId": "own" } })).unwrap();
	assert_eq!(fixture.rows().len(), 1);
}

#[test]
fn rejected_requests_history_reads_and_reconnects_never_create_records() {
	let fixture = Fixture::new(); let mut tracker = fixture.tracker();
	start(&mut tracker, 1);
	tracker.received(&usage("foreign", counters(100, 20, 40), counters(100, 20, 40))).unwrap();
	tracker.received(&json!({ "id": 1, "error": { "message": "rejected" } })).unwrap();
	assert!(fixture.rows().is_empty());
	start(&mut tracker, 2); accept(&mut tracker, 2, "own");
	tracker.received(&usage("own", counters(200, 40, 80), counters(100, 20, 40))).unwrap();
	tracker.disconnected().unwrap();
	let row = fixture.rows().remove(0); assert_eq!(row.status, "incomplete"); assert!(!row.complete);
	let mut resumed = fixture.tracker();
	resumed.sent(&json!({ "id": 1, "method": "thread/read", "params": { "threadId": "thread" } }));
	resumed.received(&usage("own", counters(500, 100, 200), counters(100, 20, 40))).unwrap();
	done(&mut resumed, "own", "completed"); resumed.disconnected().unwrap();
	assert_eq!(fixture.rows().remove(0).usage, row.usage);
}

#[test]
fn unknown_baselines_and_counter_regressions_are_partial_without_double_counting() {
	let fixture = Fixture::new(); let mut tracker = fixture.tracker();
	start(&mut tracker, 1); accept(&mut tracker, 1, "own");
	tracker.received(&usage("own", counters(1000, 200, 400), counters(100, 20, 40))).unwrap();
	// A stale/reset sample cannot lower the watermark and charge the same tokens again.
	tracker.received(&usage("own", counters(900, 180, 360), counters(100, 20, 40))).unwrap();
	tracker.received(&usage("own", counters(1000, 200, 400), counters(100, 20, 40))).unwrap();
	done(&mut tracker, "own", "interrupted");
	let row = fixture.rows().remove(0);
	assert_eq!(row.usage, Some(Tokens { input: 60, output: 20, cache_read: 40, cache_write: 0 }));
	assert!(!row.complete); assert_eq!(row.status, "aborted");
}

#[test]
fn an_unobserved_external_jump_is_not_charged_to_the_owned_turn() {
	let fixture = Fixture::new(); let mut tracker = fixture.tracker();
	tracker.received(&usage("old", counters(100, 20, 40), counters(100, 20, 40))).unwrap();
	start(&mut tracker, 1); accept(&mut tracker, 1, "own");
	tracker.received(&usage("own", counters(10000, 2000, 4000), counters(100, 20, 40))).unwrap();
	done(&mut tracker, "own", "completed");
	let row = fixture.rows().remove(0); assert!(!row.complete);
	assert_eq!(row.usage, Some(Tokens { input: 60, output: 20, cache_read: 40, cache_write: 0 }));
}

#[test]
fn late_usage_completes_a_turn_and_corrupt_or_unwritable_storage_is_reported() {
	let fixture = Fixture::new(); let mut tracker = fixture.tracker();
	start(&mut tracker, 1); accept(&mut tracker, 1, "own"); done(&mut tracker, "own", "failed");
	assert!(!fixture.rows()[0].complete);
	tracker.received(&usage("own", counters(100, 20, 40), counters(100, 20, 40))).unwrap();
	assert!(fixture.rows()[0].complete); assert_eq!(fixture.rows()[0].status, "error");
	std::fs::write(fixture.0.join(hash("chat")).join("corrupt.json"), "broken").unwrap();
	assert_eq!(read(&fixture.0, &[Target { chat_id: "chat".into(), thread_id: "thread".into() }]).1, 1);
	let blocked = fixture.0.join("file"); std::fs::write(&blocked, "not a directory").unwrap();
	let mut tracker = Tracker::new(blocked, "chat".into()); start(&mut tracker, 1);
	assert_eq!(tracker.received(&json!({ "id": 1, "result": { "turn": { "id": "own" } } })).unwrap_err(), SAVE_ERROR);
}
