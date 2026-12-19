"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Chess, type Square } from "chess.js";
import { Chessboard, type Arrow } from "react-chessboard";
import { LocaleSwitcher, useLocale } from "../../localization/i18n";
import { allOpeningLines, openingLines, openings } from "../data/openingData";
import {
  buildOpeningGraph,
  createPracticeState,
  currentNode,
  getOpeningMasteryPercent,
  requestHint,
  submitUserMove,
} from "../engine/practiceEngine";
import { hintForTier } from "../engine/moveValidator";
import { SrsScheduler } from "../engine/srsScheduler";
import type {
  OpeningDifficulty,
  OpeningMeta,
  OpeningSide,
  PracticeMode,
  PracticeState,
  UserNodeProgress,
} from "../types/opening.types";

const difficultyOrder: OpeningDifficulty[] = [
  "beginner",
  "intermediate",
  "advanced",
];

function labelForDifficulty(
  difficulty: OpeningDifficulty,
  locale: "en" | "vi",
): string {
  const labels = {
    beginner: { en: "Beginner", vi: "Mới bắt đầu" },
    intermediate: { en: "Intermediate", vi: "Trung bình" },
    advanced: { en: "Advanced", vi: "Nâng cao" },
  };
  return labels[difficulty][locale];
}

function localizedName(opening: OpeningMeta, locale: "en" | "vi") {
  return locale === "vi" ? opening.nameVi : opening.name;
}

function localizedSummary(opening: OpeningMeta, locale: "en" | "vi") {
  return locale === "vi" ? opening.summaryVi : opening.summary;
}

