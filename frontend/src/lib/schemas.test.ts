import { describe, expect, it } from "vitest";
import { loginSchema, registerSchema, resetSchema } from "./schemas";

describe("registerSchema", () => {
  const ok = { name: "Ada", email: "ada@example.com", password: "Passw0rd!", confirm: "Passw0rd!" };
  it("accepts valid input", () => expect(registerSchema.safeParse(ok).success).toBe(true));
  it("rejects weak passwords", () => {
    expect(registerSchema.safeParse({ ...ok, password: "short1", confirm: "short1" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...ok, password: "nodigitshere", confirm: "nodigitshere" }).success).toBe(false);
  });
  it("rejects mismatched confirmation on the confirm field", () => {
    const r = registerSchema.safeParse({ ...ok, confirm: "different1" });
    expect(!r.success && r.error.issues[0].path).toEqual(["confirm"]);
  });
  it("rejects bad email", () => expect(registerSchema.safeParse({ ...ok, email: "nope" }).success).toBe(false));
});

describe("other schemas", () => {
  it("login requires both fields", () => expect(loginSchema.safeParse({ email: "", password: "" }).success).toBe(false));
  it("reset requires matching passwords", () => {
    expect(resetSchema.safeParse({ password: "longenough1", confirm: "longenough2" }).success).toBe(false);
    expect(resetSchema.safeParse({ password: "longenough1", confirm: "longenough1" }).success).toBe(true);
  });
});
