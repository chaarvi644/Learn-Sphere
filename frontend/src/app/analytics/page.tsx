"use client";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { RequireAuth } from "@/components/require-auth";
import { Alert, Card, Loading, PageHeader } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api";

interface Analytics {
  totals: { minutes: number; completed: number; in_progress: number; bookmarks: number; searches: number };
  daily: { date: string; minutes: number; events: number; searches: number }[];
  status: { name: string; value: number }[];
  providers: { name: string; value: number }[];
  top_queries: { query: string; count: number }[];
  recent_searches: { query: string; results: number; at: string }[];
  activity: { kind: string; detail: string; minutes: number; at: string }[];
}

const COLORS = ["hsl(var(--primary))", "hsl(var(--success))", "#f59e0b", "#ec4899", "#06b6d4"];
const tip = { contentStyle: { background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8 } };

function Charts() {
  const q = useQuery({ queryKey: ["analytics"], queryFn: async () => (await api.get<Analytics>("/analytics?days=30")).data });
  if (q.isLoading) return <Loading />;
  if (q.isError) return <Alert>{errorMessage(q.error)}</Alert>;
  const a = q.data!;
  const axis = { stroke: "hsl(var(--muted-foreground))", fontSize: 11 };
  return (
    <>
      <PageHeader title="Learning analytics" subtitle="The last 30 days of activity." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-4">
          <h2 className="mb-2 font-semibold">Study minutes per day</h2>
          <div className="h-56"><ResponsiveContainer width="100%" height="100%"><LineChart data={a.daily}><CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" /><XAxis dataKey="date" tickFormatter={(v: string) => v.slice(5)} {...axis} /><YAxis allowDecimals={false} {...axis} /><Tooltip {...tip} /><Line type="monotone" dataKey="minutes" stroke="hsl(var(--primary))" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer></div>
        </Card>
        <Card className="p-4">
          <h2 className="mb-2 font-semibold">Searches per day</h2>
          <div className="h-56"><ResponsiveContainer width="100%" height="100%"><BarChart data={a.daily}><CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" /><XAxis dataKey="date" tickFormatter={(v: string) => v.slice(5)} {...axis} /><YAxis allowDecimals={false} {...axis} /><Tooltip {...tip} /><Bar dataKey="searches" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>
        </Card>
        <Card className="p-4">
          <h2 className="mb-2 font-semibold">Progress by status</h2>
          {a.status.length ? (
            <div className="h-56"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={a.status} dataKey="value" nameKey="name" outerRadius={80} label>{a.status.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip {...tip} /></PieChart></ResponsiveContainer></div>
          ) : <p className="py-16 text-center text-sm text-muted-foreground">No tracked resources yet.</p>}
        </Card>
        <Card className="p-4">
          <h2 className="mb-2 font-semibold">Top search terms</h2>
          {a.top_queries.length ? <ul className="space-y-1 text-sm">{a.top_queries.map((t) => <li key={t.query} className="flex justify-between"><span>{t.query}</span><span className="text-muted-foreground">{t.count}×</span></li>)}</ul> : <p className="py-16 text-center text-sm text-muted-foreground">No searches yet.</p>}
        </Card>
        <Card className="p-4 lg:col-span-2">
          <h2 className="mb-2 font-semibold">Recent activity</h2>
          {a.activity.length ? (
            <ul className="divide-y text-sm">{a.activity.map((x, i) => <li key={i} className="flex justify-between py-2"><span><span className="mr-2 rounded bg-muted px-1.5 py-0.5 text-xs">{x.kind}</span>{x.detail}</span><span className="text-muted-foreground">{new Date(x.at + "Z").toLocaleString()}</span></li>)}</ul>
          ) : <p className="py-6 text-center text-sm text-muted-foreground">Your activity history will appear here.</p>}
        </Card>
      </div>
    </>
  );
}

export default function Page() {
  return <RequireAuth><Charts /></RequireAuth>;
}
