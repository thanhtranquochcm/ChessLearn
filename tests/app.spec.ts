import { test, expect } from "@playwright/test";
import { lessons } from "../lib/content";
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
