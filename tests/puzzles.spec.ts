import { expect, test } from "@playwright/test";
import { Chess } from "chess.js";
import { puzzles } from "../lib/puzzles";
import { levels, levelOf } from "../lib/puzzle-levels";

test("choose any rating band, paginate, filter and continue within a theme", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/?puzzle=rank");
  const menu = page.getByRole("navigation", { name: "Puzzle list" });
  await expect(menu.getByText(/1,003 puzzles/)).toBeVisible();
  for (const level of levels.slice(1)) {
    await menu.getByRole("button", { name: new RegExp(level.name) }).click();
    await expect(menu.getByRole("status")).toContainText("1–10 of 200");
    await expect(menu.locator(".puzzle-link")).toHaveCount(10);
    const ratings = await menu.locator(".rating").allTextContents();
    expect(
      ratings.every((n) => levels[levelOf(+n)].name === level.name),
    ).toBeTruthy();
  }
  const filter = menu.getByLabel("Filter by theme");
  await filter.selectOption("fork");
  await expect(menu.getByRole("status")).toContainText("1–10 of 32");
  await expect(
    menu.getByRole("button", { name: /Puzzle library.*Unrated/ }),
  ).toBeDisabled();
  await menu.getByRole("button", { name: "Next puzzle page" }).click();
  await expect(menu.getByRole("status")).toContainText("11–20 of 32");
  await menu.locator(".puzzle-link").nth(2).click();
  await expect(filter).toHaveValue("fork");
  await expect(page.locator(".location")).toContainText("13 / 32");
  await expect(menu.locator(".puzzle-link[aria-current]")).toContainText("13");
  await page.getByRole("link", { name: "Next puzzle", exact: true }).click();
  await expect(menu.locator(".puzzle-link[aria-current]")).toContainText("14");
  await expect(page.locator("h1")).toHaveText("Fork");
  await expect(page.locator(".coach-heading")).toContainText("Expert");
  await filter.selectOption("");
  await expect(menu.getByRole("status")).toContainText("of 200");
  await page.goto("/?puzzle=" + puzzles.at(-1)!.id);
  await expect(menu.getByRole("status")).toContainText("191–200 of 200");
  await expect(
    menu.getByRole("button", { name: "Next puzzle page" }),
  ).toBeDisabled();
  await expect(
    page.getByRole("link", { name: "Play against Stockfish" }),
  ).toHaveAttribute("href", "?play=bot");
});

test.describe("touch tactics", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 740 } });
  test("Black solves a non-mating line by tapping, with a reply and hints", async ({
    page,
  }) => {
    const puzzle = puzzles.find(
      (p) =>
        p.theme === "fork" && p.fen.includes(" b ") && p.lines[0].length === 3,
    )!;
    const [first, reply, last] = puzzle.lines[0];
    await page.goto("/?puzzle=" + puzzle.id);
    const board = page.locator(".board");
    await expect(board.locator("[data-square]").first()).toHaveAttribute(
      "data-square",
      "h1",
    );
    await page.getByRole("button", { name: "Puzzle list" }).tap();
    const drawer = page.getByRole("dialog");
    await expect(drawer.locator(".puzzle-link[aria-current]")).toBeInViewport();
    await drawer.getByRole("button", { name: /Expert/ }).tap();
    await expect(drawer.getByRole("status")).toContainText("of 200");
    await drawer.getByRole("button", { name: "Close", exact: true }).tap();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
    const game = new Chess(puzzle.fen);
    const other = game
      .moves({ verbose: true })
      .find((m) => m.lan !== first && !m.san.endsWith("#"))!;
    const input = page.locator('input[name="move"]');
    await input.fill(other.lan);
    await input.press("Enter");
    await expect(page.getByText(/That move is legal/)).toBeVisible();
    const tapMove = async (move: string) => {
      for (const square of [move.slice(0, 2), move.slice(2, 4)])
        await board.locator('[data-square="' + square + '"]').tap();
    };
    await tapMove(first);
    game.move(first);
    game.move(reply);
    await expect(page.locator(".history")).toHaveText(game.history().join(" "));
    await page.getByText("Show hint").tap();
    await page.getByText("Reveal the move").tap();
    await expect(page.getByText("Play " + last + ".")).toBeVisible();
    await tapMove(last);
    await expect(
      page.getByText("Puzzle solved!", { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Restart" }).tap();
    await expect(input).toBeVisible();
    await expect(page.locator(".history")).toHaveCount(0);
  });
});
