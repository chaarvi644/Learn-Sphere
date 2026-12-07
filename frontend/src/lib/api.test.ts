import axios from "axios";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, errorMessage, refreshSession, tokenStore } from "./api";

describe("token store", () => {
  it("keeps the access token in memory only — never in web storage", () => {
    tokenStore.set("secret-access-token");
    expect(tokenStore.get()).toBe("secret-access-token");
    expect(JSON.stringify({ ...localStorage })).not.toContain("secret-access-token");
    expect(JSON.stringify({ ...sessionStorage })).not.toContain("secret-access-token");
    tokenStore.set(null);
  });

  it("attaches the bearer token to requests", async () => {
    tokenStore.set("abc");
    const cfg = await (api.interceptors.request as unknown as { handlers: { fulfilled: (c: unknown) => Promise<{ headers: Record<string, string> }> }[] }).handlers[0].fulfilled({ headers: {} });
    expect(cfg.headers.Authorization).toBe("Bearer abc");
    tokenStore.set(null);
  });
});

describe("refreshSession", () => {
  afterEach(() => vi.restoreAllMocks());

  it("shares one in-flight refresh between concurrent callers and stores the new token", async () => {
    const post = vi.spyOn(axios, "post").mockResolvedValue({ data: { access_token: "new", user: { id: 1 } } });
    const [a, b] = await Promise.all([refreshSession(), refreshSession()]);
    expect(post).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
    expect(tokenStore.get()).toBe("new");
    expect(post.mock.calls[0][2]).toMatchObject({ withCredentials: true });
  });

  it("returns null and clears the token when the cookie is invalid", async () => {
    tokenStore.set("stale");
    vi.spyOn(axios, "post").mockRejectedValue(new Error("401"));
    expect(await refreshSession()).toBeNull();
    expect(tokenStore.get()).toBeNull();
  });
});

describe("errorMessage", () => {
  it("prefers the API detail string", () => {
    const err = Object.assign(new Error("x"), { isAxiosError: true, response: { status: 409, data: { detail: "Email already registered" } } });
    expect(errorMessage(err)).toBe("Email already registered");
  });
  it("explains network failures", () => {
    const err = Object.assign(new Error("x"), { isAxiosError: true, response: undefined });
    expect(errorMessage(err)).toMatch(/cannot reach the server/i);
  });
});
