import { allOpeningLines, openings } from "../src/features/opening-practice/data/openingData";
import { applyUci, isLegalUci } from "../src/features/opening-practice/engine/moveValidator";
import { fenFromKey, toFenKey } from "../src/features/opening-practice/engine/fenUtils";
import type { MoveNode } from "../src/features/opening-practice/types/opening.types";
import { Chess } from "chess.js";

const openingIds = new Set(openings.map((opening) => opening.id));
const lineIds = new Set(allOpeningLines.map((line) => line.id));
const nodeIds = new Set(allOpeningLines.flatMap((line) => line.nodes.map((node) => node.id)));
let checks = 0;

function check(condition: unknown, message: string): asserts condition {
  checks += 1;
  if (!condition) throw new Error(message);
}

function checkNode(node: MoveNode) {
  check(openingIds.has(node.openingId), `${node.id}: unknown opening`);
  check(lineIds.has(node.lineId), `${node.id}: unknown line`);
  check(isLegalUci(node.fenKey, node.expectedUci), `${node.id}: illegal expected move ${node.expectedUci}`);
  for (const alternative of node.acceptedAlternatives) {
    check(isLegalUci(node.fenKey, alternative.uci), `${node.id}: illegal accepted alternative ${alternative.uci}`);
  }
  for (const mistake of node.commonMistakes) {
    check(isLegalUci(node.fenKey, mistake.uci), `${node.id}: illegal common mistake ${mistake.uci}`);
  }
  for (const reply of node.opponentReplies) {
    check(reply.afterUci === node.expectedUci, `${node.id}: reply does not belong to expected move`);
    const afterLearnerMove = new Chess(fenFromKey(node.fenKey));
    check(!!applyUci(afterLearnerMove, reply.afterUci), `${node.id}: reply learner move is illegal`);
    check(toFenKey(afterLearnerMove.fen()) === reply.fenKey, `${node.id}: reply fenKey is not afterUci position`);
    check(isLegalUci(reply.fenKey, reply.uci), `${node.id}: illegal opponent reply ${reply.uci}`);
    if (reply.nextNodeId) check(nodeIds.has(reply.nextNodeId), `${node.id}: unknown reply nextNodeId ${reply.nextNodeId}`);
  }
  if (node.nextNodeId) check(nodeIds.has(node.nextNodeId), `${node.id}: unknown nextNodeId ${node.nextNodeId}`);
}

check(openings.length === 15, `Expected 15 openings, found ${openings.length}`);
check(allOpeningLines.length === 45, `Expected 45 lines, found ${allOpeningLines.length}`);
for (const opening of openings) {
  check(opening.lineIds.length === 3, `${opening.id}: expected 3 lines`);
  for (const lineId of opening.lineIds) check(lineIds.has(lineId), `${opening.id}: missing line ${lineId}`);
}
for (const line of allOpeningLines) {
  check(line.nodes.length >= 5 && line.nodes.length <= 7, `${line.id}: expected 5–7 learner nodes`);
  check(toFenKey(line.startingFen) === line.nodes[0].fenKey, `${line.id}: root FEN does not match first node`);
  for (const node of line.nodes) checkNode(node);
}

console.log(`Opening validation passed: ${openings.length} openings, ${allOpeningLines.length} lines, ${nodeIds.size} unique nodes, ${checks} checks.`);
