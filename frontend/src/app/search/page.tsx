"use client";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { ResourceCard } from "@/components/resource-card";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { Alert, Card, Empty, Loading, PageHeader } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api";
import { trackOpen, useBookmarkToggle } from "@/lib/hooks";
import type { Meta, SearchResult } from "@/lib/types";

const PAGE_SIZE = 12;

function SearchView() {
  const sp = useSearchParams();
  const router = useRouter();
  const { user } = useAuth();
  const toggle = useBookmarkToggle();
  const [draft, setDraft] = useState(sp.get("q") ?? "");
  const [live, setLive] = useState(false);

  const get = (k: string) => sp.get(k) ?? "";
  const providers = sp.getAll("provider");
  const page = Number(get("page") || 1);

  const setParams = (patch: Record<string, string | string[] | null>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) {
      next.delete(k);
      if (Array.isArray(v)) v.forEach((x) => next.append(k, x));
      else if (v) next.set(k, v);
    }
    if (!("page" in patch)) next.delete("page");
    router.push(`/search?${next.toString()}`);
  };

  const meta = useQuery({ queryKey: ["meta"], queryFn: async () => (await api.get<Meta>("/resources/meta")).data, staleTime: 300_000 });
  const results = useQuery({
    queryKey: ["search", sp.toString(), live, user?.id],
    queryFn: async () => {
      const params = new URLSearchParams(sp.toString());
      params.set("page_size", String(PAGE_SIZE));
      if (live) params.set("live", "true");
      return (await api.get<SearchResult>(`/resources?${params.toString()}`)).data;
    },
    placeholderData: keepPreviousData,
  });

  const pages = results.data ? Math.max(1, Math.ceil(results.data.total / PAGE_SIZE)) : 1;
  const sel = (name: string, label: string, options: [string, string][]) => (
    <label className="block text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      <Select aria-label={label} value={get(name)} onChange={(e) => setParams({ [name]: e.target.value || null })}>
        <option value="">Any</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </Select>
    </label>
  );

  return (
    <>
      <PageHeader title="Search learning resources" subtitle="One search across every connected platform." />
      <form
        role="search"
        className="mb-6 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setParams({ q: draft.trim() || null });
        }}
      >
        <Input aria-label="Search" placeholder="What do you want to learn?" value={draft} onChange={(e) => setDraft(e.target.value)} />
        <Button type="submit">Search</Button>
      </form>

      <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
        <Card className="h-fit space-y-4 p-4">
          <h2 className="font-semibold">Filters</h2>
          <fieldset>
            <legend className="mb-1 text-sm font-medium">Platform</legend>
            <div className="max-h-48 space-y-1 overflow-y-auto">
              {meta.data?.providers.map((p) => (
                <label key={p.slug} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={providers.includes(p.slug)}
                    onChange={(e) => setParams({ provider: e.target.checked ? [...providers, p.slug] : providers.filter((x) => x !== p.slug) })}
                  />
                  {p.name}
                </label>
              ))}
            </div>
          </fieldset>
          {sel("is_free", "Price", [["true", "Free"], ["false", "Paid"]])}
          {sel("difficulty", "Difficulty", (meta.data?.difficulties ?? []).map((d) => [d, d]))}
          {sel("resource_type", "Type", (meta.data?.types ?? []).map((d) => [d, d]))}
          {sel("category", "Category", (meta.data?.categories ?? []).map((c) => [c.slug, c.name]))}
          {sel("max_duration", "Duration", [["60", "Up to 1 hour"], ["240", "Up to 4 hours"], ["1200", "Up to 20 hours"]])}
          {sel("sort", "Sort by", [["relevance", "Relevance"], ["newest", "Newest"], ["duration_asc", "Shortest first"], ["duration_desc", "Longest first"], ["title", "Title A–Z"]])}
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={live} onChange={(e) => setLive(e.target.checked)} />
            <span>Also query live providers (YouTube, Microsoft Learn)</span>
          </label>
          <Button variant="outline" size="sm" className="w-full" onClick={() => router.push(`/search?q=${encodeURIComponent(get("q"))}`)}>
            Clear filters
          </Button>
        </Card>

        <section aria-live="polite">
          {results.isLoading && <Loading label="Searching…" />}
          {results.isError && <Alert>{errorMessage(results.error)}</Alert>}
          {results.data?.warnings.map((w) => <Alert key={w} kind="info" className="mb-3">{w}</Alert>)}
          {results.data && (
            <>
              <p className="mb-3 text-sm text-muted-foreground" data-testid="result-count">
                {results.data.total} result{results.data.total === 1 ? "" : "s"}
                {get("q") && <> for “{get("q")}”</>}
              </p>
              {results.data.items.length === 0 ? (
                <Empty title="No resources found" hint="Try a broader term, remove filters, or enable live providers." />
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {results.data.items.map((r) => (
                    <ResourceCard key={r.id} resource={r} onToggleBookmark={user ? (x) => toggle.mutate(x) : undefined} onOpen={(x) => trackOpen(x, !!user)} />
                  ))}
                </div>
              )}
              {pages > 1 && (
                <nav aria-label="Pagination" className="mt-6 flex items-center justify-center gap-3">
                  <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setParams({ page: String(page - 1) })}>Previous</Button>
                  <span className="text-sm">Page {page} of {pages}</span>
                  <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setParams({ page: String(page + 1) })}>Next</Button>
                </nav>
              )}
            </>
          )}
        </section>
      </div>
    </>
  );
}

export default function SearchPage() {
  return (
    <Suspense fallback={<Loading />}>
      <SearchView />
    </Suspense>
  );
}
