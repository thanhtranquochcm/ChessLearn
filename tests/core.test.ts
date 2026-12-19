import test from "node:test";
import assert from "node:assert/strict";
import { Chess, DEFAULT_POSITION } from "chess.js";
import { attempt, result, position, puzzleTurn } from "../lib/rules";
import { lessons, version } from "../lib/content";
import { puzzles, puzzleIndex } from "../lib/puzzles";
import { levels, levelOf, themeNames } from "../lib/puzzle-levels";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
test("content", () => {
  assert.equal(lessons.length, 26);
  assert.equal(
    new Set(lessons.map((lesson) => lesson.id)).size,
    lessons.length,
  );
  assert.equal(lessons.at(-1)?.id, "finish");
  for (const l of lessons)
    for (const s of l.steps) {
      const g = new Chess(s.fen);
      if (s.move) assert.ok(attempt(g, s.move));
    }
});
test("puzzle ratings, unique positions and coverage across all difficulty bands", () => {
  assert.deepEqual(
    [0, 899, 900, 1199, 1200, 1599, 1600, 1999, 2000].map(levelOf),
    [0, 1, 2, 2, 3, 3, 4, 4, 5],
  );
  assert.equal(puzzles.length, 1003);
  assert.equal(new Set(puzzles.map((p) => p.id)).size, puzzles.length);
  assert.equal(
    new Set(puzzles.map((p) => p.fen.split(" ").slice(0, 4).join(" "))).size,
    puzzles.length,
  );
  assert.deepEqual(
    puzzles.slice(0, 3).map((p) => p.id),
    ["rank", "queen", "ladder"],
  );
  for (const [i] of levels.entries()) {
    const group = puzzleIndex.filter((p) => levelOf(p.rating) === i);
    assert.equal(group.length, i === 0 ? 3 : 200);
    if (!i) continue;
    for (const black of [true, false]) {
      const side = group.filter((p) => p.black === black);
      assert.equal(side.length, 100);
      assert.deepEqual(
        new Set(side.map((p) => p.theme)),
        new Set(Object.keys(themeNames)),
      );
    }
  }
  assert.ok(puzzles.every((p, i) => !i || p.rating >= puzzles[i - 1].rating));
});
test("every solution has legal moves, automatic replies and a valid finish", () => {
  for (const p of puzzles) {
    assert.ok(p.hint && p.title && p.lines.length);
    if (p.rating) assert.match(p.setup!, /^[a-h][1-8][a-h][1-8][qrbn]?$/);
    for (const line of p.lines) {
      assert.equal(line.length % 2, 1);
      const game = new Chess(p.fen);
      const winner = game.turn() === "w" ? "1-0" : "0-1";
      for (let i = 0; i < line.length; i++) {
        assert.equal(result(game), null, p.id);
        if (i % 2 === 0) {
          const turn = puzzleTurn(p.fen, p.lines, line.slice(0, i), line[i]);
          assert.deepEqual(turn.moves, line.slice(0, i + 2), p.id);
          assert.equal(
            turn.outcome,
            i === line.length - 1 ? "solved" : "continue",
            p.id,
          );
        }
        assert.equal(game.move(line[i]).lan, line[i]);
      }
      assert.equal(result(game), p.theme === "mate" ? winner : null, p.id);
    }
  }
});
test("puzzle attempts accept an alternate checkmate and reject an off-line move", () => {
  const fen = "6k1/5ppp/8/8/8/8/8/R1R3K1 w - - 0 1";
  const lines = [["a1a8"]];
  assert.equal(puzzleTurn(fen, lines, [], "c1c8").outcome, "solved");
  assert.equal(
    puzzleTurn(puzzles[0].fen, puzzles[0].lines, [], "a1a2").outcome,
    "retry",
  );
});
test("rules", () => {
  assert.equal(attempt(new Chess(), "e2e5"), null);
  assert.equal(
    position(lessons.find((lesson) => lesson.id === "castle")!.steps[0].fen, [
      "e1g1",
    ]).get("f1")?.type,
    "r",
  );
  assert.equal(
    position("7k/P7/8/8/8/8/8/K7 w - - 0 1", ["a7a8n"]).get("a8")?.type,
    "n",
  );
  assert.equal(
    result(position(DEFAULT_POSITION, ["f3", "e5", "g4", "Qh4"])),
    "0-1",
  );
  assert.equal(
    result(
      position(
        DEFAULT_POSITION,
        Array(2).fill(["Nf3", "Nf6", "Ng1", "Ng8"]).flat(),
      ),
    ),
    "1/2-1/2",
  );
});
test("learner isolation", async () => {
  const db = new PGlite();
  const a = crypto.randomUUID(),
    b = crypto.randomUUID();
  try {
    await db.exec(
      `create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);insert into auth.users values('${a}'),('${b}');create function auth.uid() returns uuid language sql as $$select current_setting('app.uid')::uuid$$;${readFileSync("supabase/migrations/001_learning.sql", "utf8")} set role authenticated;set app.uid='${a}';`,
    );
    for (const [table, extra] of Object.entries({
      profiles: "",
      lesson_progress: ", 'center',1,1",
      puzzle_attempts: ", 'rank',1,'{}',false",
      bot_games: ", 'pgn','1-0'",
    })) {
      const insert = (id: string) =>
        db.exec(
          `insert into ${table} values(${extra.startsWith(", 'rank") || table === "bot_games" ? "default," : ""}'${id}'${extra})`,
        );
      await insert(a);
      await assert.rejects(insert(b), /row-level security/);
      await assert.rejects(
        db.exec(`update ${table} set user_id='${b}'`),
        /row-level security/,
      );
      const rows = async () =>
        (await db.query("select * from " + table)).rows.length;
      assert.equal(await rows(), 1);
      await db.exec(`set app.uid='${b}'`);
      assert.equal(await rows(), 0);
      await db.exec(`set app.uid='${a}'`);
    }
  } finally {
    await db.close();
  }
});