export default function OpeningPractice() {
  const { locale, t } = useLocale();
  const graph = useMemo(() => buildOpeningGraph(allOpeningLines), []);
  const scheduler = useRef<SrsScheduler | null>(null);
  if (!scheduler.current) scheduler.current = new SrsScheduler();
  const [progress, setProgress] = useState<Record<string, UserNodeProgress>>(
    {},
  );
  const [side, setSide] = useState<OpeningSide | "all">("all");
  const [difficulty, setDifficulty] = useState<OpeningDifficulty | "all">(
    "all",
  );
  const [minimumMastery, setMinimumMastery] = useState(0);
  const [selectedId, setSelectedId] = useState(openings[0]?.id ?? "");
  const [lineId, setLineId] = useState(openings[0]?.lineIds[0] ?? "");
  const [mode, setMode] = useState<PracticeMode>("learn");
  const [practice, setPractice] = useState<PracticeState | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [selectedSquare, setSelectedSquare] = useState("");

  useEffect(() => {
    setProgress(scheduler.current?.getAllProgress() ?? {});
  }, []);

  const visibleOpenings = openings.filter((opening) => {
    if (side !== "all" && opening.side !== side) return false;
    if (difficulty !== "all" && opening.difficulty !== difficulty) return false;
    return getOpeningMasteryPercent(opening, graph, progress) >= minimumMastery;
  });
  const selectedOpening =
    visibleOpenings.find((opening) => opening.id === selectedId) ??
    visibleOpenings[0];
  const selectedLines =
    selectedOpening?.lineIds.map((id) => openingLines[id]).filter(Boolean) ??
    [];
  const selectedLine =
    selectedLines.find((line) => line.id === lineId) ?? selectedLines[0];
  const activeNode = practice ? currentNode(practice, graph) : undefined;
  const activeExpected =
    practice && activeNode
      ? (activeNode.expectedByLine?.[practice.lineId] ?? activeNode.expectedUci)
      : activeNode?.expectedUci;
  const boardGame = practice ? new Chess(practice.fen) : null;
  const hint =
    practice && activeNode && practice.hintTier > 0
      ? hintForTier(activeNode, practice.hintTier as 1 | 2, activeExpected)
      : null;
  const arrows: Arrow[] =
    activeNode &&
    practice &&
    (practice.mode === "learn" || practice.mode === "guided")
      ? [
          {
            startSquare: activeExpected!.slice(0, 2),
            endSquare: activeExpected!.slice(2, 4),
            color: "#d9a84e",
          },
        ]
      : (hint?.arrows.map((arrow) => ({
          startSquare: arrow.from,
          endSquare: arrow.to,
          color: arrow.color ?? "#d9a84e",
        })) ?? []);
  const highlights =
    hint?.highlights ??
    (practice?.mode === "learn" ? (activeNode?.highlights ?? []) : []);

  function startPractice(nextMode = mode, nextLine = selectedLine) {
    if (!selectedOpening || !nextLine) return;
    const due =
      nextMode === "srs_review"
        ? (scheduler.current?.getDueNodes(selectedOpening.id) ?? [])
        : [];
    setMode(nextMode);
    setLineId(nextLine.id);
    setPractice(
      createPracticeState(selectedOpening, nextLine, graph, nextMode, due),
    );
    setSelectedSquare("");
  }

  function selectOpening(opening: OpeningMeta) {
    const nextLine = openingLines[opening.lineIds[0]];
    setSelectedId(opening.id);
    setLineId(nextLine?.id ?? "");
    setPractice(null);
    setSelectedSquare("");
  }

  function changeMode(nextMode: PracticeMode) {
    if (
      nextMode === "srs_review" &&
      !scheduler.current?.getDueNodes(selectedOpening?.id).length
    ) {
      setMode(nextMode);
      setPractice(null);
      return;
    }
    startPractice(nextMode, selectedLine);
  }

  function submit(uci: string): boolean {
    if (!practice) return false;
    const transition = submitUserMove(practice, graph, uci, {
      progress,
      now: Date.now(),
    });
    setPractice(transition.state);
    setSelectedSquare("");
    if (transition.review) {
      const updated = scheduler.current!.recordReview(
        transition.review.nodeId,
        transition.review.quality,
      );
      setProgress((current) => ({ ...current, [updated.nodeId]: updated }));
    }
    return transition.state.phase !== "complete";
  }

  function onSquareClick(square: string) {
    if (!practice || !boardGame || practice.phase === "complete") return;
    if (boardGame.get(square as Square)?.color === boardGame.turn()) {
      setSelectedSquare(selectedSquare === square ? "" : square);
    } else if (selectedSquare) {
      submit(selectedSquare + square);
    }
  }

  return (
    <>
      <header className="topbar opening-topbar">
        <a className="brand" href="/" aria-label={t("tempoHome")}>
          ♘ Tempo
        </a>
        <nav className="primary-nav" aria-label={t("mainMenu")}>
          <a className="primary-link" href="/">
            {t("navLearn")}
          </a>
          <a className="primary-link" href="/?puzzle=rank">
            {t("navPuzzles")}
          </a>
          <a className="primary-link" href="/?play=bot">
            {t("navPlay")}
          </a>
          <a className="primary-link" aria-current="page" href="/openings">
            {t("navOpenings")}
          </a>
        </nav>
        <div className="account-area">
          <LocaleSwitcher />
        </div>
      </header>
      <main className="opening-page">
        <section className="opening-hero">
          <div>
            <span className="eyebrow">
              {t("openingCollectionLabel", { count: openings.length })}
            </span>
            <h1>{t("openingsTitle")}</h1>
            <p>{t("openingsSubtitle")}</p>
          </div>
          {selectedOpening && (
            <div className="opening-due-card">
              <strong>
                {t("openingMastery", {
                  percent: getOpeningMasteryPercent(
                    selectedOpening,
                    graph,
                    progress,
                  ),
                })}
              </strong>
              <span>
                {t("dueCount", {
                  count:
                    scheduler.current?.getDueNodes(selectedOpening.id).length ??
                    0,
                })}
              </span>
            </div>
          )}
        </section>
        <section className="opening-filters" aria-label={t("openingCatalog")}>
          <label>
            <span>{t("sideFilter")}</span>
            <select
              value={side}
              onChange={(event) =>
                setSide(event.target.value as OpeningSide | "all")
              }
            >
              <option value="all">{t("allSides")}</option>
              <option value="white">{t("white")}</option>
              <option value="black">{t("black")}</option>
            </select>
          </label>
          <label>
            <span>{t("difficultyFilter")}</span>
            <select
              value={difficulty}
              onChange={(event) =>
                setDifficulty(event.target.value as OpeningDifficulty | "all")
              }
            >
              <option value="all">{t("allDifficulties")}</option>
              {difficultyOrder.map((value) => (
                <option key={value} value={value}>
                  {labelForDifficulty(value, locale)}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>{t("masteryFilter")}</span>
            <select
              value={minimumMastery}
              onChange={(event) =>
                setMinimumMastery(Number(event.target.value))
              }
            >
              {[0, 25, 50, 75, 100].map((value) => (
                <option key={value} value={value}>
                  {value}%
                </option>
              ))}
            </select>
          </label>
        </section>
        <div className="opening-layout">
          <aside
            id="opening-catalog"
            className="opening-catalog"
            aria-label={t("openingCatalog")}
          >
            <div className="opening-catalog-header">
              <h2>{t("openingCatalog")}</h2>
              <span>
                {visibleOpenings.length}/{openings.length}
              </span>
            </div>
            <div className="opening-card-list">
              {visibleOpenings.map((opening) => {
                const mastery = getOpeningMasteryPercent(
                  opening,
                  graph,
                  progress,
                );
                const selected = opening.id === selectedOpening?.id;
                return (
                  <button
                    key={opening.id}
                    aria-pressed={selected}
                    className={`opening-card ${selected ? "selected" : ""}`}
                    onClick={() => selectOpening(opening)}
                  >
                    <span className="opening-card-top">
                      <strong>{localizedName(opening, locale)}</strong>
                      <small>
                        {opening.side === "white" ? t("white") : t("black")} ·{" "}
                        {opening.eco}
                      </small>
                    </span>
                    <span className="opening-card-summary">
                      {localizedSummary(opening, locale)}
                    </span>
                    <span className="opening-card-bottom">
                      <small>
                        {labelForDifficulty(opening.difficulty, locale)}
                      </small>
                      <span className="mastery-bar">
                        <i style={{ width: `${mastery}%` }} />
                      </span>
                      <small>{mastery}%</small>
                    </span>
                  </button>
                );
              })}
              {!visibleOpenings.length && (
                <p className="opening-empty" role="status">
                  {t("noOpeningsFound")}
                </p>
              )}
            </div>
          </aside>
          <section
            className="opening-practice-panel"
            aria-label={t("practiceOpening")}
          >
            {selectedOpening && selectedLine ? (
              <>
                <div className="opening-panel-heading">
                  <div>
                    <span className="eyebrow">
                      {selectedOpening.eco} ·{" "}
                      {selectedOpening.side === "white"
                        ? t("white")
                        : t("black")}
                    </span>
                    <h2>{localizedName(selectedOpening, locale)}</h2>
                    <p>{localizedSummary(selectedOpening, locale)}</p>
                  </div>
                  <a className="subtle" href="#opening-catalog">
                    {t("backToCatalog")}
                  </a>
                </div>
                <div className="opening-controls">
                  <label>
                    <span>{t("line")}</span>
                    <select
                      value={selectedLine.id}
                      onChange={(event) => {
                        setLineId(event.target.value);
                        setPractice(null);
                      }}
                    >
                      {selectedLines.map((line) => (
                        <option key={line.id} value={line.id}>
                          {locale === "vi" ? line.nameVi : line.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>{t("mode")}</span>
                    <select
                      value={mode}
                      onChange={(event) =>
                        changeMode(event.target.value as PracticeMode)
                      }
                    >
                      <option value="learn">{t("modeLearn")}</option>
                      <option value="guided">{t("modeGuided")}</option>
                      <option value="drill">{t("modeDrill")}</option>
                      <option value="srs_review">{t("modeSrsReview")}</option>
                    </select>
                  </label>
                  <button className="action" onClick={() => startPractice()}>
                    {practice ? t("restart") : t("practiceOpening")}
                  </button>
                </div>
                {mode === "srs_review" && !practice && (
                  <p className="opening-empty">{t("noDueReviews")}</p>
                )}
                {practice && activeNode && boardGame && (
                  <div className="opening-board-layout">
                    <div className="opening-board-column">
                      <div className="opening-board">
                        <Chessboard
                          options={{
                            boardOrientation: flipped
                              ? selectedOpening.side === "white"
                                ? "black"
                                : "white"
                              : selectedOpening.side,
                            position: practice.fen,
                            arrows,
                            squareStyles: Object.fromEntries(
                              highlights.map((square) => [
                                square,
                                { boxShadow: "inset 0 0 0 80px #d9a84e88" },
                              ]),
                            ),
                            allowDragging: practice.phase !== "complete",
                            onPieceDrop: ({ sourceSquare, targetSquare }) =>
                              !!targetSquare &&
                              submit(sourceSquare + targetSquare),
                            onSquareClick: ({ square }) =>
                              onSquareClick(square),
                          }}
                        />
                      </div>
                      <div className="board-controls">
                        <span className="turn">
                          <i
                            className={boardGame.turn() === "b" ? "black" : ""}
                          />
                          {practice.phase === "complete"
                            ? t("complete")
                            : boardGame.turn() === "w"
                              ? t("whiteToMove")
                              : t("blackToMove")}
                        </span>
                        <button
                          className="subtle"
                          onClick={() => setFlipped((value) => !value)}
                        >
                          {t("flipBoard")}
                        </button>
                      </div>
                    </div>
                    <aside className="opening-coach-card">
                      <span className="eyebrow">
                        {locale === "vi"
                          ? selectedLine.nameVi
                          : selectedLine.name}
                      </span>
                      <h3>
                        {practice.phase === "complete"
                          ? t("lineComplete")
                          : t("chooseMove")}
                      </h3>
                      <p
                        className={
                          practice.phase === "complete" ? "complete" : ""
                        }
                      >
                        {practice.feedback[locale] ||
                          (locale === "vi"
                            ? activeNode.explanation.vi
                            : activeNode.explanation.en)}
                      </p>
                      <div className="opening-stats">
                        <span>
                          {t("dueCount", { count: practice.dueNodeIds.length })}
                        </span>
                        <span>
                          {practice.mistakes}{" "}
                          {locale === "vi" ? "lỗi" : "mistakes"}
                        </span>
                      </div>
                      <button
                        className="hint-button"
                        onClick={() =>
                          setPractice(requestHint(practice, activeNode))
                        }
                      >
                        {t("hint")} {practice.hintTier}/2
                      </button>
                      <h4>{t("explanation")}</h4>
                      <p>
                        {locale === "vi"
                          ? activeNode.explanation.vi
                          : activeNode.explanation.en}
                      </p>
                      <div className="opening-history">
                        {practice.movesPlayed.join(" · ")}
                      </div>
                    </aside>
                  </div>
                )}
              </>
            ) : (
              <p className="opening-empty" role="status">
                {t("noOpeningsFound")}
              </p>
            )}
          </section>
        </div>
      </main>
    </>
  );
}
