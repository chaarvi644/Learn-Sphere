"use client";
import { useQuery } from "@tanstack/react-query";
import { Clock, CheckCircle2, Bookmark, Search as SearchIcon, Sparkles } from "lucide-react";
import Link from "next/link";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { useAuth } from "@/components/auth-provider";
import { RequireAuth } from "@/components/require-auth";
import { ResourceCard } from "@/components/resource-card";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Card, Empty, Loading, PageHeader, Spinner } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api";
import { trackOpen, useBookmarkToggle } from "@/lib/hooks";
import type { Recommendations, Resource } from "@/lib/types";
import { formatDuration } from "@/lib/utils";

interface Dash {
  totals: { minutes: number; completed: number; in_progress: number; bookmarks: number; searches: number };
  daily: { date: string; minutes: number }[];
  continue_learning: Resource[];
  roadmaps: { id: number; title: string; progress_percent: number }[];
}

function Dashboard() {
  const { user } = useAuth();
  const toggle = useBookmarkToggle();
  const dash = useQuery({ queryKey: ["dashboard"], queryFn: async () => (await api.get<Dash>("/dashboard")).data });
  const recs = useQuery({
    queryKey: ["recs"], enabled: false, staleTime: 600_000,
    queryFn: async () => (await api.get<Recommendations>("/ai/recommendations")).data,
  });
  if (dash.isLoading) return <Loading />;
  if (dash.isError) return <Alert>{errorMessage(dash.error)}</Alert>;
  const d = dash.data!;
  const stats = [
    [Clock, "Time learned", formatDuration(d.totals.minutes) === "Self-paced" ? "0 min" : formatDuration(d.totals.minutes)],
    [CheckCircle2, "Completed", d.totals.completed],
    [Sparkles, "In progress", d.totals.in_progress],
    [Bookmark, "Bookmarks", d.totals.bookmarks],
    [SearchIcon, "Searches", d.totals.searches],
  ] as const;

  return (
    <>
      <PageHeader title={`Hi ${user?.name.split(" ")[0]} 👋`} subtitle={user?.goal || "Set a learning goal in your profile to get better recommendations."} />
      {user && !user.is_verified && (
        <Alert kind="info" className="mb-4">Please verify your email — we sent a link when you signed up. <Link href="/profile" className="underline">Resend</Link></Alert>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {stats.map(([Icon, label, value]) => (
          <Card key={label} className="p-4">
            <Icon className="mb-2 h-5 w-5 text-primary" />
            <p className="text-2xl font-bold" data-testid={`stat-${label}`}>{value}</p>
            <p className="text-xs text-muted-foreground">{label}</p>
          </Card>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="p-4 lg:col-span-2">
          <h2 className="mb-2 font-semibold">Minutes learned — last 14 days</h2>
          <div className="h-48" aria-label="Learning minutes chart">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={d.daily}>
                <XAxis dataKey="date" tickFormatter={(v: string) => v.slice(5)} fontSize={11} stroke="hsl(var(--muted-foreground))" />
                <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8 }} />
                <Area type="monotone" dataKey="minutes" stroke="hsl(var(--primary))" fill="hsl(var(--primary) / 0.2)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card className="p-4">
          <h2 className="mb-3 font-semibold">Roadmaps</h2>
          {d.roadmaps.length ? d.roadmaps.map((r) => (
            <Link key={r.id} href="/roadmaps" className="mb-3 block">
              <div className="flex justify-between text-sm"><span className="truncate">{r.title}</span><span>{r.progress_percent}%</span></div>
              <div className="mt-1 h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-primary" style={{ width: `${r.progress_percent}%` }} /></div>
            </Link>
          )) : <p className="text-sm text-muted-foreground">No roadmaps yet. <Link href="/roadmaps" className="text-primary hover:underline">Generate one</Link></p>}
        </Card>
      </div>

      <h2 className="mb-3 mt-8 text-lg font-semibold">Continue learning</h2>
      {d.continue_learning.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{d.continue_learning.map((r) => <ResourceCard key={r.id} resource={r} compact onToggleBookmark={(x) => toggle.mutate(x)} onOpen={(x) => trackOpen(x, true)} />)}</div>
      ) : <Empty title="Nothing in progress" hint="Open a resource and mark it started." action={<Link href="/search" className="text-primary hover:underline">Browse resources</Link>} />}

      <div className="mb-3 mt-8 flex items-center justify-between">
        <h2 className="text-lg font-semibold">Recommended for you {recs.data && <Badge tone={recs.data.generated_by === "ollama" ? "primary" : "muted"} className="ml-2">{recs.data.generated_by === "ollama" ? "AI-picked" : "Smart match"}</Badge>}</h2>
        <Button size="sm" onClick={() => recs.refetch()} disabled={recs.isFetching}>
          {recs.isFetching ? <Spinner /> : <Sparkles className="h-4 w-4" />} {recs.data ? "Refresh" : "Get recommendations"}
        </Button>
      </div>
      {recs.isError && <Alert>{errorMessage(recs.error)}</Alert>}
      {recs.data?.needs_profile && <Alert kind="info" className="mb-3">Add interests and a goal in your <Link href="/profile" className="underline">profile</Link> for tailored picks.</Alert>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {recs.data?.items.map(({ resource, reason }) => (
          <div key={resource.id} className="space-y-1.5">
            <ResourceCard resource={resource} compact onToggleBookmark={(x) => toggle.mutate(x)} onOpen={(x) => trackOpen(x, true)} />
            <p className="px-1 text-xs italic text-muted-foreground">“{reason}”</p>
          </div>
        ))}
      </div>
    </>
  );
}

export default function Page() {
  return <RequireAuth><Dashboard /></RequireAuth>;
}
