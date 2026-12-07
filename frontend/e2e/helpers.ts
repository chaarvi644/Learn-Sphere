import { expect, type Page } from "@playwright/test";

export const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export async function signUp(page: Page, name = "E2E User") {
  const email = `e2e-${unique()}@example.com`;
  await page.goto("/register");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("Passw0rd!x");
  await page.getByLabel("Confirm password").fill("Passw0rd!x");
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page).toHaveURL(/\/profile/);
  return email;
}

export async function logIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

export async function logInAdmin(page: Page) {
  await logIn(page, "admin@example.com", "AdminPass123!");
  await expect(page).toHaveURL(/\/dashboard/);
}

/** App alerts only — Next.js adds its own role="alert" route announcer that getByRole("alert") also matches. */
export const alertOf = (page: Page) => page.locator('[role="alert"]:not(#__next-route-announcer__)');
