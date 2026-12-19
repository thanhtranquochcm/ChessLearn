import type { OpeningSide } from "../types/opening.types";

/** Position identity for opening nodes: board, side to move, castling, en passant. */
export function toFenKey(fen: string): string {
  const fields = fen.trim().split(/\s+/);
  if (fields.length < 4) throw new Error("Invalid FEN: expected at least 4 fields");
  return fields.slice(0, 4).join(" ");
}

/** Keep transpositions together within one opening's learning graph. */
export function nodeIdFor(openingId: string, fen: string): string {
  return `${openingId}:${toFenKey(fen)}`;
}

export function sideToColor(side: OpeningSide): "w" | "b" {
  return side === "white" ? "w" : "b";
}

export function fenFromKey(fenKey: string): string {
  return `${toFenKey(fenKey)} 0 1`;
}
