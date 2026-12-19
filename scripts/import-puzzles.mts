// Offline curation tool. See README for the source and exact sampling method.
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { constants, zstdDecompressSync } from "node:zlib";
import { Chess } from "chess.js";
import { levelOf, levels } from "../lib/puzzle-levels";

const bytes = readFileSync(process.argv[2] || "puzzle-source.csv.zst");
const hash = createHash("sha256").update(bytes).digest("hex");
// This is a byte range of a much larger archive. Ignore the incomplete final CSV row.
const csv = zstdDecompressSync(bytes, {
  finishFlush: constants.ZSTD_e_flush,
}).toString("utf8");
const [header, ...rows] = csv.slice(0, csv.lastIndexOf("\n")).split(/\r?\n/);
if (
  !header.startsWith(
    "PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,",
  )
)
  throw Error("Unexpected Lichess CSV schema");

// Counts per color per level. Reserve places for uncommon motifs first.
const quotas = {
  deflection: 5,
  promotion: 8,
  hangingPiece: 8,
  pin: 8,
  skewer: 10,
  discoveredAttack: 10,
  fork: 16,
  mate: 35,
};
const selected: {
  id: string;
  fen: string;
  moves: string;
  rating: number;
  theme: string;
  setup: string;
}[] = [];
const seen = new Set<string>();
const usedGames = new Set<string>();
const counts = new Map<string, number>();
const target =
  Object.values(quotas).reduce((sum, n) => sum + n, 0) *
  2 *
  (levels.length - 1);
for (const row of rows) {
  if (selected.length === target) break;
  const [id, initial, uci, ratingStr, dev, popularity, plays, themes, url] =
    row.split(",");
  const rating = Number(ratingStr);
  if (
    !/^[a-zA-Z0-9]{5}$/.test(id) ||
    !Number.isInteger(rating) ||
    rating < 400 ||
    rating > 2600 ||
    !(+dev <= 85 && +popularity >= 90 && +plays >= 500)
  )
    continue;
  const tags = themes.split(" ");
  if (!tags.some((t) => ["mate", "crushing", "advantage"].includes(t)))
    continue;
  const [setup, ...line] = uci.split(" ");
  if (!line.length || line.length % 2 === 0 || line.length > 9) continue;
  const gameId = url
    .split("#")[0]
    .split("/")
    .find((s) => /^[a-zA-Z0-9]{8}$/.test(s));
  if (!gameId || usedGames.has(gameId)) continue;
  const bucket = levelOf(rating) + (initial.split(" ")[1] === "b" ? "w" : "b");
  const theme = Object.entries(quotas).find(
    ([tag, limit]) =>
      tags.includes(tag) &&
      tags.includes("mate") === (tag === "mate") &&
      (counts.get(bucket + tag) || 0) < limit,
  )?.[0];
  if (!theme) continue;
  // Lichess gives the position BEFORE the opponent's setup move.
  const game = new Chess(initial);
  if (game.move(setup).lan !== setup) throw Error("Invalid setup " + id);
  const fen = game.fen();
  const key = fen.split(" ").slice(0, 4).join(" ");
  if (seen.has(key)) continue;
  for (const move of line) {
    if (game.isGameOver() || game.move(move).lan !== move)
      throw Error("Illegal line " + id);
  }
  if (game.isCheckmate() !== (theme === "mate") || game.isDraw()) continue;
  seen.add(key);
  usedGames.add(gameId);
  counts.set(bucket + theme, (counts.get(bucket + theme) || 0) + 1);
  selected.push({ id, fen, moves: line.join(" "), rating, theme, setup });
}
if (selected.length !== target)
  throw Error(
    "Insufficient sample. Found " +
      selected.length +
      " of " +
      target +
      " puzzles",
  );
selected.sort((a, b) => a.rating - b.rating || (a.id < b.id ? -1 : 1));
const body = selected.map((item) => JSON.stringify(item)).join(",\n");
writeFileSync("lib/lichess-puzzles.json", "[\n" + body + "\n]\n");
console.log(
  "Read",
  rows.length,
  "rows. Selected",
  selected.length,
  "positions. Sample SHA-256",
  hash,
);
