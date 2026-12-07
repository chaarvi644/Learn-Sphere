import { expect, test } from "@playwright/test";
import { signUp } from "./helpers";

test("search, filter, bookmark, track progress and take notes", async ({ page }) => {
  await signUp(page);
  await page.goto("/");
  await page.getByLabel("Search topics").fill("docker");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/q=docker/);
  const cards = page.getByTestId("resource-card");
  await expect(cards.first()).toContainText(/docker/i);

  await page.getByLabel("Difficulty").selectOption("beginner");
  await expect(page).toHaveURL(/difficulty=beginner/);
  await expect(cards.first()).toBeVisible();

  const first = cards.first();
  const title = (await first.getByRole("link").first().innerText()).trim();
  await first.getByRole("button", { name: /^Bookmark:/ }).click();
  await expect(first.getByRole("button", { name: /^Remove bookmark:/ })).toBeVisible();

  await page.goto("/bookmarks");
  await expect(page.getByTestId("resource-card").filter({ hasText: title })).toBeVisible();

  await page.getByLabel("New collection name").fill("Containers");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("heading", { name: /Containers/ })).toBeVisible();

  await page.getByTestId("resource-card").filter({ hasText: title }).getByRole("link").first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  await page.getByLabel("Minutes studied").fill("25");
  await page.getByRole("button", { name: "Mark ongoing" }).click();
  await expect(page.getByText("Progress updated")).toBeVisible();
  await page.getByLabel("Notes").fill("Remember: images vs containers");
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByText("Note saved")).toBeVisible();
  await page.getByLabel("Collection").selectOption({ label: "Containers" });
  await expect(page.getByText("Added to collection")).toBeVisible();

  await page.goto("/progress");
  await expect(page.getByRole("region", { name: "In progress" })).toContainText(title);
  await page.goto("/analytics");
  await expect(page.getByRole("heading", { name: "Study minutes per day" })).toBeVisible();
  await expect(page.getByText("docker").first()).toBeVisible(); // search history
  await page.goto("/dashboard");
  await expect(page.getByTestId("stat-Time learned")).toHaveText("25 min");
});

test("empty search state", async ({ page }) => {
  await page.goto("/search?q=zzzzqqqxxyy");
  await expect(page.getByText("No resources found")).toBeVisible();
});

test("roadmap generation falls back gracefully when the model returns junk, and stages can be completed", async ({ page }) => {
  await signUp(page);
  await page.goto("/roadmaps");
  await page.getByLabel("Goal").fill("python");
  await page.getByRole("button", { name: "Generate" }).click();
  const rm = page.getByTestId("roadmap");
  await expect(rm).toContainText("Template (AI offline)");
  await expect(rm.getByRole("listitem").first()).toBeVisible();
  await rm.getByRole("checkbox", { name: /Complete stage 1/ }).click();
  await expect(rm.getByRole("checkbox", { name: /Complete stage 1/ })).toBeChecked();
  await expect(rm).toContainText("33% complete");
});

test("skill gap analysis", async ({ page }) => {
  await signUp(page);
  await page.goto("/skill-gap");
  await page.getByLabel("Target role").fill("Backend Developer");
  await page.getByLabel(/Your skills/).fill("python, git");
  await page.getByRole("button", { name: "Analyse" }).click();
  const res = page.getByTestId("gap-result");
  await expect(res).toContainText("backend developer");
  await expect(res.getByText("docker").first()).toBeVisible();
});

test("profile save and dark mode toggle persists across reload", async ({ page }) => {
  await signUp(page);
  await page.getByLabel("Learning goal").fill("Become a data analyst");
  await page.getByLabel(/Interests/).fill("sql, python");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile saved")).toBeVisible();

  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await page.getByRole("button", { name: /switch to dark mode/i }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByRole("button", { name: /switch to light mode/i }).click();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
});
