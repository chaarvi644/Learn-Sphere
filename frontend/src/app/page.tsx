"use client";
import { BarChart3, Bot, Compass, Map, Search, ShieldCheck, Target } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { Card } from "@/components/ui/misc";

const FEATURES = [
  [Compass, "Universal search", "One query across YouTube, Coursera, Udemy, NPTEL, Microsoft Learn, AWS, Google, freeCodeCamp, Cisco and Infosys."],
  [Map, "AI roadmaps", "Staged, personalised learning paths with prerequisites, resources, durations and practice projects."],
  [Bot, "Local AI assistant", "A streaming chat tutor powered by a model running on your own machine via Ollama — no cloud AI, no API fees."],
  [Target, "Skill-gap analysis", "Compare your skills with a target job role and get a learning path for what's missing."],
  [BarChart3, "Progress analytics", "Track started, ongoing and completed resources, study time and roadmap completion."],
  [ShieldCheck, "Private by design", "HttpOnly refresh cookies, Argon2 password hashing and role-based access control."],
] as const;

const PLATFORMS = ["YouTube", "Coursera", "Udemy", "NPTEL", "Microsoft Learn", "AWS Skill Builder", "Google Skills", "freeCodeCamp", "Cisco Skills for All", "Infosys Springboard"];

export default function Landing() {
  const [q, setQ] = useState("");
  const router = useRouter();
  const { user } = useAuth();
  return (
    <div className="space-y-20">
      <section className="mx-auto max-w-3xl pt-8 text-center">
        <p className="mb-3 inline-block rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
          AI-powered · runs on a local model
        </p>
        <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">Find the best way to learn anything.</h1>
        <p className="mt-4 text-lg text-muted-foreground">
          Search every major learning platform at once, get a personalised roadmap, and track your progress in one place.
        </p>
        <form
          role="search"
          className="mx-auto mt-8 flex max-w-xl gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            router.push(`/search?q=${encodeURIComponent(q)}`);
          }}
        >
          <Input aria-label="Search topics" placeholder="Try “python”, “docker”, “machine learning”…" value={q} onChange={(e) => setQ(e.target.value)} className="h-12" />
          <Button type="submit" className="h-12 px-6">
            <Search className="h-4 w-4" /> Search
          </Button>
        </form>
        {!user && (
          <p className="mt-4 text-sm text-muted-foreground">
            New here?{" "}
            <Link href="/register" className="font-medium text-primary hover:underline">
              Create a free account
            </Link>
          </p>
        )}
      </section>

      <section aria-labelledby="platforms" className="text-center">
        <h2 id="platforms" className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          One search, ten platforms
        </h2>
        <div className="flex flex-wrap justify-center gap-2">
          {PLATFORMS.map((p) => (
            <span key={p} className="rounded-full border bg-card px-4 py-1.5 text-sm">
              {p}
            </span>
          ))}
        </div>
      </section>

      <section aria-labelledby="features">
        <h2 id="features" className="mb-8 text-center text-2xl font-bold">
          Everything you need to learn with intent
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(([Icon, title, text]) => (
            <Card key={title} className="p-5">
              <Icon className="mb-3 h-6 w-6 text-primary" />
              <h3 className="font-semibold">{title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{text}</p>
            </Card>
          ))}
        </div>
      </section>

      <section className="rounded-xl bg-primary px-6 py-12 text-center text-primary-foreground">
        <h2 className="text-2xl font-bold">Ready to build your roadmap?</h2>
        <p className="mx-auto mt-2 max-w-md opacity-90">Sign up, tell us your goal, and get a staged plan in seconds.</p>
        <Link href={user ? "/roadmaps" : "/register"} className={`${buttonVariants({ variant: "outline" })} mt-6 text-foreground`}>
          {user ? "Open roadmaps" : "Get started — it's free"}
        </Link>
      </section>
    </div>
  );
}
