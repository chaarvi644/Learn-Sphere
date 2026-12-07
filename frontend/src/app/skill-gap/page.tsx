"use client";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { RequireAuth } from "@/components/require-auth";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { Alert, Badge, Card, PageHeader, Spinner } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api";
import type { SkillGap } from "@/lib/types";

function GapAnalysis() {
  const { user } = useAuth();
  const [role, setRole] = useState("");
  const [skills, setSkills] = useState((user?.skills ?? []).join(", "));
  const roles = useQuery({ queryKey: ["roles"], queryFn: async () => (await api.get<string[]>("/ai/roles")).data, staleTime: Infinity });
  const run = useMutation({
    mutationFn: async () => (await api.post<SkillGap>("/ai/skill-gap", { role, skills: skills.split(",").map((s) => s.trim()).filter(Boolean) })).data,
  });
  const r = run.data;
  return (
    <>
      <PageHeader title="Skill gap analysis" subtitle="Compare what you know with what a target job role needs." />
      <Card className="mb-6 p-4">
        <form className="grid gap-3 md:grid-cols-[1fr_1.5fr_auto] md:items-end" onSubmit={(e) => { e.preventDefault(); if (role.trim().length > 1) run.mutate(); }}>
          <Field label="Target role" htmlFor="role">
            <Input id="role" list="roles" placeholder="e.g. Data Analyst" value={role} onChange={(e) => setRole(e.target.value)} />
            <datalist id="roles">{roles.data?.map((x) => <option key={x} value={x} />)}</datalist>
          </Field>
          <Field label="Your skills (comma-separated)" htmlFor="skills"><Input id="skills" placeholder="python, sql, git" value={skills} onChange={(e) => setSkills(e.target.value)} /></Field>
          <Button type="submit" disabled={run.isPending}>{run.isPending && <Spinner />} Analyse</Button>
        </form>
      </Card>
      {run.error && <Alert>{errorMessage(run.error)}</Alert>}
      {r && (
        <div className="space-y-6" data-testid="gap-result">
          <Card className="p-5">
            <div className="flex items-center gap-4">
              <div className="flex h-20 w-20 items-center justify-center rounded-full border-4 border-primary text-xl font-bold">{r.match_percent}%</div>
              <div><h2 className="text-lg font-semibold capitalize">{r.role}</h2><p className="text-sm text-muted-foreground">{r.summary}</p></div>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div><h3 className="mb-2 text-sm font-semibold">You have</h3><div className="flex flex-wrap gap-1.5">{r.have.length ? r.have.map((s) => <Badge key={s} tone="success">{s}</Badge>) : <span className="text-sm text-muted-foreground">—</span>}</div></div>
              <div><h3 className="mb-2 text-sm font-semibold">Missing</h3><div className="flex flex-wrap gap-1.5">{r.missing.length ? r.missing.map((s) => <Badge key={s} tone="warn">{s}</Badge>) : <span className="text-sm text-muted-foreground">Nothing — great!</span>}</div></div>
            </div>
          </Card>
          {r.learning_path.map((p) => (
            <Card key={p.skill} className="p-4">
              <h3 className="mb-2 font-semibold capitalize">Learn: {p.skill}</h3>
              <ul className="space-y-1 text-sm">{p.resources.map((x) => <li key={x.id}><a href={`/resources/${x.id}`} className="text-primary hover:underline">{x.title}</a></li>)}</ul>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

export default function Page() {
  return <RequireAuth><GapAnalysis /></RequireAuth>;
}
