"use client";
import { useQuery } from "@tanstack/react-query";
import { Send, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { RequireAuth } from "@/components/require-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { Alert, Badge, Card, PageHeader } from "@/components/ui/misc";
import { api } from "@/lib/api";
import { streamChat } from "@/lib/stream";
import type { AiStatus, Resource } from "@/lib/types";
import { cn, providerName } from "@/lib/utils";

interface Msg { role: "user" | "assistant"; content: string; sources?: Resource[]; error?: string }

const SUGGESTIONS = ["How should I start learning Docker?", "Best free resources for machine learning?", "What's a good way to prepare for a backend interview?"];

function Assistant() {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const status = useQuery({ queryKey: ["ai-status"], queryFn: async () => (await api.get<AiStatus>("/ai/status")).data, refetchInterval: 30_000 });

  useEffect(() => {
    bottom.current?.scrollIntoView?.({ behavior: "smooth" });
  }, [messages]);
  useEffect(() => {
    const ctl = abort;
    return () => ctl.current?.abort();
  }, []);

  const update = (fn: (m: Msg) => Msg) => setMessages((prev) => [...prev.slice(0, -1), fn(prev[prev.length - 1])]);

  async function send(text: string) {
    if (!text.trim() || streaming) return;
    const history = [...messages, { role: "user" as const, content: text.trim() }];
    setMessages([...history, { role: "assistant", content: "" }]);
    setInput("");
    setStreaming(true);
    abort.current = new AbortController();
    try {
      await streamChat(
        history.map(({ role, content }) => ({ role, content })),
        (e) => {
          if (e.type === "token") update((m) => ({ ...m, content: m.content + e.text }));
          else if (e.type === "sources") update((m) => ({ ...m, sources: e.resources }));
          else if (e.type === "error") update((m) => ({ ...m, error: e.message }));
        },
        abort.current.signal,
      );
    } catch (err) {
      if ((err as Error).name !== "AbortError") update((m) => ({ ...m, error: "Connection lost while streaming." }));
    } finally {
      setStreaming(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="AI learning assistant"
        subtitle="Runs on a local model through Ollama — your questions never leave your machine."
        actions={status.data && <Badge tone={status.data.available ? "success" : "warn"}>{status.data.available ? `Online · ${status.data.model}` : "Ollama offline"}</Badge>}
      />
      {status.data && !status.data.available && (
        <Alert kind="info" className="mb-4">Start Ollama with <code>ollama serve</code> and <code>ollama pull {status.data.model}</code>. Until then I can still suggest matching resources.</Alert>
      )}
      {status.data?.available && !status.data.model_installed && (
        <Alert kind="info" className="mb-4">Model <code>{status.data.model}</code> isn&apos;t installed yet. Run <code>ollama pull {status.data.model}</code>.</Alert>
      )}
      <Card className="flex h-[60vh] flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite" data-testid="chat-log">
          {!messages.length && (
            <div className="space-y-2 pt-8 text-center">
              <p className="text-muted-foreground">Ask anything about what to learn next.</p>
              {SUGGESTIONS.map((s) => <button key={s} onClick={() => send(s)} className="block w-full rounded-md border px-3 py-2 text-sm hover:bg-muted">{s}</button>)}
            </div>
          )}
          {messages.map((m, i) => (
            <div key={i} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
              <div className={cn("max-w-[85%] rounded-lg px-3 py-2 text-sm", m.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted")}>
                {m.role === "assistant" && !m.content && !m.error && streaming && i === messages.length - 1 ? (
                  <span className="text-muted-foreground">Thinking…</span>
                ) : (
                  <p className="whitespace-pre-wrap">{m.content}{streaming && i === messages.length - 1 && m.content && <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-current align-middle" />}</p>
                )}
                {m.error && <p className="mt-1 text-destructive">{m.error}</p>}
                {!!m.sources?.length && (
                  <ul className="mt-2 space-y-1 border-t pt-2 text-xs">
                    <li className="font-medium">Relevant resources</li>
                    {m.sources.map((r) => <li key={r.id}><a className="text-primary hover:underline" href={`/resources/${r.id}`}>{r.title}</a> · {providerName(r.provider)}</li>)}
                  </ul>
                )}
              </div>
            </div>
          ))}
          <div ref={bottom} />
        </div>
        <form className="flex gap-2 border-t p-3" onSubmit={(e) => { e.preventDefault(); send(input); }}>
          <Input aria-label="Message" placeholder="Ask the assistant…" value={input} onChange={(e) => setInput(e.target.value)} disabled={streaming} />
          {streaming ? (
            <Button type="button" variant="outline" onClick={() => abort.current?.abort()}><Square className="h-4 w-4" /> Stop</Button>
          ) : (
            <Button type="submit" disabled={!input.trim()}><Send className="h-4 w-4" /> Send</Button>
          )}
        </form>
      </Card>
    </div>
  );
}

export default function Page() {
  return <RequireAuth><Assistant /></RequireAuth>;
}
