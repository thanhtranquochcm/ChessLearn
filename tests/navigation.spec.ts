import { expect, test } from "@playwright/test";
import { lessons } from "../lib/content";

test("search, browse chapters and navigate between lessons", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  const menu = page.getByRole("navigation", { name: "Lessons" });
  const search = menu.getByRole("textbox", { name: "Search lessons" });
  await expect(menu.locator('a[aria-current="page"]')).toContainText(
    lessons[0].title,
  );
  await expect(
    page.getByRole("button", { name: "Previous lesson" }),
  ).toBeDisabled();
  await menu.getByText("Opening principles", { exact: true }).click();
  await expect(
    menu.getByRole("link", { name: /Develop a knight/ }),
  ).toBeVisible();
  await search.fill("No such lesson");
  await expect(menu.getByText(/No lessons found/)).toBeVisible();
  await menu.getByRole("button", { name: "Show all lessons" }).click();
  await expect(search).toBeFocused();
  await search.fill("  EnDgAMes  ");
  await expect(menu.getByRole("link")).toHaveCount(
    lessons.filter((l) => l.chapter.startsWith("Endgames")).length,
  );
  await search.fill("1");
  await expect(menu.getByRole("link")).toHaveCount(1);
  await search.fill("promote");
  await menu.getByRole("link", { name: /Promote a pawn/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Promote a pawn",
  );
  await page.getByRole("link", { name: "Previous lesson" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "En passant",
  );
  await page.getByRole("link", { name: "Next lesson" }).click();
  await expect(menu.locator('a[aria-current="page"]')).toContainText(
    "Promote a pawn",
  );
});

test.describe("touch navigation", () => {
  test.use({ hasTouch: true, viewport: { width: 375, height: 812 } });
  test("drawer keeps practice active, restores focus and closes on resize", async ({
    page,
  }) => {
    await page.goto("/");
    const open = page.getByRole("button", { name: "Lessons" });
    const dialog = page.getByRole("dialog", { name: "Lessons" });
    await page.getByRole("button", { name: "Try it" }).tap();
    await open.tap();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(open).toBeFocused();
    const flip = page.getByRole("button", { name: "Flip board" });
    await flip.tap();
    await expect(flip).toHaveAttribute("aria-pressed", "true");
    await page.locator('[data-square="e2"]').tap();
    await page.locator('[data-square="e4"]').tap();
    await expect(page.getByText("Lesson complete!")).toBeVisible();
    await open.tap();
    await dialog.getByRole("textbox").fill("26");
    await dialog.getByRole("link").tap();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      lessons[25].title,
    );
    await open.tap();
    await expect(dialog.locator('a[aria-current="page"]')).toBeInViewport();
    await page.setViewportSize({ width: 1080, height: 720 });
    await expect(dialog).toHaveCount(0);
    await expect(
      page.getByRole("navigation", { name: "Lessons" }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Go to puzzles" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Back rank mate",
    );
  });
  test("puzzle list and game settings work in the compact menu", async ({
    page,
  }) => {
    await page.goto("/?puzzle=rank");
    await page.getByRole("button", { name: "Puzzle list" }).tap();
    await page.getByRole("link", { name: /Ladder mate/ }).tap();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Ladder mate",
    );
    await page.getByRole("link", { name: "Next puzzle" }).tap();
    await expect(page.locator(".coach-heading")).toContainText("Beginner");
    await page.getByRole("link", { name: "Play", exact: true }).tap();
    const menu = page.getByRole("button", { name: "Game menu" });
    await menu.tap();
    await page.getByRole("checkbox", { name: "Show coordinates" }).uncheck();
    await page
      .getByRole("dialog", { name: "Game menu" })
      .getByRole("button", { name: "Close", exact: true })
      .tap();
    await expect(page.locator('.board [data-square="a1"]')).not.toContainText(
      "a",
    );
    await menu.tap();
    await expect(
      page.getByRole("checkbox", { name: "Show coordinates" }),
    ).not.toBeChecked();
  });
});
