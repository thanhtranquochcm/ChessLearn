import { Chess } from "chess.js";
import type {
  MoveNode,
  NodeGraph,
  OpeningLine,
  OpeningMeta,
  PracticeMode,
  PracticeState,
  PracticeTransition,
  UserNodeProgress,
} from "../types/opening.types";
import { fenFromKey, nodeIdFor, sideToColor, toFenKey } from "./fenUtils";
import { applyUci, hintForTier, hintForWrongAttempts, qualityForAttempt, validateUserMove } from "./moveValidator";
import { isNodeMastered } from "./srsScheduler";

export function buildOpeningGraph(lines: OpeningLine[]): NodeGraph {
  const graph: NodeGraph = {};
  for (const line of lines) {
    for (const node of line.nodes) {
      const current = graph[node.id];
      if (!current) {
        graph[node.id] = { ...node, opponentReplies: [...node.opponentReplies] };
        continue;
      }
      const expectedByLine = {
        ...(current.expectedByLine ?? { [current.lineId]: current.expectedUci }),
        ...(node.expectedByLine ?? { [node.lineId]: node.expectedUci }),
      };
      const replies = new Map(
        current.opponentReplies.map((reply) => [
          `${reply.lineId}|${reply.afterUci}|${reply.fenKey}|${reply.uci}|${reply.nextNodeId ?? ""}`,
          reply,
        ]),
      );
      for (const reply of node.opponentReplies) {
        const key = `${reply.lineId}|${reply.afterUci}|${reply.fenKey}|${reply.uci}|${reply.nextNodeId ?? ""}`;
        if (!replies.has(key)) replies.set(key, reply);
      }
      graph[node.id] = {
        ...current,
        expectedByLine,
        acceptedAlternatives: [...new Map(
          [...current.acceptedAlternatives, ...node.acceptedAlternatives].map((item) => [item.uci, item]),
        ).values()],
        commonMistakes: [...new Map(
          [...current.commonMistakes, ...node.commonMistakes].map((item) => [item.uci, item]),
        ).values()],
        opponentReplies: [...replies.values()],
      };
    }
  }
  return graph;
}

export function createPracticeState(
  opening: OpeningMeta,
  line: OpeningLine,
  graph: NodeGraph,
  mode: PracticeMode,
  dueNodes: UserNodeProgress[] = [],
): PracticeState {
  const dueNodeIds = dueNodes.map((item) => item.nodeId).filter((id) => graph[id]);
  const firstDueNode = mode === "srs_review" ? dueNodeIds[0] : undefined;
  const currentNodeId = firstDueNode ?? line.rootNodeId;
  const currentNode = graph[currentNodeId];
  if (!currentNode) throw new Error(`Missing opening node: ${currentNodeId}`);
  if (currentNode.openingId !== opening.id) throw new Error("Opening and line do not match");
  return {
    mode,
    openingId: opening.id,
    lineId: line.id,
    rootNodeId: line.rootNodeId,
    currentNodeId,
    fen: fenFromKey(currentNode.fenKey),
    phase: "ready",
    wrongAttempts: 0,
    mistakes: 0,
    hintTier: 0,
    feedback: { en: "", vi: "" },
    movesPlayed: [],
    dueNodeIds,
    dueNodeIndex: firstDueNode ? 0 : -1,
  };
}

export function requestHint(state: PracticeState, node: MoveNode): PracticeState {
  if (state.phase === "complete") return state;
  const tier = Math.min(2, state.hintTier + 1) as 1 | 2;
  hintForTier(node, tier, node.expectedByLine?.[state.lineId] ?? node.expectedUci);
  return {
    ...state,
    hintTier: tier,
    feedback: tier === 1
      ? { en: "Hint 1: focus on the piece that needs developing.", vi: "Gợi ý 1: hãy chú ý quân cần phát triển." }
      : { en: "Hint 2: the arrow shows the move's direction.", vi: "Gợi ý 2: mũi tên chỉ hướng đi của quân." },
  };
}

function pathNeedsPractice(
  firstNodeId: string,
  graph: NodeGraph,
  progress: Record<string, UserNodeProgress>,
  now: number,
): boolean {
  const pending = [firstNodeId];
  const seen = new Set<string>();
  while (pending.length) {
    const nodeId = pending.pop()!;
    if (seen.has(nodeId)) continue;
    seen.add(nodeId);
    const saved = progress[nodeId];
    if (!isNodeMastered(saved) || (!!saved && saved.dueAt <= now)) return true;
    for (const reply of graph[nodeId]?.opponentReplies ?? []) {
      if (reply.nextNodeId) pending.push(reply.nextNodeId);
    }
  }
  return false;
}

function chooseReply(
  node: MoveNode,
  graph: NodeGraph,
  state: PracticeState,
  progress: Record<string, UserNodeProgress>,
  random: () => number,
  now: number,
): MoveNode["opponentReplies"][number] | undefined {
  if (!node.opponentReplies.length) return undefined;
  if (state.mode !== "drill") {
    return node.opponentReplies.find((reply) => reply.lineId === state.lineId) ?? node.opponentReplies[0];
  }
  const weighted = node.opponentReplies.map((reply) => ({
    reply,
    weight:
      Math.max(0.01, reply.weight) *
      (reply.nextNodeId && pathNeedsPractice(reply.nextNodeId, graph, progress, now) ? 2 : 1),
  }));
  const total = weighted.reduce((sum, item) => sum + item.weight, 0);
  let choice = Math.min(0.999999, Math.max(0, random())) * total;
  for (const item of weighted) {
    choice -= item.weight;
    if (choice < 0) return item.reply;
  }
  return weighted.at(-1)?.reply;
}

