"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { RequireAuth } from "@/components/require-auth";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Card, Empty, Loading, PageHeader } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api";
import type { ProgressItem } from "@/lib/types";
import { formatDuration } from "@/lib/utils";

const COLS = [["started", "Started"], ["ongoing", "In progress"], ["completed", "Completed"]] as const;

function ProgressBoard() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["progress"], queryFn: async () => (await api.get<ProgressItem[]>("/progress")).data });
  const set = useMutation({
    mutationFn: ({ id, status }: { id: number; status: string }) => api.put(`/progress/${id}`, { status }),
    onSuccess: () => { for (const k of ["progress", "dashboard", "analytics"]) qc.invalidateQueries({ queryKey: [k] }); },
  });
  if (q.isLoading) return <Loading />;
  if (q.isError) return <Alert>{errorMessage(q.error)}</Alert>;
  const items = q.data ?? [];
  const total = items.reduce((s, i) => s + i.minutes_spent, 0);
  return (
    <>
      <PageHeader title="Learning progress" subtitle={`${items.length} resources · ${formatDuration(total)} logged`} />
      {set.error && <Alert className="mb-4">{errorMessage(set.error)}</Alert>}
      {!items.length ? (
        <Empty title="Nothing tracked yet" hint="Open a resource and mark it started to see it here." action={<Link href="/search" className="text-primary hover:underline">Find something to learn</Link>} />
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          {COLS.map(([status, label]) => (
            <section key={status} aria-label={label}>
              <h2 className="mb-2 flex items-center gap-2 font-semibold">{label} <Badge>{items.filter((i) => i.status === status).length}</Badge></h2>
              <div className="space-y-2">
                {items.filter((i) => i.status === status).map((i) => (
                  <Card key={i.resource.id} className="p-3">
                    <Link href={`/resources/${i.resource.id}`} className="line-clamp-2 text-sm font-medium hover:text-primary">{i.resource.title}</Link>
                    <p className="mt-1 text-xs text-muted-foreground">{formatDuration(i.minutes_spent)} logged</p>
                    <div className="mt-2 flex gap-1">
                      {COLS.filter(([s]) => s !== status).map(([s, l]) => (
                        <Button key={s} size="sm" variant="outline" disabled={set.isPending} onClick={() => set.mutate({ id: i.resource.id, status: s })}>→ {l}</Button>
                      ))}
                    </div>
                  </Card>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

export default function Page() {
  return <RequireAuth><ProgressBoard /></RequireAuth>;
}
