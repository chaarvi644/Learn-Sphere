"use client";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { RequireAuth } from "@/components/require-auth";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form";
import { Alert, Badge, Card, PageHeader } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api";
import type { User } from "@/lib/types";

const split = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

function Profile() {
  const { user, setUser } = useAuth();
  const [name, setName] = useState(user!.name);
  const [goal, setGoal] = useState(user!.goal);
  const [interests, setInterests] = useState(user!.interests.join(", "));
  const [skills, setSkills] = useState(user!.skills.join(", "));
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [msg, setMsg] = useState("");

  const save = useMutation({
    mutationFn: async () => (await api.patch<User>("/users/me", { name, goal, interests: split(interests), skills: split(skills) })).data,
    onSuccess: (u) => { setUser(u); setMsg("Profile saved"); },
  });
  const resend = useMutation({ mutationFn: async () => (await api.post("/auth/resend-verification")).data.message as string, onSuccess: setMsg });
  const pw = useMutation({
    mutationFn: () => api.post("/auth/change-password", { current_password: cur, new_password: next }),
    onSuccess: () => { setMsg("Password changed — please log in again on other devices."); setCur(""); setNext(""); },
  });
  const err = save.error ?? resend.error ?? pw.error;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader title="Your profile" subtitle={user!.email} actions={<Badge tone={user!.is_verified ? "success" : "warn"}>{user!.is_verified ? "Email verified" : "Email not verified"}</Badge>} />
      {msg && <Alert kind="success">{msg}</Alert>}
      {err && <Alert>{errorMessage(err)}</Alert>}
      {!user!.is_verified && (
        <Alert kind="info">
          Confirm your email using the link we sent. <button className="underline" onClick={() => resend.mutate()} disabled={resend.isPending}>Resend verification email</button>
        </Alert>
      )}
      <Card className="space-y-4 p-5">
        <h2 className="font-semibold">Learning profile</h2>
        <p className="text-sm text-muted-foreground">Used by the AI for recommendations, roadmaps and skill-gap analysis.</p>
        <Field label="Name" htmlFor="pname"><Input id="pname" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Learning goal" htmlFor="goal"><Textarea id="goal" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="e.g. Land a junior data analyst role in 6 months" /></Field>
        <Field label="Interests (comma-separated)" htmlFor="interests"><Input id="interests" value={interests} onChange={(e) => setInterests(e.target.value)} placeholder="python, machine learning, cloud" /></Field>
        <Field label="Current skills (comma-separated)" htmlFor="skills"><Input id="skills" value={skills} onChange={(e) => setSkills(e.target.value)} placeholder="html, sql, git" /></Field>
        <Button onClick={() => { setMsg(""); save.mutate(); }} disabled={save.isPending}>Save profile</Button>
      </Card>
      <Card className="space-y-4 p-5">
        <h2 className="font-semibold">Change password</h2>
        <Field label="Current password" htmlFor="cur"><Input id="cur" type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
        <Field label="New password (min 8 characters)" htmlFor="new"><Input id="new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
        <Button variant="outline" onClick={() => { setMsg(""); pw.mutate(); }} disabled={pw.isPending || next.length < 8 || !cur}>Update password</Button>
      </Card>
    </div>
  );
}

export default function Page() {
  return <RequireAuth><Profile /></RequireAuth>;
}
