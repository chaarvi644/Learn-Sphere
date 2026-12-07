import { afterEach, describe, expect, it, vi } from "vitest";
import { tokenStore } from "./api";
import { parseSSE, streamChat, type ChatEvent } from "./stream";

const sse = (o: object) => `data: ${JSON.stringify(o)}\n\n`;

describe("parseSSE", () => {
  it("parses complete events and keeps a partial remainder", () => {
    const full = sse({ type: "token", text: "Hel" }) + sse({ type: "token", text: "lo" });
    const partial = 'data: {"type":"tok';
    const { events, rest } = parseSSE(full + partial);
    expect(events).toEqual([{ type: "token", text: "Hel" }, { type: "token", text: "lo" }]);
    expect(rest).toBe(partial);
  });

  it("ignores malformed events without throwing", () => {
    expect(parseSSE("data: {oops\n\n" + sse({ type: "done" })).events).toEqual([{ type: "done" }]);
  });
});

function mockStream(chunks: string[], status = 200) {
  const enc = new TextEncoder();
  const body = new ReadableStream({
    start(c) { chunks.forEach((x) => c.enqueue(enc.encode(x))); c.close(); },
  });
  return vi.fn().mockResolvedValue(new Response(body, { status }));
}

describe("streamChat", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("emits tokens incrementally, even when an event is split across chunks", async () => {
    const whole = sse({ type: "token", text: "Hi " }) + sse({ type: "token", text: "there" }) + sse({ type: "done" });
    vi.stubGlobal("fetch", mockStream([whole.slice(0, 20), whole.slice(20, 70), whole.slice(70)]));
    tokenStore.set("tok");
    const got: ChatEvent[] = [];
    await streamChat([{ role: "user", content: "x" }], (e) => got.push(e));
    expect(got.filter((e) => e.type === "token").map((e) => (e as { text: string }).text).join("")).toBe("Hi there");
    expect(got.at(-1)).toEqual({ type: "done" });
    const [, init] = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(init.headers.Authorization).toBe("Bearer tok");
  });

  it("surfaces HTTP errors as an error event", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: "Too many requests" }), { status: 429 })));
    const got: ChatEvent[] = [];
    await streamChat([{ role: "user", content: "x" }], (e) => got.push(e));
    expect(got[0]).toEqual({ type: "error", message: "Too many requests" });
    expect(got.at(-1)).toEqual({ type: "done" });
  });
});
