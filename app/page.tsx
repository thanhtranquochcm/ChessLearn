import { lessons } from "../lib/content";
import { puzzleIndex, puzzles } from "../lib/puzzles";
import { levelOf, puzzleUrl } from "../lib/puzzle-levels";
import { LessonMenu } from "./navigation";
import { PuzzleMenu } from "./puzzle-menu";
import Studio from "./studio";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    lesson?: string;
    puzzle?: string;
    play?: string;
    theme?: string;
  }>;
}) {
  const query = await searchParams;
  const puzzle = puzzles.find((item) => item.id === query.puzzle);
  const lesson =
    query.play || puzzle
      ? undefined
      : (lessons.find((item) => item.id === query.lesson) ?? lessons[0]);
  const theme =
    puzzle && query.theme === puzzle.theme ? puzzle.theme : undefined;
  const practice = theme
    ? puzzles.filter((item) => item.theme === theme)
    : puzzles;
  const list = lesson ? lessons : puzzle ? practice : [];
  // Continue across levels, but number the board within the selected menu group.
  const group = puzzle
    ? practice.filter((item) => levelOf(item.rating) === levelOf(puzzle.rating))
    : lessons;
  const current = lesson ?? puzzle;
  const url = (id: string) => (lesson ? "?lesson=" + id : puzzleUrl(id, theme));

  const index = list.findIndex((item) => item === current);
  const next = list[index + 1];
  const previous = list[index - 1];
  return (
    <Studio
      lesson={lesson}
      puzzle={puzzle}
      number={group.findIndex((item) => item === current) + 1}
      count={group.length}
      hasNext={!!next}
      previous={previous ? url(previous.id) : undefined}
      next={next ? url(next.id) : lesson ? "?puzzle=rank" : "?play=bot"}
    >
      {lesson ? (
        <LessonMenu
          currentId={lesson.id}
          lessons={lessons.map(({ id, chapter, title }) => ({
            id,
            chapter,
            title,
          }))}
        >
          <details className="curriculum-note">
            <summary>About this learning path</summary>
            <p>
              Its structure was informed by{" "}
              <a
                href="https://www.chess-steps.eu/chess-steps-explained"
                target="_blank"
                rel="noreferrer"
              >
                Chess Steps
              </a>
              ,{" "}
              <a
                href="https://www.chesskid.com/learn"
                target="_blank"
                rel="noreferrer"
              >
                ChessKid
              </a>
              , and{" "}
              <a
                href="https://www.chessable.com/"
                target="_blank"
                rel="noreferrer"
              >
                Chessable
              </a>
              . All lessons and board positions here are original.
            </p>
          </details>
        </LessonMenu>
      ) : puzzle ? (
        <PuzzleMenu
          entries={puzzleIndex}
          currentId={puzzle.id}
          initialTheme={theme}
        />
      ) : null}
    </Studio>
  );
}
