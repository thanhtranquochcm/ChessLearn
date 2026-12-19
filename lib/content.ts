import { Chess } from "chess.js";
import course from "./course.json";
import courseVi from "./course.vi.json";
export type LessonStep = { fen: string; text: string; move?: string };
export type Lesson = {
  id: string;
  title: string;
  chapter: string;
  hint: string;
  why: string;
  steps: LessonStep[];
};
export type LessonTranslation = {
  title: string;
  chapter: string;
  hint: string;
  why: string;
  text: string;
  task: string;
};
export type Warmup = {
  id: string;
  title: string;
  fen: string;
  lines: string[][];
  hint: string;
};
export const version = 1;
export const lessons: Lesson[] = course.map(
  ({ id, title, chapter, hint, why, text, setup, task, move }) => {
    let game: Chess;
    if (setup === "start") game = new Chess();
    else if (setup.includes("/"))
      game = new Chess(
        setup.split(" ").length === 1 ? setup + " w - - 0 1" : setup,
      );
    else {
      game = new Chess();
      for (const san of setup.split(" ")) game.move(san);
    }
    const fen = game.fen();
    return {
      id,
      title,
      chapter,
      hint,
      why,
      steps: [
        { fen, text },
        { fen, text: task, move },
      ],
    };
  },
);
export const lessonTranslations = Object.fromEntries(
  course.map((item, index) => [item.id, courseVi[index]]),
) as Record<string, LessonTranslation>;
export const warmups: Warmup[] = [
  {
    id: "rank",
    title: "Back rank mate",
    fen: "6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1",
    lines: [["a1a8"]],
    hint: "The black pawns block every escape to the seventh rank.",
  },
  {
    id: "queen",
    title: "Queen and king",
    fen: "7k/8/5KQ1/8/8/8/8/8 w - - 0 1",
    lines: [["g6g7"]],
    hint: "Your king can protect the queen on g7.",
  },
  {
    id: "ladder",
    title: "Ladder mate",
    fen: "5k2/8/8/8/8/8/R6R/4K3 w - - 0 1",
    lines: [
      ["a2a7", "f8e8", "h2h8"],
      ["h2h7", "f8e8", "a2a8"],
    ],
    hint: "Use one rook to cut off the seventh rank, then check with the other.",
  },
];
