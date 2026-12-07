"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { RequireAuth } from "@/components/require-auth";
import { ResourceCard } from "@/components/resource-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { Alert, Card, Empty, Loading, PageHeader } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api";
import { trackOpen, useBookmarkToggle } from "@/lib/hooks";
import type { Collection, Resource } from "@/lib/types";

function Library() {
  const qc = useQueryClient();
  const toggle = useBookmarkToggle();
  const [name, setName] = useState("");
  const bms = useQuery({ queryKey: ["bookmarks"], queryFn: async () => (await api.get<Resource[]>("/bookmarks")).data });
  const cols = useQuery({ queryKey: ["collections"], queryFn: async () => (await api.get<Collection[]>("/collections")).data });
  const notes = useQuery({ queryKey: ["notes"], queryFn: async () => (await api.get<{ resource_id: number; resource_title: string; content: string }[]>("/notes")).data });
  const refresh = () => qc.invalidateQueries({ queryKey: ["collections"] });
  const create = useMutation({ mutationFn: () => api.post("/collections", { name }), onSuccess: () => { setName(""); refresh(); } });
  const del = useMutation({ mutationFn: (id: number) => api.delete(`/collections/${id}`), onSuccess: refresh });
  const remove = useMutation({ mutationFn: ({ c, r }: { c: number; r: number }) => api.delete(`/collections/${c}/items/${r}`), onSuccess: refresh });

  return (
    <>
      <PageHeader title="Your library" subtitle="Bookmarks, collections and notes." />
      {(create.error || del.error) && <Alert className="mb-4">{errorMessage(create.error ?? del.error)}</Alert>}

      <h2 className="mb-3 text-lg font-semibold">Bookmarks</h2>
      {bms.isLoading ? <Loading /> : bms.data?.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {bms.data.map((r) => <ResourceCard key={r.id} resource={r} onToggleBookmark={(x) => toggle.mutate(x)} onOpen={(x) => trackOpen(x, true)} />)}
        </div>
      ) : <Empty title="No bookmarks yet" hint="Use the bookmark icon on any resource to save it here." />}

      <h2 className="mb-3 mt-10 text-lg font-semibold">Collections</h2>
      <form className="mb-4 flex max-w-md gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) create.mutate(); }}>
        <Input aria-label="New collection name" placeholder="New collection (e.g. “Backend interview prep”)" value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" disabled={create.isPending}>Create</Button>
      </form>
      <div className="grid gap-4 md:grid-cols-2">
        {cols.data?.map((c) => (
          <Card key={c.id} className="p-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">{c.name} <span className="text-sm font-normal text-muted-foreground">({c.resources.length})</span></h3>
              <Button variant="ghost" size="icon" aria-label={`Delete collection ${c.name}`} onClick={() => del.mutate(c.id)}><Trash2 className="h-4 w-4" /></Button>
            </div>
            <ul className="mt-2 space-y-1 text-sm">
              {c.resources.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2">
                  <a href={`/resources/${r.id}`} className="truncate hover:text-primary">{r.title}</a>
                  <button className="text-xs text-muted-foreground hover:text-destructive" onClick={() => remove.mutate({ c: c.id, r: r.id })}>remove</button>
                </li>
              ))}
              {!c.resources.length && <li className="text-muted-foreground">Empty — add items from a resource page.</li>}
            </ul>
          </Card>
        ))}
      </div>

      <h2 className="mb-3 mt-10 text-lg font-semibold">Notes</h2>
      {notes.data?.length ? (
        <div className="grid gap-3 md:grid-cols-2">
          {notes.data.map((n) => (
            <Card key={n.resource_id} className="p-4">
              <a href={`/resources/${n.resource_id}`} className="font-medium hover:text-primary">{n.resource_title}</a>
              <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{n.content}</p>
            </Card>
          ))}
        </div>
      ) : <p className="text-sm text-muted-foreground">No notes yet.</p>}
    </>
  );
}

export default function Page() {
  return <RequireAuth><Library /></RequireAuth>;
}
