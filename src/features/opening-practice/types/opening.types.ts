export type PracticeMode = "learn" | "guided" | "drill" | "srs_review";
export type OpeningSide = "white" | "black";
export type OpeningDifficulty = "beginner" | "intermediate" | "advanced";
export type LocalizedText = { en: string; vi: string };

export type MoveArrow = { from: string; to: string; color?: string };
export type MoveFeedback = { uci: string; feedback: LocalizedText };
export type CommonMistake = { uci: string; explanation: LocalizedText };
export type OpponentReply = {
  /** Learner move that leads to the stored reply position. */
  afterUci: string;
  /** FEN after the learner move; this is the position from which uci is legal. */
  fenKey: string;
  uci: string;
  weight: number;
  nextNodeId?: string;
  lineId: string;
};

export interface OpeningMeta {
  id: string;
  name: string;
  nameVi: string;
  side: OpeningSide;
  difficulty: OpeningDifficulty;
  eco: string;
  summary: string;
  summaryVi: string;
  lineIds: string[];
}

export interface MoveNode {
  id: string;
  openingId: string;
  lineId: string;
  fenKey: string;
  expectedUci: string;
  /** A transposed FEN can be reached through different lines; keep each line's intended move. */
  expectedByLine?: Record<string, string>;
  nextNodeId?: string;
  acceptedAlternatives: MoveFeedback[];
  commonMistakes: CommonMistake[];
  opponentReplies: OpponentReply[];
  explanation: LocalizedText;
  arrows: MoveArrow[];
  highlights: string[];
}

export interface OpeningLine {
  id: string;
  openingId: string;
  name: string;
  nameVi: string;
  fullMoves: number;
  startingFen: string;
  rootNodeId: string;
  nodes: MoveNode[];
}

export interface UserNodeProgress {
  nodeId: string;
  repetitions: number;
  intervalDays: number;
  easeFactor: number;
  dueAt: number;
  lastReviewedAt: number;
  lapses: number;
  lastQuality: 1 | 3 | 4 | 5;
}

export type NodeGraph = Record<string, MoveNode>;
export type PracticePhase = "ready" | "complete";

export interface PracticeState {
  mode: PracticeMode;
  openingId: string;
  lineId: string;
  rootNodeId: string;
  currentNodeId: string;
  fen: string;
  phase: PracticePhase;
  wrongAttempts: number;
  mistakes: number;
  hintTier: 0 | 1 | 2;
  feedback: LocalizedText;
  movesPlayed: string[];
  dueNodeIds: string[];
  dueNodeIndex: number;
}

export type ReviewResult = { nodeId: string; quality: 1 | 3 | 4 | 5 };
export interface PracticeTransition {
  state: PracticeState;
  review?: ReviewResult;
  acceptedAlternative?: boolean;
  mistake?: boolean;
}
