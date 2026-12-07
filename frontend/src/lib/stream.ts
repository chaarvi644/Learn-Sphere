import { API_URL, refreshSession, tokenStore } from "./api";
import type { Resource } from "./types";

export type ChatEvent =
  | { type: "token"; text: string }
  | { type: "sources"; resources: Resource[] }
  | { type: "error"; message: string }
  | { type: "done" };

/**
 * Parse as many complete SSE events as `buffer` contains.
 * Returns the parsed events and the unconsumed remainder (a partial event).
 */
export function parseSSE(buffer: string): { events: ChatEvent[]; rest: string } {
  const events: ChatEvent[] = [];
  const parts = buffer.split("\n\n");
  const rest = parts.pop() ?? "";
  for (const part of parts) {
    const data = part
      .split("\n")
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trimStart())
      .join("\n");
    if (!data) continue;
    try {
      events.push(JSON.parse(data) as ChatEvent);
    } catch {
      /* ignore malformed event */
    }
  }
  return { events, rest };
}

async function post(messages: { role: string; content: string }[], signal?: AbortSignal) {
  return fetch(`${API_URL}/ai/chat`, {
    method: "POST",
    signal,
    credentials: "include",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenStore.get() ?? ""}` },
    body: JSON.stringify({ messages }),
  });
}

/** Streams assistant output token-by-token. Resolves when the stream ends or is aborted. */
export async function streamChat(
  messages: { role: string; content: string }[],
  onEvent: (e: ChatEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  let res = await post(messages, signal);
  if (res.status === 401 && (await refreshSession())) res = await post(messages, signal);
  if (!res.ok || !res.body) {
    let detail = `Request failed (${res.status})`;
    try {
      detail = (await res.json()).detail ?? detail;
    } catch {
      /* not json */
    }
    onEvent({ type: "error", message: detail });
    onEvent({ type: "done" });
    return;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const { events, rest } = parseSSE(buffer);
    buffer = rest;
    events.forEach(onEvent);
  }
}
