import { expect, test } from "@playwright/test";
import { alertOf, logInAdmin, signUp, unique } from "./helpers";

test("regular users are blocked from the admin area", async ({ page }) => {
  await signUp(page);
  await page.goto("/admin");
  await expect(page.getByText(/administrators only/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Admin", exact: true })).toHaveCount(0);
});

test("admin dashboard: stats, resources CRUD, categories, providers", async ({ page }) => {
  await logInAdmin(page);
  await expect(page).toHaveURL(/\/dashboard/);
  await page.getByRole("link", { name: "Admin", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "Admin dashboard" })).toBeVisible();
  await expect(page.getByTestId("admin-stat-providers")).toHaveText("10");
  await expect(page.getByTestId("admin-stat-resources")).not.toHaveText("–");

  // --- resources: create (+ duplicate rejected), appears in public search, hide, delete
  const title = `Zzyzx Quantum Basket Weaving ${unique()}`;
  await page.getByRole("tab", { name: "resources" }).click();
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("URL").fill(`https://example.com/${unique()}`);
  await page.getByLabel("Tags").fill("zzyzx");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("Resource added.")).toBeVisible();
  await page.getByLabel("Filter resources").fill("Zzyzx");
  const row = page.getByTestId("resource-row").filter({ hasText: title });
  await expect(row).toBeVisible();

  await page.getByLabel("URL").fill(`https://example.com/${unique()}`);
  await page.getByLabel("Title").fill(title); // same title+provider → duplicate
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(alertOf(page)).toContainText("already exists");

  const found = await page.request.get(`http://localhost:8000/resources?q=zzyzx`);
  expect((await found.json()).items.some((i: { title: string }) => i.title === title)).toBe(true);

  await row.getByRole("button", { name: "Hide" }).click();
  await expect(row).toContainText("hidden");
  const hidden = await page.request.get(`http://localhost:8000/resources?q=zzyzx`);
  expect((await hidden.json()).items.some((i: { title: string }) => i.title === title)).toBe(false);

  page.once("dialog", (d) => d.accept());
  await row.getByRole("button", { name: `Delete ${title}` }).click();
  await expect(row).toHaveCount(0);

  // --- categories
  await page.getByRole("tab", { name: "categories" }).click();
  const cat = `Robotics ${unique()}`;
  await page.getByLabel("New category").fill(cat);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const chip = page.getByTestId("category-chip").filter({ hasText: cat });
  await expect(chip).toBeVisible();
  await page.getByRole("button", { name: `Delete category ${cat}` }).click();
  await expect(chip).toHaveCount(0);

  // --- providers: disabling hides its resources from search
  await page.getByRole("tab", { name: "providers" }).click();
  const udemy = page.getByTestId("provider-card").filter({ hasText: "Udemy" });
  await udemy.getByRole("button", { name: "Disable" }).click();
  await expect(udemy.getByRole("button", { name: "Enable" })).toBeVisible();
  const res = await page.request.get("http://localhost:8000/resources?page_size=50");
  expect((await res.json()).items.some((i: { provider: string }) => i.provider === "udemy")).toBe(false);
  await udemy.getByRole("button", { name: "Enable" }).click();
  await expect(udemy.getByRole("button", { name: "Disable" })).toBeVisible();
  await expect(page.getByTestId("provider-card").filter({ hasText: "YouTube" })).toContainText("API key missing");
});

test("admin can promote and disable users, but not themselves", async ({ page, browser }) => {
  const ctx = await browser.newContext();
  const userPage = await ctx.newPage();
  const email = await signUp(userPage, "Promote Me");

  await logInAdmin(page);
  await page.goto("/admin");
  await page.getByLabel("Search users").fill(email);
  const row = page.getByTestId("user-row").filter({ hasText: email });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Make admin" }).click();
  await expect(row.getByText("admin", { exact: true })).toBeVisible();
  await row.getByRole("button", { name: "Disable" }).click();
  await expect(row.getByText("disabled")).toBeVisible();

  // a disabled user can no longer use the app
  await userPage.reload();
  await expect(userPage).toHaveURL(/\/login/);

  // self-protection
  await page.getByLabel("Search users").fill("admin@example.com");
  const me = page.getByTestId("user-row").filter({ hasText: "admin@example.com" });
  await me.getByRole("button", { name: "Make user" }).click();
  await expect(alertOf(page)).toContainText("cannot demote or disable your own account");
  await ctx.close();
});