export function submitUserMove(
  state: PracticeState,
  graph: NodeGraph,
  userUci: string,
  options: {
    progress?: Record<string, UserNodeProgress>;
    random?: () => number;
    now?: number;
  } = {},
): PracticeTransition {
  if (state.phase === "complete") return { state };
  const node = graph[state.currentNodeId];
  if (!node) return { state: { ...state, phase: "complete", feedback: { en: "Practice position not found.", vi: "Không tìm thấy vị trí cần luyện." } } };

  const expectedUci = node.expectedByLine?.[state.lineId] ?? node.expectedUci;
  const validation = validateUserMove(node, userUci, state.wrongAttempts, expectedUci);
  if (validation.kind === "acceptedAlternative") {
    return {
      acceptedAlternative: true,
      state: { ...state, fen: fenFromKey(node.fenKey), feedback: validation.feedback },
    };
  }
  if (validation.kind === "commonMistake" || validation.kind === "incorrect") {
    const wrongAttempts = validation.wrongAttempts;
    const autoHint = hintForWrongAttempts(node, wrongAttempts, expectedUci);
    return {
      mistake: validation.kind === "commonMistake",
      state: {
        ...state,
        fen: fenFromKey(node.fenKey),
        wrongAttempts,
        mistakes: state.mistakes + 1,
        hintTier: Math.max(state.hintTier, autoHint?.tier ?? 0) as 0 | 1 | 2,
        feedback: validation.kind === "commonMistake"
          ? validation.explanation
          : validation.feedback,
      },
    };
  }

  const quality = qualityForAttempt(state.wrongAttempts, state.hintTier);
  const game = new Chess(fenFromKey(node.fenKey));
  const played = applyUci(game, userUci);
  if (!played) return { state: { ...state, feedback: { en: "That move is not legal.", vi: "Nước đi không hợp lệ." } } };

  const reply = chooseReply(
    node,
    graph,
    state,
    options.progress ?? {},
    options.random ?? Math.random,
    options.now ?? Date.now(),
  );
  let nextFen = game.fen();
  if (reply) {
    if (toFenKey(game.fen()) !== reply.fenKey || !applyUci(game, reply.uci)) {
      return { state: { ...state, feedback: { en: "The opponent line does not match this position.", vi: "Dữ liệu đối thủ không khớp với vị trí hiện tại." } } };
    }
    nextFen = game.fen();
  }

  let currentNodeId = reply?.nextNodeId;
  let dueNodeIndex = state.dueNodeIndex;
  let phase: PracticeState["phase"] = "ready";
  if (state.mode === "srs_review") {
    dueNodeIndex += 1;
    currentNodeId = state.dueNodeIds[dueNodeIndex];
  }
  if (!currentNodeId || !graph[currentNodeId]) {
    currentNodeId = state.currentNodeId;
    phase = "complete";
  } else if (state.mode === "srs_review") {
    nextFen = fenFromKey(graph[currentNodeId].fenKey);
  } else if (toFenKey(nextFen) !== graph[currentNodeId].fenKey) {
    return { state: { ...state, feedback: { en: "The variation does not match the next position.", vi: "Biến khai cuộc không khớp với vị trí kế tiếp." } } };
  }

  return {
    review: { nodeId: node.id, quality },
    state: {
      ...state,
      currentNodeId,
      fen: nextFen,
      phase,
      wrongAttempts: 0,
      hintTier: 0,
      dueNodeIndex,
      feedback: {
        en: `${node.explanation.en}${reply ? ` The opponent replies ${reply.uci}.` : " Opening line complete!"}`,
        vi: `${node.explanation.vi}${reply ? ` Đối thủ đáp ${reply.uci}.` : " Hoàn thành dòng khai cuộc!"}`,
      },
      movesPlayed: [...state.movesPlayed, userUci, ...(reply ? [reply.uci] : [])],
    },
  };
}

export function currentNode(state: PracticeState, graph: NodeGraph): MoveNode | undefined {
  return graph[state.currentNodeId];
}

export function getOpeningMasteryPercent(
  opening: OpeningMeta,
  graph: NodeGraph,
  progress: Record<string, UserNodeProgress>,
): number {
  const nodeIds = Object.values(graph).filter((node) => node.openingId === opening.id).map((node) => node.id);
  if (!nodeIds.length) return 0;
  return Math.round((nodeIds.filter((id) => isNodeMastered(progress[id])).length / nodeIds.length) * 100);
}

export function isLearnerTurn(opening: OpeningMeta, fen: string): boolean {
  return new Chess(fen).turn() === sideToColor(opening.side);
}

export function findNodeByFen(openingId: string, graph: NodeGraph, fen: string): MoveNode | undefined {
  return graph[nodeIdFor(openingId, fen)];
}
