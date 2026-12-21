"use client";
import { useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { Chessboard } from "react-chessboard";
import { DEFAULT_POSITION, type Square } from "chess.js";
import { lessonTranslations, version, type Lesson } from "../lib/content";
import type { Puzzle } from "../lib/puzzles";
import { levelOf, levels } from "../lib/puzzle-levels";
import {
  attempt,
  continuation,
  position,
  puzzleTurn,
  result,
} from "../lib/rules";
import {
  EngineAdapter,
  engineDifficulties,
  type EngineDifficulty,
} from "../lib/engine";
import { playMoveSound, type MoveSound } from "../lib/move-sound";
import { Account, db } from "./account";
import { SectionMenu } from "./navigation";
import { Icon, Knight } from "./icons";
import { LocaleSwitcher, useLocale } from "../src/features/localization/i18n";
type Props = {
  previous?: string;
  number: number;
  count: number;
  hasNext: boolean;
  lesson?: Lesson;
  puzzle?: Puzzle;
  next: string;
  children: React.ReactNode;
};
const primaryNavigation = [
  { label: "Learn", href: "/" },
  { label: "Puzzles", href: "?puzzle=rank" },
  { label: "Play", href: "?play=bot" },
  { label: "Openings", href: "/openings" },
] as const;
export default function Studio(props: Props) {
  const { t } = useLocale();
  const [user, setUser] = useState<User | null>(null),
    [ready, setReady] = useState(!db);
  useEffect(() => {
    const subscription = db?.auth.onAuthStateChange((_, session) => {
      setUser(session?.user ?? null);
      setReady(true);
    });
    return () => subscription?.data.subscription.unsubscribe();
  }, []);
  const active = props.lesson ? "Learn" : props.puzzle ? "Puzzles" : "Play";
  return (
    <>
      <a className="skip-link" href="#practice-board">
        {t("skipToBoard")}
      </a>
      <header className="topbar">
        <a className="brand" href="/" aria-label={t("tempoHome")}>
          <Knight />
          Tempo
        </a>
        <nav className="primary-nav" aria-label={t("mainMenu")}>
          {primaryNavigation.map(({ label, href }) => (
            <a
              key={label}
              className="primary-link"
              aria-current={label === active ? "page" : undefined}
              href={href}
            >
              <Icon name={label === "Openings" ? "board" : label} />
              {label === "Learn"
                ? t("navLearn")
                : label === "Puzzles"
                  ? t("navPuzzles")
                  : label === "Play"
                    ? t("navPlay")
                    : t("navOpenings")}
            </a>
          ))}
        </nav>
        <div className="account-area">
          <Account user={user} />
          <LocaleSwitcher />
        </div>
      </header>
      <main className="practice-layout">
        <Practice
          key={
            (user?.id ?? "guest") +
            ":" +
            (props.lesson?.id ?? props.puzzle?.id ?? "bot")
          }
          {...props}
          ready={ready}
          user_id={user?.id}
        />
      </main>
    </>
  );
}
function Practice({
  children,
  lesson,
  puzzle,
  next,
  previous,
  hasNext,
  number,
  count,
  user_id,
  ready,
}: Props & { user_id?: string; ready: boolean }) {
  const { locale, t } = useLocale();
  const [flipped, setFlipped] = useState(false);
  const [coordinates, setCoordinates] = useState(true);
  const [destinations, setDestinations] = useState(true);
  const [difficulty, setDifficulty] = useState<EngineDifficulty>("beginner");
  const [difficultyReady, setDifficultyReady] = useState(false);
  const [index, step] = useState(0),
    [moves, update] = useState<string[]>([]),
    [selected, select] = useState(""),
    [note, say] = useState(""),
    [saved, status] = useState(""),
    [loading, load] = useState(!!user_id && !!lesson),
    [failed, fail] = useState(false),
    [promotion, promote] = useState(""),
    [resigned, resign] = useState(false);
  const [sound, setSound] = useState(true);
  const [notice, setNotice] = useState<{
    id: number;
    move: string;
    actor: "you" | "opponent";
    check: boolean;
    mate: boolean;
    turn: "w" | "b";
  } | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const noticeId = useRef(0);
  const announced = useRef("");
  const current = lesson?.steps[Math.min(index, lesson.steps.length - 1)],
    bot = !lesson && !puzzle;
  const lessonCopy = lesson ? lessonTranslations[lesson.id] : undefined;
  const lessonTitle =
    lessonCopy && locale === "vi" ? lessonCopy.title : lesson?.title;
  const lessonChapter =
    lessonCopy && locale === "vi" ? lessonCopy.chapter : lesson?.chapter;
  const lessonHint =
    lessonCopy && locale === "vi" ? lessonCopy.hint : lesson?.hint;
  const lessonWhy =
    lessonCopy && locale === "vi" ? lessonCopy.why : lesson?.why;
  const lessonStepText =
    lessonCopy && locale === "vi"
      ? index === 0
        ? lessonCopy.text
        : lessonCopy.task
      : current?.text;
  const puzzleTitle =
    puzzle && locale === "vi" ? puzzle.titleVi : puzzle?.title;
  const puzzleHint = puzzle && locale === "vi" ? puzzle.hintVi : puzzle?.hint;
  useEffect(() => {
    try {
      const saved = localStorage.getItem("tempo-play-difficulty");
      if (saved && Object.hasOwn(engineDifficulties, saved)) {
        setDifficulty(saved as EngineDifficulty);
      }
    } catch {}
    setDifficultyReady(true);
  }, []);
  useEffect(() => {
    if (!difficultyReady || !bot) return;
    try {
      localStorage.setItem("tempo-play-difficulty", difficulty);
    } catch {}
  }, [bot, difficulty, difficultyReady]);
  const fen = current?.fen ?? puzzle?.fen ?? DEFAULT_POSITION,
    game = position(
      fen,
      lesson && index === lesson.steps.length && current?.move
        ? [current.move]
        : moves,
    ),
    end = resigned ? "0-1" : result(game);
  const solution = puzzle && continuation(puzzle.lines, moves);
  const remaining = solution
    ? Math.ceil((solution.length - moves.length) / 2)
    : 0;
  const black = puzzle?.fen.split(" ")[1] === "b";
  const done = lesson
      ? index === lesson.steps.length
      : puzzle
        ? game.isCheckmate() || solution?.length === moves.length
        : !!end,
    thinking = bot && !done && game.turn() === "b";
  const locked =
    !ready || loading || done || thinking || (!!lesson && !current?.move);
  const history = game.history({ verbose: true });
  function toggleSound() {
    setSound((on) => {
      const next = !on;
      try {
        localStorage.setItem("tempo-move-sound", next ? "on" : "off");
      } catch {}
      return next;
    });
  }
  function announce(
    move: string,
    actor: "you" | "opponent",
    board: ReturnType<typeof position>,
  ) {
    const mate = board.isCheckmate();
    const check = !mate && board.isCheck();
    const flags = board.history({ verbose: true }).at(-1)?.flags ?? "";
    setNotice({
      id: ++noticeId.current,
      move,
      actor,
      check,
      mate,
      turn: board.turn(),
    });
    clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 2600);
    if (sound) {
      const kind: MoveSound = mate
        ? "mate"
        : check
          ? "check"
          : flags.includes("c") || flags.includes("e")
            ? "capture"
            : "move";
      playMoveSound(kind);
    }
  }
  useEffect(() => {
    try {
      setSound(localStorage.getItem("tempo-move-sound") !== "off");
    } catch {}
  }, []);
  useEffect(() => {
    setNotice(null);
    announced.current = "";
  }, [lesson?.id, puzzle?.id]);
  useEffect(() => () => clearTimeout(noticeTimer.current), []);
  useEffect(() => {
    // Lessons advance to a new position immediately, so their move notice is
    // raised by submit() instead of from the board history.
    if (lesson) return;
    if (history.length === 0) {
      setNotice(null);
      announced.current = "";
      return;
    }
    const last = history[history.length - 1];
    const signature = `${puzzle?.id ?? "bot"}:${history.length}:${last.san}`;
    if (announced.current === signature) return;
    announced.current = signature;
    const solver = puzzle ? puzzle.fen.split(" ")[1] : "w";
    announce(last.san, last.color === solver ? "you" : "opponent", game);
  }, [history.length, lesson, puzzle, sound]);
  useEffect(() => {
    if (!user_id || !db) return;
    let live = true;
    const client = db;
    async function init() {
      const profile = await client
        .from("profiles")
        .upsert({ user_id }, { ignoreDuplicates: true });
      if (live && profile.error) status(t("profileUnavailable"));
      if (lesson) {
        const { data, error } = await client
          .from("lesson_progress")
          .select("step")
          .match({ user_id, version, lesson: lesson.id })
          .maybeSingle();
        if (!live) return;
        if (error) status(t("couldNotLoadProgress"));
        else step(Math.min(data?.step ?? 0, lesson.steps.length));
        load(false);
      }
    }
    void init();
    return () => {
      live = false;
    };
  }, [user_id, lesson]);
  async function save(table: string, row: object) {
    if (!db || !user_id) return;
    status(t("saving"));
    const data = { user_id, ...row };
    const { error } = await (table === "lesson_progress"
      ? db.from(table).upsert(data)
      : db.from(table).insert(data));
    status(error ? t("saveFailed") : t("saved"));
  }
  function advance() {
    step(index + 1);
    if (index + 1 < lesson!.steps.length) update([]);
    void save("lesson_progress", {
      lesson: lesson!.id,
      version,
      step: index + 1,
    });
  }
  function play(line: string[], quit = false) {
    update(line);
    const final = position(fen, line),
      score = quit ? "0-1" : result(final);
    if (score) {
      final.setHeader("Result", score);
      void save("bot_games", { result: score, pgn: final.pgn() });
    }
  }
  useEffect(() => {
    if (!thinking || failed || !difficultyReady) return;
    const engine = new EngineAdapter();
    let live = true;
    const board = position(fen, moves);
    engine
      .move(board.fen(), difficulty)
      .then((move) => {
        if (!live) return;
        if (!attempt(board, move)) throw Error();
        play([...moves, move]);
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
      engine.cancel();
    };
  }, [thinking, moves, failed, fen, difficulty, difficultyReady]);
  function submit(raw: string) {
    if (locked) return false;
    const move = raw.trim().toLowerCase();
    select("");
    promote("");
    say("");
    if (!attempt(game, move)) {
      if (attempt(game, move + "q")) promote(move);
      else say(t("illegalMove"));
      return false;
    }
    const line = [...moves, move];
    if (lesson) {
      if (move !== current?.move) {
        say(t("legalLessonMove", { hint: lessonHint ?? lesson.hint }));
        return false;
      }
      const after = position(fen, line);
      announce(
        after.history({ verbose: true }).at(-1)?.san ?? move,
        "you",
        after,
      );
      update(line);
      advance();
    } else if (puzzle) {
      const turn = puzzleTurn(fen, puzzle.lines, moves, move);
      if (turn.outcome !== "continue")
        void save("puzzle_attempts", {
          puzzle: puzzle.id,
          version,
          moves: line,
          solved: turn.outcome === "solved",
        });
      if (turn.outcome === "retry") {
        say(t("legalTryContinuation"));
        return false;
      }
      update(turn.moves);
    } else play(line);
    return true;
  }
  const styles: Record<string, React.CSSProperties> = {};
  const lastMove = puzzle
    ? (moves.at(-1) ?? puzzle.setup)
    : history.length > 0
      ? history[history.length - 1].from + history[history.length - 1].to
      : undefined;
  if (lastMove) {
    for (const square of [lastMove.slice(0, 2), lastMove.slice(2, 4)])
      styles[square] = { boxShadow: "inset 0 0 0 80px #f1c44d66" };
  }
  if (selected) {
    styles[selected] = { backgroundColor: "#edbb51" };
    if (destinations) {
      for (const m of game.moves({ square: selected as Square, verbose: true }))
        styles[m.to] = {
          backgroundImage: "radial-gradient(#19383170 19%,transparent 21%)",
        };
    }
  }
  const label = lesson
    ? lessonChapter
    : puzzle
      ? levels[levelOf(puzzle.rating)].name +
        " · " +
        (puzzle.rating || "Unrated")
      : engineDifficulties[difficulty].label + " bot";
  const mode = lesson ? "lesson" : puzzle ? "puzzle" : "game";
  return (
    <>
      <SectionMenu
        title={lesson ? t("lessons") : puzzle ? t("puzzleList") : t("gameMenu")}
      >
        {bot ? (
          <section className="side-section play-note">
            <span className="eyebrow">{t("playAsWhite")}</span>
            <h2>{t("practiceGame")}</h2>
            <p className="section-description">
              {t("practiceDescription")} {engineDifficulties[difficulty].label}.
            </p>
            <fieldset className="board-settings difficulty-settings">
              <legend>{t("botDifficulty")}</legend>
              {Object.entries(engineDifficulties).map(([value, settings]) => (
                <label key={value}>
                  <input
                    type="radio"
                    name="bot-difficulty"
                    value={value}
                    checked={difficulty === value}
                    onChange={() => setDifficulty(value as EngineDifficulty)}
                  />
                  <span>
                    <strong>{settings.label}</strong>
                    {value === "beginner" && ` · ${t("bestForLearning")}`}
                    {value === "intermediate" && ` · ${t("moreChallenging")}`}
                    {value === "advanced" && ` · ${t("strongestOpponent")}`}
                  </span>
                </label>
              ))}
            </fieldset>
            <fieldset className="board-settings">
              <legend>{t("boardSettings")}</legend>
              <label>
                <input
                  type="checkbox"
                  checked={coordinates}
                  onChange={(e) => setCoordinates(e.target.checked)}
                />
                {t("showCoordinates")}
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={destinations}
                  onChange={(e) => setDestinations(e.target.checked)}
                />
                {t("showLegalMoves")}
              </label>
            </fieldset>
          </section>
        ) : (
          children
        )}
      </SectionMenu>
      <div className="practice-workspace">
        <div className="location">
          <span>
            {bot ? (
              t("practiceGame")
            ) : lesson ? (
              t("lessonOf", { number, count })
            ) : (
              <>
                <span className="puzzle-prefix">
                  {levels[levelOf(puzzle.rating)].name} ·{" "}
                </span>
                {number} / {count}
              </>
            )}
          </span>
          {!bot && (
            <nav className="pager" aria-label={mode + " navigation"}>
              {previous ? (
                <a href={previous} aria-label={t("previousMode", { mode })}>
                  <Icon name="left" />
                </a>
              ) : (
                <button disabled aria-label={t("previousMode", { mode })}>
                  <Icon name="left" />
                </button>
              )}
              <a
                href={next}
                aria-label={
                  hasNext
                    ? t("nextMode", { mode })
                    : lesson
                      ? t("goToPuzzles")
                      : t("playAgainstStockfish")
                }
              >
                <Icon name="right" />
              </a>
            </nav>
          )}
        </div>
        <div className="practice-body">
          <section
            className="practice-stage"
            id="practice-board"
            tabIndex={-1}
            aria-label={t("interactiveChessboard")}
          >
            <div className="board">
              <Chessboard
                options={{
                  boardOrientation: black !== flipped ? "black" : "white",
                  showNotation: coordinates,
                  darkSquareNotationStyle: { color: "#fff9e9" },
                  lightSquareNotationStyle: { color: "#326953" },
                  position: game.fen(),
                  darkSquareStyle: { backgroundColor: "#719987" },
                  lightSquareStyle: { backgroundColor: "#f4edda" },
                  squareStyles: styles,
                  allowDragging: !locked,
                  onPieceDrop: ({ sourceSquare, targetSquare }) =>
                    !!targetSquare && submit(sourceSquare + targetSquare),
                  onSquareClick: ({ square }) => {
                    if (locked) return;
                    if (game.get(square as Square)?.color === game.turn())
                      select(selected === square ? "" : square);
                    else if (selected) submit(selected + square);
                  },
                }}
              />
            </div>
            {notice && (!done || notice.mate) && (
              <div
                key={notice.id}
                className={
                  "board-notice" +
                  (notice.mate ? " mate" : notice.check ? " check" : "")
                }
                role="status"
                aria-live="polite"
              >
                <span className="board-notice-mark" aria-hidden="true">
                  {notice.mate ? "×" : notice.check ? "!" : "•"}
                </span>
                <span className="board-notice-text">
                  <strong>
                    {notice.actor === "you"
                      ? t("youPlayed", { move: notice.move })
                      : t("opponentPlayed", {
                          side: bot ? "Stockfish" : t("opponent"),
                          move: notice.move,
                        })}
                  </strong>
                  <span>
                    {notice.mate
                      ? t("checkmate")
                      : (notice.check ? t("checkNotice") + " · " : "") +
                        (notice.turn === "w"
                          ? t("whiteToMove")
                          : t("blackToMove"))}
                  </span>
                </span>
              </div>
            )}
            <div className="board-controls">
              <span className="turn">
                <i
                  className={
                    (game.turn() === "b" ? "black" : "") +
                    (notice ? " pulse" : "")
                  }
                />
                {done
                  ? t("finished")
                  : lesson && !current?.move
                    ? t("studyPosition")
                    : game.turn() === "w"
                      ? t("whiteToMove")
                      : t("blackToMove")}
              </span>
              <div className="board-actions">
                <button
                  aria-pressed={sound}
                  aria-label={t("moveSound")}
                  className="subtle sound-toggle-button"
                  title={t("moveSound")}
                  onClick={toggleSound}
                >
                  <Icon name={sound ? "sound" : "muted"} />
                </button>
                <button
                  aria-pressed={flipped}
                  className="subtle flip-board-button"
                  onClick={() => setFlipped(!flipped)}
                >
                  <Icon name="flip" />
                  {t("flipBoard")}
                </button>
              </div>
            </div>
          </section>
          <aside className="coach-panel" aria-label={t("practiceInstructions")}>
            <article className="coach-card">
              <div className="coach-heading">
                <Icon name={lesson ? "Learn" : puzzle ? "Puzzles" : "Play"} />
                {label}
              </div>
              {lesson && (
                <div
                  className="steps"
                  role="progressbar"
                  aria-label={t("lessonProgress")}
                  aria-valuemin={0}
                  aria-valuemax={lesson.steps.length}
                  aria-valuenow={index}
                  aria-valuetext={
                    done
                      ? t("complete")
                      : t("stepOf", {
                          step: index + 1,
                          count: lesson.steps.length,
                        })
                  }
                >
                  {lesson.steps.map((_, i) => (
                    <span
                      key={i}
                      className={
                        i < index ? "filled" : i === index ? "current" : ""
                      }
                    />
                  ))}
                </div>
              )}
              <h1>{lessonTitle ?? puzzleTitle ?? "Play Stockfish"}</h1>
              <div aria-live="polite">
                <p className={done ? "complete" : ""}>
                  {loading || !ready
                    ? "Loading…"
                    : done
                      ? lesson
                        ? t("lessonComplete")
                        : puzzle
                          ? game.isCheckmate()
                            ? t("checkmatePuzzleSolved")
                            : t("puzzleSolved")
                          : (resigned
                              ? t("youResigned")
                              : game.isCheckmate()
                                ? t("checkmate")
                                : t("draw")) +
                            " · " +
                            end
                      : (lessonStepText ??
                        (puzzle
                          ? (black ? t("black") : t("white")) +
                            " " +
                            t("toMove") +
                            ". " +
                            (puzzle.theme === "mate"
                              ? puzzle.sourceId && moves.length === 0
                                ? t("findCheckmate")
                                : t("mateIn", { count: remaining })
                              : remaining === 1
                                ? t("findBestMove")
                                : t("findBestLine", { count: remaining }))
                          : failed
                            ? t("engineUnavailable")
                            : thinking
                              ? t("stockfishThinking")
                              : game.isCheck()
                                ? t("checkWhiteToMove")
                                : t("youPlayWhite")))}
                </p>
                {lesson && done && <p className="why">{lessonWhy}</p>}
                {note && <p className="feedback">{note}</p>}
                {game.history().length > 0 && (
                  <div className="history">{game.history().join("  ")}</div>
                )}
              </div>
              {done && !bot ? (
                <a className="action" href={next}>
                  {t("continue")} <Icon name="arrow" />
                </a>
              ) : lesson && !current?.move ? (
                <button
                  className="try-it"
                  disabled={!ready || loading}
                  onClick={advance}
                >
                  {t("tryIt")} <Icon name="arrow" />
                </button>
              ) : (
                !locked && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      submit(String(new FormData(e.currentTarget).get("move")));
                      e.currentTarget.reset();
                    }}
                  >
                    <input
                      name="move"
                      aria-label={t("moveInput")}
                      placeholder={lesson || puzzle ? t("fromTo") : "e2e4"}
                      required
                      maxLength={5}
                    />
                    <button>{t("move")}</button>
                  </form>
                )
              )}
              {lesson && !locked && current?.move && (
                <div className="study-tools">
                  <details>
                    <summary>{t("showHint")}</summary>
                    <p>{lessonHint}</p>
                    <details>
                      <summary>{t("revealMove")}</summary>
                      <p>
                        {t("move")} {current.move}. {lessonWhy}
                      </p>
                    </details>
                  </details>
                  <details>
                    <summary>{t("reviewIdea")}</summary>
                    <p>
                      {lessonCopy && locale === "vi"
                        ? lessonCopy.text
                        : lesson.steps[0].text}
                    </p>
                  </details>
                </div>
              )}
              {promotion && (
                <div className="promotion">
                  Promote to{" "}
                  {["queen", "rook", "bishop", "knight"].map((p, i) => (
                    <button
                      key={p}
                      onClick={() => submit(promotion + "qrbn"[i])}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              )}
              {failed && (
                <button onClick={() => fail(false)}>{t("retry")}</button>
              )}
              {puzzle && !done && (
                <div className="study-tools" key={moves.length}>
                  <details>
                    <summary>{t("showHint")}</summary>
                    <p>
                      {puzzleHint}{" "}
                      {puzzle.sourceId &&
                        "Look at the piece on " +
                          solution[moves.length].slice(0, 2) +
                          "."}
                    </p>
                    <details>
                      <summary>{t("revealMove")}</summary>
                      <p>Play {solution[moves.length]}.</p>
                    </details>
                  </details>
                </div>
              )}
              {bot && !done && moves.length > 0 && (
                <button
                  className="plain"
                  onClick={() => {
                    resign(true);
                    fail(false);
                    play(moves, true);
                  }}
                >
                  {locale === "vi" ? "Xin thua" : "Resign"}
                </button>
              )}
              {(bot || moves.length > 0 || done) && (
                <button
                  className="plain"
                  onClick={() => {
                    step(0);
                    update([]);
                    say("");
                    select("");
                    promote("");
                    fail(false);
                    resign(false);
                  }}
                >
                  {bot ? t("newGame") : t("restart")}
                </button>
              )}
              <div role="status">{saved}</div>
              {puzzle?.sourceId && (
                <a
                  className="puzzle-source"
                  href={"https://lichess.org/training/" + puzzle.sourceId}
                  target="_blank"
                  rel="noreferrer"
                >
                  Lichess puzzle #{puzzle.sourceId}
                </a>
              )}
            </article>
            {!done && (
              <div className="tip">
                <Icon name="board" />
                <div>
                  <strong>
                    {lesson && !current?.move
                      ? t("boardGuide")
                      : t("makingAMove")}
                  </strong>
                  <p>
                    {lesson && !current?.move
                      ? t("unlockBoard")
                      : t("moveInstructions")}
                  </p>
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>
    </>
  );
}
