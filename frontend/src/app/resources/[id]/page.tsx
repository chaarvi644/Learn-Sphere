"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/form";
import { Alert, Badge, Card, Loading } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api";
import { trackOpen, useBookmarkToggle } from "@/lib/hooks";
import type { Collection, Resource } from "@/lib/types";
import { formatDuration, providerName } from "@/lib/utils";

export default function ResourceDetail() {
  const id = Number(useParams<{ id: string }>().id);
  const { user } = useAuth();
  const qc = useQueryClient();
  const toggle = useBookmarkToggle();
  const [note, setNote] = useState("");
  const [minutes, setMinutes] = useState("0");
  const [msg, setMsg] = useState("");

  const res = useQuery({ queryKey: ["resource", id, user?.id], queryFn: async () => (await api.get<Resource>(`/resources/${id}`)).data });
  const noteQ = useQuery({ queryKey: ["note", id], enabled: !!user, queryFn: async () => (await api.get<{ content: string } | null>(`/notes/${id}`)).data });
  const cols = useQuery({ queryKey: ["collections"], enabled: !!user, queryFn: async () => (await api.get<Collection[]>("/collections")).data });
  useEffect(() => {
    setNote(noteQ.data?.content ?? "");
  }, [noteQ.data]);

  const saveNote = useMutation({
    mutationFn: () => api.put(`/notes/${id}`, { content: note }),
    onSuccess: () => { setMsg("Note saved"); qc.invalidateQueries({ queryKey: ["note"] }); },
  });
  const progress = useMutation({
    mutationFn: (status: string) => api.put(`/progress/${id}`, { status, add_minutes: Number(minutes) || 0 }),
    onSuccess: () => { setMsg("Progress updated"); setMinutes("0"); for (const k of ["resource", "progress", "dashboard", "analytics"]) qc.invalidateQueries({ queryKey: [k] }); },
  });
  const addToCol = useMutation({
    mutationFn: (cid: number) => api.post(`/collections/${cid}/items`, { resource_id: id }),
    onSuccess: () => { setMsg("Added to collection"); qc.invalidateQueries({ queryKey: ["collections"] }); },
  });

  if (res.isLoading) return <Loading />;
  if (res.isError || !res.data) return <Alert>{errorMessage(res.error)}</Alert>;
  const r = res.data;
  const err = saveNote.error ?? progress.error ?? addToCol.error;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <p className="text-sm text-muted-foreground">{providerName(r.provider)} · {r.category_name ?? "Uncategorised"}</p>
        <h1 className="mt-1 text-3xl font-bold">{r.title}</h1>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <Badge tone="primary">{r.difficulty}</Badge>
          <Badge tone={r.is_free ? "success" : "muted"}>{r.is_free ? "Free" : "Paid"}</Badge>
          <Badge>{r.resource_type}</Badge>
          <Badge>{formatDuration(r.duration_minutes)}</Badge>
          {r.tags.map((t) => <Badge key={t}>#{t}</Badge>)}
        </div>
        <p className="mt-4 text-muted-foreground">{r.description}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <a href={r.url} target="_blank" rel="noopener noreferrer" onClick={() => trackOpen(r, !!user)}
             className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90">
            Open resource <ExternalLink className="h-4 w-4" />
          </a>
          {user && <Button variant="outline" onClick={() => toggle.mutate(r)}>{r.is_bookmarked ? "Remove bookmark" : "Bookmark"}</Button>}
        </div>
      </div>

      {!user ? (
        <Alert kind="info">Log in to bookmark, take notes and track your progress on this resource.</Alert>
      ) : (
        <>
          {msg && <Alert kind="success">{msg}</Alert>}
          {err && <Alert>{errorMessage(err)}</Alert>}
          <Card className="space-y-3 p-4">
            <h2 className="font-semibold">Your progress {r.progress_status && <Badge tone="primary" className="ml-2">{r.progress_status}</Badge>}</h2>
            <div className="flex flex-wrap items-end gap-2">
              <label className="text-sm">Minutes studied
                <Input type="number" min={0} className="mt-1 w-32" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
              </label>
              {(["started", "ongoing", "completed"] as const).map((s) => (
                <Button key={s} variant={r.progress_status === s ? "default" : "outline"} size="sm" disabled={progress.isPending} onClick={() => progress.mutate(s)}>
                  Mark {s}
                </Button>
              ))}
            </div>
          </Card>
          <Card className="space-y-3 p-4">
            <h2 className="font-semibold">Personal notes</h2>
            <Textarea aria-label="Notes" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Key takeaways, timestamps, questions…" />
            <Button size="sm" onClick={() => saveNote.mutate()} disabled={saveNote.isPending}>Save note</Button>
          </Card>
          <Card className="space-y-3 p-4">
            <h2 className="font-semibold">Add to collection</h2>
            {cols.data?.length ? (
              <Select aria-label="Collection" defaultValue="" onChange={(e) => e.target.value && addToCol.mutate(Number(e.target.value))}>
                <option value="">Choose a collection…</option>
                {cols.data.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            ) : (
              <p className="text-sm text-muted-foreground">No collections yet — create one in your Library.</p>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
