import { test, expect } from "@playwright/test";
test("signup and save progress", async ({ page }) => {
  test.skip(!process.env.MOCK_AUTH);
  const writes: string[] = [];
  await page.route("https://example.supabase.co/**", async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    const user = {
      id: "00000000-0000-4000-8000-000000000001",
      email: "learner@example.org",
    };
    if (url.pathname.endsWith("/signup"))
      return route.fulfill({
        json: {
          user,
          access_token: "test",
          refresh_token: "test",
          expires_in: 3600,
          token_type: "bearer",
        },
      });
    if (request.method() === "POST") {
      expect(request.postDataJSON().user_id).toBe(user.id);
      writes.push(url.pathname.split("/").pop()!);
      return route.fulfill({ status: 201, body: "" });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto("/");
  await page.getByText("Sign in", { exact: true }).first().click();
  await page.getByText("Create account").click();
  await page.getByPlaceholder("Email").fill("learner@example.org");
  await page.getByPlaceholder("Password").fill("sample-password");
  await page.getByText("Sign up").click();
  await expect(page.getByText("Sign out")).toBeVisible();
  await page.getByRole("button", { name: "Try it" }).click();
  await expect(page.getByText("Saved")).toBeVisible();
  expect(writes).toContain("profiles");
  expect(writes).toContain("lesson_progress");
});
