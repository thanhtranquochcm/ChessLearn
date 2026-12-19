import assert from "node:assert/strict";
import test from "node:test";
import { Chess } from "chess.js";
import { toFenKey } from "../src/features/opening-practice/engine/fenUtils";
import { hintForWrongAttempts, validateUserMove } from "../src/features/opening-practice/engine/moveValidator";
import { OPENING_SRS_STORAGE_KEY, SrsScheduler, type StorageLike } from "../src/features/opening-practice/engine/srsScheduler";
import type { MoveNode } from "../src/features/opening-practice/types/opening.types";

test("toFenKey resolves positions with different move counters", () => {
  assert.equal(
    toFenKey("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"),
    toFenKey("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 18 42"),
  );
  assert.notEqual(
    toFenKey("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"),
    toFenKey("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1"),
  );
});

const testNode: MoveNode = {
  id: "test:root",
  openingId: "test",
  lineId: "test-line",
  fenKey: toFenKey(new Chess().fen()),
  expectedUci: "e2e4",
  acceptedAlternatives: [{ uci: "d2d4", feedback: { en: "A central alternative.", vi: "Một lựa chọn trung tâm." } }],
  commonMistakes: [{ uci: "a2a3", explanation: { en: "Do not spend a tempo on a flank pawn.", vi: "Đừng mất nhịp cho tốt biên." } }],
  opponentReplies: [],
  explanation: { en: "Control the center.", vi: "Kiểm soát trung tâm." },
  arrows: [],
  highlights: [],
};

test("move validator accepts alternatives without penalty and explains mistakes", () => {
  const alternative = validateUserMove(testNode, "d2d4", 0);
  assert.equal(alternative.kind, "acceptedAlternative");
  const mistake = validateUserMove(testNode, "a2a3", 0);
  assert.equal(mistake.kind, "commonMistake");
  if (mistake.kind === "commonMistake") assert.equal(mistake.wrongAttempts, 1);
  assert.equal(validateUserMove(testNode, "e2e5", 0).kind, "incorrect");
});

test("hints reveal origin after two attempts and arrow after three", () => {
  assert.equal(hintForWrongAttempts(testNode, 1), null);
  assert.deepEqual(hintForWrongAttempts(testNode, 2), { tier: 1, highlights: ["e2"], arrows: [] });
  assert.deepEqual(hintForWrongAttempts(testNode, 3), {
    tier: 2,
    highlights: ["e2", "e4"],
    arrows: [{ from: "e2", to: "e4", color: "#d9a84e" }],
  });
});

class MemoryStorage implements StorageLike {
  private values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

test("SRS scheduler persists SM-2 progress and filters due nodes by opening", () => {
  const storage = new MemoryStorage();
  let now = 1_000_000;
  const scheduler = new SrsScheduler(storage, () => now);
  const first = scheduler.recordReview("italian:node", 5);
  assert.equal(first.intervalDays, 1);
  assert.equal(storage.getItem(OPENING_SRS_STORAGE_KEY)?.includes("italian:node"), true);
  assert.deepEqual(scheduler.getDueNodes("italian"), []);
  now += 24 * 60 * 60 * 1000;
  assert.deepEqual(scheduler.getDueNodes("italian").map((item) => item.nodeId), ["italian:node"]);
  assert.deepEqual(scheduler.getDueNodes("ruy-lopez"), []);
  const lapsed = scheduler.recordReview("italian:node", 1);
  assert.equal(lapsed.intervalDays, 1);
  assert.equal(lapsed.lapses, 1);
});
