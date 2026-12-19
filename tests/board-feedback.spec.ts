import { expect, test } from "@playwright/test";

test("move ribbon highlights the last move and announces the bot reply", async ({
  page,
}) => {
  await page.goto("/?play=bot");
  const input = page.locator('input[name="move"]');
  await input.fill("e2e4");
  await input.press("Enter");

  const notice = page.locator(".board-notice");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("You played e4");
  await expect(notice).toContainText("Black to move");
  // react-chessboard applies squareStyles to the square's inner layer.
  await expect(page.locator('[data-square="e4"] > div')).toHaveCSS(
    "box-shadow",
    /inset/,
  );
  await expect(page.locator('[data-square="e2"] > div')).toHaveCSS(
    "box-shadow",
    /inset/,
  );

  await expect(notice).toContainText(/Stockfish played \w+/, {
    timeout: 30000,
  });
  await expect(notice).toContainText("White to move");
});

test("move sound toggle persists between sessions", async ({ page }) => {
  await page.goto("/?play=bot");
  const sound = page.getByRole("button", { name: "Move sound" });
  await expect(sound).toHaveAttribute("aria-pressed", "true");

  await sound.click();
  await expect(sound).toHaveAttribute("aria-pressed", "false");

  await page.reload();
  await expect(
    page.getByRole("button", { name: "Move sound" }),
  ).toHaveAttribute("aria-pressed", "false");
});
