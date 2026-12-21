import { test, expect } from "@playwright/test";
import { lessons } from "../lib/content";
import { puzzles } from "../lib/puzzles";

async function viewportOverflow(page: import("@playwright/test").Page) {
  return page.evaluate(() => {
    const textSelectors = [
      ".primary-link",
      ".account-area > small",
      ".account-area > button",
      ".location > span",
      ".resume-lesson",
      ".menu-head h2",
      ".chapter > summary",
      ".lesson-link",
      ".puzzle-link",
      ".board-actions button",
      ".board-notice-text",
      ".coach-card h1",
      ".coach-card p",
      ".coach-card button",
      ".opening-hero h1",
      ".opening-hero p",
      ".opening-due-card",
      ".opening-card-top strong",
      ".opening-card-top small",
      ".opening-panel-heading h2",
      ".opening-panel-heading p",
      ".opening-controls label",
      ".opening-coach-card h3",
      ".opening-coach-card p",
      ".opening-stats span",
      ".opening-history",
      "footer a",
    ].join(",");
    const textOverflow = Array.from(document.querySelectorAll(textSelectors))
      .filter((element) => {
        const style = getComputedStyle(element);
        return (
          element.clientWidth > 0 &&
          element.scrollWidth > element.clientWidth + 1 &&
          !["hidden", "clip", "auto", "scroll"].includes(style.overflowX)
        );
      })
      .map((element) => ({
        selector:
          element.tagName.toLowerCase() +
          (typeof element.className === "string" && element.className
            ? "." + element.className.trim().replace(/\s+/g, ".")
            : ""),
        text: (element.textContent ?? "").trim().slice(0, 100),
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
      }));
    const footer = document.querySelector("footer")?.getBoundingClientRect();
    const practiceLayout = document
      .querySelector(".practice-layout")
      ?.getBoundingClientRect();
    const board = document
      .querySelector(".board, .opening-board")
      ?.getBoundingClientRect();
    return {
      viewportWidth: innerWidth,
      viewportHeight: innerHeight,
      documentWidth: document.documentElement.scrollWidth,
      documentHeight: document.documentElement.scrollHeight,
      footerBottom: footer ? Math.round(footer.bottom) : null,
      footerTop: footer ? Math.round(footer.top) : null,
      practiceWidth: practiceLayout ? Math.round(practiceLayout.width) : null,
      boardRight: board ? Math.round(board.right) : null,
      boardBottom: board ? Math.round(board.bottom) : null,
      boardFitsAboveFooter:
        !board ||
        !footer ||
        (board.right <= innerWidth + 1 && board.bottom <= footer.top + 1),
      textOverflow,
    };
  });
}

test("all guided lessons can be completed", async ({ page }) => {
  test.setTimeout(90000);
  await page.goto("/?lesson=promote");
  await page.getByRole("button", { name: /Try it/ }).click();
  await page.getByText("Show hint").click();
  await page.getByText("Reveal the move").click();
  await expect(page.getByText(/Move c7c8q/)).toBeVisible();
  await page.locator("input[name=move]").fill("c7c8n");
  await page.locator("input[name=move]").press("Enter");
  await expect(page.getByText(/That move is legal/)).toBeVisible();
  await page.goto("/?lesson=squares");
  for (const [index, lesson] of lessons.entries()) {
    await expect(
      page.getByRole("heading", { name: lesson.title }),
    ).toBeVisible();
    await page.getByRole("button", { name: /Try it/ }).click();
    const input = page.locator('input[name="move"]');
    await input.fill(lesson.steps.at(-1)!.move!);
    await input.press("Enter");
    await expect(
      page.getByText("Lesson complete!", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(lesson.why, { exact: true })).toBeVisible();
    if (index < lessons.length - 1)
      await page.getByRole("link", { name: /Continue/ }).click();
  }
});
for (const width of [1280, 375])
  test("practice " + width, async ({ browser }) => {
    const page = await browser.newPage({
      viewport: { width, height: 820 },
      hasTouch: width === 375,
    });
    await page.goto("/");
    await page.getByRole("button", { name: "Try it" }).click();
    const move = async (value: string) => {
      const input = page.locator('input[name="move"]');
      await input.fill(value);
      await input.press("Enter");
    };
    await move("e2e4");
    await expect(page.getByText("Lesson complete!")).toBeVisible();
    await page.getByText("Puzzles", { exact: true }).click();
    await move("a1a8");
    await expect(page.getByText(/Puzzle solved/)).toBeVisible();
    await page.getByText("Play", { exact: true }).click();
    await move("e2e4");
    await expect(page.locator(".history")).toHaveText(/e4 +.+/, {
      timeout: 15000,
    });
    await page.getByText("Resign").click();
    await expect(page.getByText(/resigned/)).toBeVisible();
    const restart = page.getByRole("button", { name: "New game" });
    await restart.click();
    await move("d2d4");
    await restart.click();
    await expect.poll(() => page.workers().length).toBe(0);
    await expect(page.locator(".history")).toHaveCount(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    await page.close();
  });

test("desktop layouts fit the viewport and keep text inside its boxes", async ({
  browser,
}) => {
  test.setTimeout(90000);
  const viewports = [
    { width: 1280, height: 720 },
    { width: 1366, height: 768 },
    { width: 1440, height: 900 },
  ];
  const routes = [
    "/?lesson=squares",
    `/?puzzle=${puzzles[0].id}`,
    "/?play=bot",
    "/openings",
  ];

  for (const viewport of viewports) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    try {
      for (const route of routes) {
        await page.goto(route);
        await page.locator(".locale-switch button").nth(0).click();
        if (route === "/openings")
          await page.getByRole("button", { name: "Practice opening" }).click();
        if (route === routes[0]) {
          await expect(page.locator(".flip-board-button")).toHaveCSS(
            "white-space",
            "nowrap",
          );
          await expect(page.locator(".flip-board-button")).toHaveCSS(
            "min-width",
            "96px",
          );
        }
        for (const localeIndex of [0, 1]) {
          const metrics = await viewportOverflow(page);
          expect(metrics.documentWidth).toBeLessThanOrEqual(
            metrics.viewportWidth + 1,
          );
          expect(metrics.documentHeight).toBeLessThanOrEqual(
            metrics.viewportHeight + 1,
          );
          expect(metrics.footerBottom).toBeLessThanOrEqual(
            metrics.viewportHeight + 1,
          );
          if (route !== "/openings")
            expect(metrics.practiceWidth).toBeGreaterThanOrEqual(
              metrics.viewportWidth - 1,
            );
          expect(
            metrics.boardFitsAboveFooter,
            JSON.stringify({ route, viewport, metrics }),
          ).toBe(true);
          expect(
            metrics.textOverflow,
            JSON.stringify(metrics.textOverflow),
          ).toEqual([]);

          if (localeIndex === 0)
            await page.locator(".locale-switch button").nth(1).click();
        }
      }
    } finally {
      await context.close();
    }
  }
});
