import { expect, test } from "@playwright/test";
import { alertOf, logIn, signUp } from "./helpers";

test("register, persist session across reload, log out, log back in", async ({ page }) => {
  const email = await signUp(page);
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: /Hi E2E/ })).toBeVisible();

  // security: the access token must never be written to web storage
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect(stored).not.toMatch(/eyJ/); // JWTs start with eyJ
  // refresh token cookie is HttpOnly → invisible to JS
  expect(await page.evaluate(() => document.cookie)).not.toContain("ls_refresh");

  await page.reload();
  await expect(page.getByRole("heading", { name: /Hi E2E/ })).toBeVisible(); // restored via cookie

  await page.getByRole("button", { name: "Log out" }).click();
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);

  await logIn(page, email, "Passw0rd!x");
  await expect(page).toHaveURL(/\/dashboard/);
});

test("shows an error for wrong credentials and validation errors on register", async ({ page }) => {
  await logIn(page, "nobody@example.com", "wrongpass1");
  await expect(alertOf(page)).toContainText("Invalid email or password");

  await page.goto("/register");
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page.getByText("Name is required")).toBeVisible();
  await page.getByLabel("Password", { exact: true }).fill("abc");
  await page.getByLabel("Confirm password").fill("abd");
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page.getByText("At least 8 characters")).toBeVisible();
});

test("forgot-password flow gives a neutral confirmation; bad reset link is rejected", async ({ page }) => {
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill("someone@example.com");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("status")).toContainText("If that email is registered");

  await page.goto("/reset-password?token=bogus");
  await page.getByLabel("New password").fill("NewPassw0rd!");
  await page.getByLabel("Confirm password").fill("NewPassw0rd!");
  await page.getByRole("button", { name: "Set new password" }).click();
  await expect(alertOf(page)).toContainText("invalid or has expired");

  await page.goto("/verify-email?token=bogus");
  await expect(alertOf(page)).toContainText("invalid or has expired");
});

test("protected pages redirect anonymous visitors", async ({ page }) => {
  for (const p of ["/dashboard", "/bookmarks", "/roadmaps", "/admin"]) {
    await page.goto(p);
    await expect(page).toHaveURL(/\/login/);
  }
});
