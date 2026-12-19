import { Chess } from "chess.js";
export function position(fen: string, moves: string[]) {
  const game = new Chess(fen);
  for (const move of moves) game.move(move);
  return game;
}
export function attempt(game: Chess, input: string) {
  return (
    game.moves({ verbose: true }).find((m) => m.lan === input)?.lan ?? null
  );
}

// A puzzle can end after winning material while the game itself is still live.
export function continuation(lines: string[][], moves: string[]) {
  return lines.find((line) => moves.every((move, i) => line[i] === move));
}

// The caller has already checked legality. Accept any immediate checkmate,
// including an alternative finish missing from the recorded line.
export function puzzleTurn(
  fen: string,
  lines: string[][],
  moves: string[],
  move: string,
) {
  const played = [...moves, move];
  const line = continuation(lines, played);
  const reply = line?.[played.length];
  if (reply) return { moves: [...played, reply], outcome: "continue" as const };
  const solved = !!line || position(fen, played).isCheckmate();
  return {
    moves: played,
    outcome: solved ? ("solved" as const) : ("retry" as const),
  };
}
export function result(game: Chess) {
  return game.isCheckmate()
    ? game.turn() === "w"
      ? "0-1"
      : "1-0"
    : game.isDraw()
      ? "1/2-1/2"
      : null;
}
