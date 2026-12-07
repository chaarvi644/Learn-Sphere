"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { RequireAuth } from "@/components/require-auth";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { Alert, Badge, Card, Loading, PageHeader } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api";
import type { Resource, User } from "@/lib/types";
import { cn } from "@/lib/utils";

type Tab = "users" | "resources" | "categories" | "providers";
interface Provider { slug: string; name: string; kind: string; enabled: boolean; configured: boolean; notes: string }
interface Category { id: number; name: string }

const useInvalidate = () => {
  const qc = useQueryClient();
  return (...keys: string[]) => keys.forEach((k) => qc.invalidateQueries({ queryKey: ["admin", k] }));
};

function Users() {
  const inv = useInvalidate();
  const [q, setQ] = useState("");
  const users = useQuery({ queryKey: ["admin", "users", q], queryFn: async () => (await api.get<User[]>("/admin/users", { params: { q } })).data });
  const patch = useMutation({
    mutationFn: ({ id, ...params }: { id: number; role?: string; is_active?: boolean }) => api.patch(`/admin/users/${id}`, null, { params }),
    onSuccess: () => inv("users", "stats"),
  });
  return (
    <>
      <Input aria-label="Search users" placeholder="Search by name or email…" value={q} onChange={(e) => setQ(e.target.value)} className="mb-3 max-w-sm" />
      {patch.error && <Alert className="mb-3">{errorMessage(patch.error)}</Alert>}
      {users.isLoading ? <Loading /> : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b text-left text-muted-foreground"><tr><th className="p-3">User</th><th>Role</th><th>Status</th><th>Joined</th><th className="pr-3 text-right">Actions</th></tr></thead>
            <tbody>
              {users.data?.map((u) => (
                <tr key={u.id} className="border-b last:border-0" data-testid="user-row">
                  <td className="p-3"><div className="font-medium">{u.name}</div><div className="text-xs text-muted-foreground">{u.email}</div></td>
                  <td><Badge tone={u.role === "admin" ? "primary" : "muted"}>{u.role}</Badge></td>
                  <td><Badge tone={u.is_active ? "success" : "warn"}>{u.is_active ? "active" : "disabled"}</Badge></td>
                  <td>{new Date(u.created_at).toLocaleDateString()}</td>
                  <td className="space-x-1 pr-3 text-right">
                    <Button size="sm" variant="outline" onClick={() => patch.mutate({ id: u.id, role: u.role === "admin" ? "user" : "admin" })}>{u.role === "admin" ? "Make user" : "Make admin"}</Button>
                    <Button size="sm" variant="outline" onClick={() => patch.mutate({ id: u.id, is_active: !u.is_active })}>{u.is_active ? "Disable" : "Enable"}</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}

function Resources() {
  const inv = useInvalidate();
  const [q, setQ] = useState("");
  const blank = { title: "", url: "", provider: "freecodecamp", description: "", difficulty: "beginner", resource_type: "course", is_free: true, tags: "" };
  const [form, setForm] = useState(blank);
  const list = useQuery({ queryKey: ["admin", "resources", q], queryFn: async () => (await api.get<Resource[]>("/admin/resources", { params: { q } })).data });
  const providers = useQuery({ queryKey: ["admin", "providers"], queryFn: async () => (await api.get<Provider[]>("/admin/providers")).data });
  const add = useMutation({
    mutationFn: () => api.post("/admin/resources", { ...form, tags: form.tags.split(",").map((t) => t.trim()).filter(Boolean) }),
    onSuccess: () => { setForm(blank); inv("resources", "stats"); },
  });
  const del = useMutation({ mutationFn: (id: number) => api.delete(`/admin/resources/${id}`), onSuccess: () => inv("resources", "stats") });
  const toggle = useMutation({ mutationFn: (r: Resource) => api.put(`/admin/resources/${r.id}`, { is_active: !r.is_active }), onSuccess: () => inv("resources") });
  const set = (k: string, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));
  return (
    <>
      <Card className="mb-4 p-4">
        <h2 className="mb-3 font-semibold">Add resource</h2>
        <form className="grid gap-2 md:grid-cols-3" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
          <Input aria-label="Title" placeholder="Title" required value={form.title} onChange={(e) => set("title", e.target.value)} />
          <Input aria-label="URL" placeholder="https://…" required value={form.url} onChange={(e) => set("url", e.target.value)} />
          <Select aria-label="Provider" value={form.provider} onChange={(e) => set("provider", e.target.value)}>{providers.data?.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}</Select>
          <Select aria-label="Difficulty" value={form.difficulty} onChange={(e) => set("difficulty", e.target.value)}><option>beginner</option><option>intermediate</option><option>advanced</option></Select>
          <Select aria-label="Type" value={form.resource_type} onChange={(e) => set("resource_type", e.target.value)}>{["course", "video", "tutorial", "documentation", "certification", "project", "article"].map((t) => <option key={t}>{t}</option>)}</Select>
          <Input aria-label="Tags" placeholder="tags, comma-separated" value={form.tags} onChange={(e) => set("tags", e.target.value)} />
          <Input aria-label="Description" className="md:col-span-2" placeholder="Description" value={form.description} onChange={(e) => set("description", e.target.value)} />
          <div className="flex items-center gap-3"><label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={form.is_free} onChange={(e) => set("is_free", e.target.checked)} /> Free</label><Button type="submit" disabled={add.isPending}>Add</Button></div>
        </form>
        {add.error && <Alert className="mt-3">{errorMessage(add.error)}</Alert>}
        {add.isSuccess && <Alert kind="success" className="mt-3">Resource added.</Alert>}
      </Card>
      <Input aria-label="Filter resources" placeholder="Filter by title…" value={q} onChange={(e) => setQ(e.target.value)} className="mb-3 max-w-sm" />
      {del.error && <Alert className="mb-3">{errorMessage(del.error)}</Alert>}
      {list.isLoading ? <Loading /> : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b text-left text-muted-foreground"><tr><th className="p-3">Title</th><th>Provider</th><th>Level</th><th>Status</th><th className="pr-3 text-right">Actions</th></tr></thead>
            <tbody>
              {list.data?.map((r) => (
                <tr key={r.id} className="border-b last:border-0" data-testid="resource-row">
                  <td className="max-w-xs truncate p-3">{r.title}</td><td>{r.provider}</td><td>{r.difficulty}</td>
                  <td><Badge tone={r.is_active ? "success" : "warn"}>{r.is_active ? "active" : "hidden"}</Badge></td>
                  <td className="space-x-1 pr-3 text-right">
                    <Button size="sm" variant="outline" onClick={() => toggle.mutate(r)}>{r.is_active ? "Hide" : "Show"}</Button>
                    <Button size="icon" variant="ghost" aria-label={`Delete ${r.title}`} onClick={() => confirm(`Delete “${r.title}”?`) && del.mutate(r.id)}><Trash2 className="h-4 w-4" /></Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}

function Categories() {
  const inv = useInvalidate();
  const [name, setName] = useState("");
  const list = useQuery({ queryKey: ["admin", "categories"], queryFn: async () => (await api.get<Category[]>("/admin/categories")).data });
  const add = useMutation({ mutationFn: () => api.post("/admin/categories", { name }), onSuccess: () => { setName(""); inv("categories", "stats"); } });
  const del = useMutation({ mutationFn: (id: number) => api.delete(`/admin/categories/${id}`), onSuccess: () => inv("categories", "stats") });
  return (
    <>
      <form className="mb-4 flex max-w-md gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) add.mutate(); }}>
        <Input aria-label="New category" placeholder="New category name" value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit">Add</Button>
      </form>
      {(add.error || del.error) && <Alert className="mb-3">{errorMessage(add.error ?? del.error)}</Alert>}
      <div className="flex flex-wrap gap-2">
        {list.data?.map((c) => (
          <span key={c.id} className="inline-flex items-center gap-1 rounded-full border bg-card py-1 pl-3 pr-1 text-sm" data-testid="category-chip">
            {c.name}
            <button aria-label={`Delete category ${c.name}`} className="rounded-full p-1 hover:bg-muted" onClick={() => del.mutate(c.id)}><Trash2 className="h-3.5 w-3.5" /></button>
          </span>
        ))}
      </div>
    </>
  );
}

function Providers() {
  const inv = useInvalidate();
  const list = useQuery({ queryKey: ["admin", "providers"], queryFn: async () => (await api.get<Provider[]>("/admin/providers")).data });
  const toggle = useMutation({ mutationFn: (p: Provider) => api.patch(`/admin/providers/${p.slug}`, { enabled: !p.enabled }), onSuccess: () => inv("providers") });
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {toggle.error && <Alert className="md:col-span-2">{errorMessage(toggle.error)}</Alert>}
      {list.data?.map((p) => (
        <Card key={p.slug} className="flex items-center justify-between gap-3 p-4" data-testid="provider-card">
          <div>
            <div className="flex items-center gap-2 font-semibold">{p.name} <Badge>{p.kind}</Badge></div>
            <p className="mt-1 text-xs text-muted-foreground">{p.notes}</p>
            {p.kind === "api" && <p className={cn("mt-1 text-xs", p.configured ? "text-success" : "text-amber-600")}>{p.configured ? "Configured" : "API key missing — set it in backend/.env"}</p>}
          </div>
          <Button size="sm" variant={p.enabled ? "outline" : "default"} onClick={() => toggle.mutate(p)}>{p.enabled ? "Disable" : "Enable"}</Button>
        </Card>
      ))}
    </div>
  );
}

function Admin() {
  const [tab, setTab] = useState<Tab>("users");
  const stats = useQuery({ queryKey: ["admin", "stats"], queryFn: async () => (await api.get<Record<string, number>>("/admin/stats")).data });
  return (
    <>
      <PageHeader title="Admin dashboard" subtitle="Manage users, resources, categories and provider integrations." />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {(["users", "resources", "categories", "providers"] as const).map((k) => (
          <Card key={k} className="p-4"><p className="text-2xl font-bold" data-testid={`admin-stat-${k}`}>{stats.data?.[k] ?? "–"}</p><p className="text-xs capitalize text-muted-foreground">{k}</p></Card>
        ))}
      </div>
      <div role="tablist" className="mb-4 flex gap-1 border-b">
        {(["users", "resources", "categories", "providers"] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cn("-mb-px border-b-2 px-4 py-2 text-sm font-medium capitalize", tab === t ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>{t}</button>
        ))}
      </div>
      {tab === "users" && <Users />}
      {tab === "resources" && <Resources />}
      {tab === "categories" && <Categories />}
      {tab === "providers" && <Providers />}
    </>
  );
}

export default function Page() {
  return <RequireAuth admin><Admin /></RequireAuth>;
}
