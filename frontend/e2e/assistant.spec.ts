import { expect, test } from "@playwright/test";
import { signUp } from "./helpers";

test("assistant streams the reply token by token and then shows sources", async ({ page }) => {
  await signUp(page);
  await page.goto("/assistant");
  await expect(page.getByText(/Online · /)).toBeVisible();

  await page.getByLabel("Message").fill("How do I learn docker?");
  await page.getByRole("button", { name: "Send" }).click();

  const log = page.getByTestId("chat-log");
  // partial text must be visible while the stream is still running
  await expect(log).toContainText("Start with Docker");
  await expect(log).not.toContainText("finally Kubernetes.");
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();

  // …and complete afterwards, with grounded sources
  await expect(log).toContainText("finally Kubernetes.");
  await expect(log).toContainText("Relevant resources");
  await expect(page.getByRole("button", { name: "Send" })).toBeVisible();
});

test("the Stop button cancels a running stream", async ({ page }) => {
  await signUp(page);
  await page.goto("/assistant");
  await page.getByLabel("Message").fill("docker please");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByTestId("chat-log")).toContainText("Start");
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByRole("button", { name: "Send" })).toBeVisible();
  await page.waitForTimeout(2500);
  await expect(page.getByTestId("chat-log")).not.toContainText("finally Kubernetes.");
});
