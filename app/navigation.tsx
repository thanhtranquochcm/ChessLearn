"use client";
import { useRef, useState, useEffect, type ReactNode } from "react";
import { lessonTranslations, type Lesson } from "../lib/content";
import { Icon } from "./icons";
import { useLocale } from "../src/features/localization/i18n";

const LAST_LESSON_STORAGE_KEY = "tempo-last-lesson-v1";

export function LessonMenu({
  currentId,
  lessons,
  children,
}: {
  currentId: string;
  lessons: Pick<Lesson, "id" | "title" | "chapter">[];
  children: ReactNode;
}) {
  const { locale, t } = useLocale();
  const chapters = Array.from(new Set(lessons.map((l) => l.chapter)));
  const numbered = lessons.map((lesson, i) => ({ ...lesson, number: i + 1 }));
  const [search, setSearch] = useState("");
  const [lastLessonId, setLastLessonId] = useState<string | null>(null);
  const term = search.toLowerCase().trim();
  const results = numbered.filter((l) =>
    /^\d+$/.test(term)
      ? l.number === Number(term)
      : [l.title, l.chapter, lessonTranslations[l.id]?.title, lessonTranslations[l.id]?.chapter].some((value) =>
          (value ?? "").toLowerCase().includes(term),
        ),
  );
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const validLessonIds = new Set(lessons.map((lesson) => lesson.id));
    const requestedId = new URLSearchParams(window.location.search).get(
      "lesson",
    );
    let savedId: string | null = null;
    try {
      savedId = window.localStorage.getItem(LAST_LESSON_STORAGE_KEY);
      if (requestedId && validLessonIds.has(requestedId)) {
        window.localStorage.setItem(LAST_LESSON_STORAGE_KEY, requestedId);
      }
    } catch {
      // Keep the menu usable when browser storage is unavailable.
    }
    setLastLessonId(
      requestedId && validLessonIds.has(requestedId)
        ? requestedId
        : savedId && validLessonIds.has(savedId)
          ? savedId
          : null,
    );
  }, [currentId, lessons]);
  const lastLesson = numbered.find((lesson) => lesson.id === lastLessonId);
  function reset() {
    setSearch("");
    input.current?.focus();
  }
  return (
    <section className="side-section" aria-label={t("lessonList")}>
      <div className="menu-head">
        <h2>{t("learningPath")}</h2>
        <p>
          {term ? (
            <span role="status">
                {results.length === 1
                  ? t("matchingLesson", { count: results.length })
                  : t("matchingLessons", { count: results.length })}
            </span>
          ) : (
            <>
              {t("chapterLessonCount", { chapters: chapters.length, lessons: lessons.length })}
            </>
          )}
        </p>
        {lastLesson && lastLesson.id !== currentId && (
          <a className="resume-lesson" href={`?lesson=${lastLesson.id}`}>
            <Icon name="Play" />
            {t("resumeLesson", {
              number: lastLesson.number,
              title:
                locale === "vi"
                  ? lessonTranslations[lastLesson.id]?.title ?? lastLesson.title
                  : lastLesson.title,
            })}
          </a>
        )}
        <div className="search">
          <Icon name="search" />
          <input
            ref={input}
            value={search}
            aria-label={t("searchLessons")}
            placeholder={t("searchLessons")}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button onClick={reset} aria-label={t("clearSearch")}>
              <Icon name="close" />
            </button>
          )}
        </div>
      </div>
      {!results.length && (
        <div className="empty">
          {t("noLessonsFound")} <button onClick={reset}>{t("showAllLessons")}</button>
        </div>
      )}
      {chapters.map((chapter, i) => {
        const rows = results.filter((l) => l.chapter === chapter);
        if (!rows.length) return null;
        return (
          <details
            className="chapter"
            key={chapter + term}
            open={!!term || rows.some((item) => item.id === currentId)}
          >
            <summary>
              <span className="chapter-number">
                {String(i + 1).padStart(2, "0")}
              </span>
               <span>{locale === "vi" ? lessonTranslations[rows[0].id]?.chapter ?? chapter : chapter}</span>
              <Icon name="down" />
            </summary>
            {rows.map((item) => (
              <a
                key={item.id}
                className="lesson-link"
                aria-current={item.id === currentId ? "page" : undefined}
                href={"?lesson=" + item.id}
              >
                <span className="lesson-number">
                  {String(item.number).padStart(2, "0")}
                </span>
                <span>{locale === "vi" ? lessonTranslations[item.id]?.title ?? item.title : item.title}</span>
                {item.id === currentId && <Icon name="Play" />}
              </a>
            ))}
          </details>
        );
      })}
      {children}
    </section>
  );
}

export function SectionMenu({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const { t } = useLocale();
  const drawer = useRef<HTMLDialogElement>(null);
  const [compact, setCompact] = useState(false);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 1079px)");
    const sync = () => {
      if (!media.matches) drawer.current?.close();
      setCompact(media.matches);
    };
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  function revealCurrent() {
    panel.current
      ?.querySelector("[aria-current]")
      ?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }
  useEffect(() => {
    if (!compact) revealCurrent();
  }, [compact]);
  const menu = (
    <nav ref={panel} className="menu-content" aria-label={title}>
      {children}
    </nav>
  );
  if (!compact) return <aside className="sidebar">{menu}</aside>;
  return (
    <div className="menu-trigger">
      <button
        className="subtle"
        aria-haspopup="dialog"
        onClick={() => {
          drawer.current?.showModal();
          revealCurrent();
        }}
      >
        <Icon name="list" />
        {title}
        <Icon name="down" />
      </button>
      <dialog
        className="drawer"
        ref={drawer}
        aria-label={title}
        onClick={(e) => {
          if (
            e.target === e.currentTarget &&
            e.clientX >= e.currentTarget.getBoundingClientRect().right
          )
            drawer.current?.close();
        }}
      >
        <button
          className="close"
           aria-label={t("close")}
          onClick={() => drawer.current?.close()}
        >
          <Icon name="close" />
        </button>
        {menu}
      </dialog>
    </div>
  );
}
