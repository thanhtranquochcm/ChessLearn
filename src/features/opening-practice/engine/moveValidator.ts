import { Chess, type Move } from "chess.js";
import type { MoveArrow, MoveNode } from "../types/opening.types";
import { fenFromKey } from "./fenUtils";

export type MoveValidation =
  | { kind: "expected"; move: Move }
  | { kind: "acceptedAlternative"; feedback: import("../types/opening.types").LocalizedText; revert: true }
  | { kind: "commonMistake"; explanation: import("../types/opening.types").LocalizedText; wrongAttempts: number; revert: true }
  | { kind: "incorrect"; feedback: import("../types/opening.types").LocalizedText; wrongAttempts: number; revert: true };

export type Hint =
  | { tier: 1; highlights: string[]; arrows: MoveArrow[] }
  | { tier: 2; highlights: string[]; arrows: MoveArrow[] };

export function applyUci(game: Chess, uci: string): Move | null {
  const match = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(uci);
  if (!match) return null;
  try {
    return game.move({
      from: match[1],
      to: match[2],
      ...(match[3] ? { promotion: match[3] } : {}),
    });
  } catch {
    return null;
  }
}

export function isLegalUci(fenKey: string, uci: string): boolean {
  return applyUci(new Chess(fenFromKey(fenKey)), uci) !== null;
}

export function validateUserMove(
  node: MoveNode,
  userUci: string,
  wrongAttempts: number,
  expectedUci = node.expectedUci,
): MoveValidation {
  if (userUci === expectedUci) {
    const move = applyUci(new Chess(fenFromKey(node.fenKey)), userUci);
    if (move) return { kind: "expected", move };
  }
  const alternative = node.acceptedAlternatives.find((item) => item.uci === userUci);
  if (alternative && isLegalUci(node.fenKey, userUci)) {
    return { kind: "acceptedAlternative", feedback: alternative.feedback, revert: true };
  }
  const mistake = node.commonMistakes.find((item) => item.uci === userUci);
  if (mistake && isLegalUci(node.fenKey, userUci)) {
    return {
      kind: "commonMistake",
      explanation: mistake.explanation,
      wrongAttempts: wrongAttempts + 1,
      revert: true,
    };
  }
  return {
    kind: "incorrect",
    feedback: isLegalUci(node.fenKey, userUci)
      ? {
          en: "That move is legal, but it does not fit this opening plan. Try again.",
          vi: "Nước đi hợp lệ, nhưng chưa phù hợp với kế hoạch khai cuộc này. Hãy thử lại.",
        }
      : {
          en: "That move is not legal. Try a legal move.",
          vi: "Nước đi này không hợp lệ. Hãy thử một nước đi hợp pháp.",
        },
    wrongAttempts: wrongAttempts + 1,
    revert: true,
  };
}

export function hintForWrongAttempts(node: MoveNode, wrongAttempts: number, expectedUci = node.expectedUci): Hint | null {
  if (wrongAttempts >= 3) return hintForTier(node, 2, expectedUci);
  if (wrongAttempts >= 2) return hintForTier(node, 1, expectedUci);
  return null;
}

export function hintForTier(node: MoveNode, tier: 1 | 2, expectedUci = node.expectedUci): Hint {
  const from = expectedUci.slice(0, 2);
  const to = expectedUci.slice(2, 4);
  if (tier === 1) return { tier, highlights: [from], arrows: [] };
  return { tier, highlights: [from, to], arrows: [{ from, to, color: "#d9a84e" }] };
}

export function qualityForAttempt(wrongAttempts: number, hintTier: 0 | 1 | 2): 1 | 3 | 4 | 5 {
  if (wrongAttempts > 0) return 1;
  if (hintTier >= 2) return 3;
  if (hintTier === 1) return 4;
  return 5;
}
