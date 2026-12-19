import { expect, test } from "@playwright/test";
import {
  openingLines,
  openings,
} from "../src/features/opening-practice/data/openingData";
import { OPENING_SRS_STORAGE_KEY } from "../src/features/opening-practice/engine/srsScheduler";

function firstOpeningMove() {
  const opening = openings[0];
  if (!opening) throw new Error("No openings are configured");
  const lineId = opening.lineIds[0];
  const line = lineId ? openingLines[lineId] : undefined;
  if (!line) throw new Error(`No opening line is configured for ${opening.id}`);
  const root = line.nodes.find((node) => node.id === line.rootNodeId);
  if (!root) throw new Error(`No root node is configured for ${line.id}`);

  return {
    opening,
    nodeId: root.id,
    uci: root.expectedByLine?.[line.id] ?? root.expectedUci,
  };
}

test("opening practice filters the catalog and saves reviewed progress", async ({
  page,
}) => {
  const firstMove = firstOpeningMove();
  await page.goto("/openings");

  await expect(
    page.getByRole("heading", { name: "Opening practice" }),
  ).toBeVisible();
  await expect(page.locator(".opening-card")).toHaveCount(openings.length);
  await expect(page.locator(".opening-card").first()).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await page.getByRole("button", { name: "Practice opening" }).click();
  await expect(
    page.getByRole("heading", {
      name: "Choose the move that fits this opening plan.",
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Hint 0/2" }).click();
  await expect(page.getByRole("button", { name: "Hint 1/2" })).toBeVisible();

  await page.locator(`[data-square="${firstMove.uci.slice(0, 2)}"]`).click();
  await page.locator(`[data-square="${firstMove.uci.slice(2, 4)}"]`).click();
  await expect(page.locator(".opening-history")).toContainText(firstMove.uci);

  const progress = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? "{}"),
    OPENING_SRS_STORAGE_KEY,
  );
  expect(progress[firstMove.nodeId]?.repetitions).toBe(1);
  await page.reload();
  const restoredProgress = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? "{}"),
    OPENING_SRS_STORAGE_KEY,
  );
  expect(restoredProgress[firstMove.nodeId]?.repetitions).toBe(1);

  const blackOpeningCount = openings.filter(
    (opening) => opening.side === "black",
  ).length;
  await page.locator(".opening-filters select").nth(0).selectOption("black");
  await expect(page.locator(".opening-card")).toHaveCount(blackOpeningCount);
  await expect(
    page.getByRole("heading", { name: firstMove.opening.name, exact: true }),
  ).toHaveCount(0);

  await page.locator(".opening-filters select").nth(2).selectOption("25");
  await expect(page.locator(".opening-card")).toHaveCount(0);
  await expect(
    page
      .getByRole("complementary", { name: "Opening catalog" })
      .getByRole("status"),
  ).toHaveText("No openings match these filters.");
  await expect(
    page.getByRole("region", { name: "Practice opening" }).getByRole("status"),
  ).toHaveText("No openings match these filters.");
  await expect(
    page.getByRole("heading", { name: firstMove.opening.name, exact: true }),
  ).toHaveCount(0);
});

test("opening practice fits a phone screen and accepts touch moves", async ({
  browser,
}) => {
  const firstMove = firstOpeningMove();
  const context = await browser.newContext({
    viewport: { width: 375, height: 820 },
    hasTouch: true,
  });
  const page = await context.newPage();

  try {
    await page.goto("/openings");
    await expect(
      page.getByRole("heading", { name: "Opening practice" }),
    ).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(375);

    await page.getByRole("button", { name: "Practice opening" }).tap();
    await expect(page.locator(".opening-board")).toBeVisible();
    await page.locator(`[data-square="${firstMove.uci.slice(0, 2)}"]`).tap();
    await page.locator(`[data-square="${firstMove.uci.slice(2, 4)}"]`).tap();
    await expect(page.locator(".opening-history")).toContainText(firstMove.uci);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(375);
  } finally {
    await context.close();
  }
});
