"use client";
import { useState } from "react";
import type { PuzzleEntry } from "../lib/puzzles";
import {
  levels,
  levelOf,
  themeNames,
  type Theme,
  puzzleUrl,
} from "../lib/puzzle-levels";
import { Icon } from "./icons";
import { useLocale } from "../src/features/localization/i18n";

const pageSize = 10;

export function PuzzleMenu({
  entries,
  currentId,
  initialTheme,
}: {
  entries: PuzzleEntry[];
  currentId: string;
  initialTheme?: Theme;
}) {
  const { locale, t } = useLocale();
  const active = entries.find((item) => item.id === currentId)!;
  const [level, setLevel] = useState(levelOf(active.rating));
  const [theme, setTheme] = useState(initialTheme);
  const filtered = theme
    ? entries.filter((item) => item.theme === theme)
    : entries;
  const groups = levels.map(() => [] as PuzzleEntry[]);
  for (const item of filtered) groups[levelOf(item.rating)].push(item);
  const rows = groups[level];
  const [page, setPage] = useState<number | null>(null);
  const currentPage =
    page ?? Math.floor(Math.max(0, rows.indexOf(active)) / pageSize);
  const start = currentPage * pageSize;
  const end = Math.min(rows.length, start + pageSize);

  const translatedLevel = (i: number) =>
    ["ratingBeginner", "ratingEasy", "ratingIntermediate", "ratingAdvanced", "ratingExpert"][i - 1]
      ? t(["ratingBeginner", "ratingEasy", "ratingIntermediate", "ratingAdvanced", "ratingExpert"][i - 1] as any)
      : t("puzzleLibrary");
  const translatedTheme = (themeKey: Theme) => {
    const map: Record<Theme, Parameters<typeof t>[0]> = {
      mate: "themeMate",
      deflection: "themeDeflection",
      discoveredAttack: "themeDiscoveredAttack",
      fork: "themeFork",
      hangingPiece: "themeHangingPiece",
      pin: "themePin",
      promotion: "themePromotion",
      skewer: "themeSkewer",
    };
    return t(map[themeKey]);
  };
  return (
    <section className="side-section puzzle-list" aria-label={t("puzzleLibrary")}>
      <div className="menu-head">
        <h2>{t("puzzleLibrary")}</h2>
        <p>
          {t("puzzlesCount", { count: filtered.length.toLocaleString("en-US") })} ·{" "}
          <a
            href="https://database.lichess.org/#puzzles"
            target="_blank"
            rel="noreferrer"
          >
            {t("lichessRatings")}
          </a>
        </p>
        <select
          aria-label={t("filterByTheme")}
          value={theme ?? ""}
          onChange={(e) => {
            const value = e.target.value as Theme | "";
            setTheme(value || undefined);
            if (level === 0 && value && value !== "mate") setLevel(1);
            setPage(null);
          }}
        >
          <option value="">{t("allThemes")}</option>
          {Object.entries(themeNames).map(([value, name]) => (
            <option key={value} value={value}>
              {translatedTheme(value as Theme)}
            </option>
          ))}
        </select>
      </div>
      <div role="group" aria-label={t("difficulty")} className="difficulty">
        {levels.map(({ name, range }, i) => (
          <button
            key={name}
            aria-pressed={level === i}
            disabled={!groups[i].length}
            onClick={() => {
              setLevel(i);
              setPage(null);
            }}
          >
            {i === 0 ? t("puzzleLibrary") : translatedLevel(i)}
            <small>{range}</small>
          </button>
        ))}
      </div>
      <div className="puzzle-pages">
        <span role="status">
          {level === 0 ? t("puzzleLibrary") : translatedLevel(level)}{" "}
          <small>
            {start + 1}–{end} of {rows.length}
          </small>
        </span>
        {rows.length > pageSize && (
          <div className="pager">
            <button
            aria-label={t("previousPuzzlePage")}
              disabled={!start}
              onClick={() => setPage(currentPage - 1)}
            >
              <Icon name="left" />
            </button>
            <button
              aria-label={t("nextPuzzlePage")}
              disabled={end === rows.length}
              onClick={() => setPage(currentPage + 1)}
            >
              <Icon name="right" />
            </button>
          </div>
        )}
      </div>
      {rows.slice(start, end).map((item, i) => (
        <a
          key={item.id}
          className="puzzle-link"
          href={puzzleUrl(item.id, theme)}
          aria-current={item.id === currentId ? "page" : undefined}
        >
          <span className="lesson-number">
            {String(start + i + 1).padStart(2, "0")}
          </span>
          <span className="lesson-name">
            {locale === "vi" ? item.titleVi : item.title}
            <small>{item.black ? t("black") : t("white")} {t("toMove")}</small>
          </span>
          {item.rating ? (
            <span className="rating" aria-label={"Rating " + item.rating}>
              {item.rating}
            </span>
          ) : (
            <Icon name="right" />
          )}
        </a>
      ))}
    </section>
  );
}
