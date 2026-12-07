"use client";
import { GraduationCap, LogOut, Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { useAuth } from "./auth-provider";
import { ThemeToggle } from "./theme-toggle";
import { Button, buttonVariants } from "./ui/button";

const USER_LINKS = [
  ["/dashboard", "Dashboard"],
  ["/search", "Search"],
  ["/roadmaps", "Roadmaps"],
  ["/assistant", "Assistant"],
  ["/skill-gap", "Skill gap"],
  ["/bookmarks", "Library"],
  ["/progress", "Progress"],
  ["/analytics", "Analytics"],
] as const;

export function Navbar() {
  const { user, logout } = useAuth();
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const links: (readonly [string, string])[] = user ? [...USER_LINKS] : [["/search", "Search"]];
  if (user?.role === "admin") links.push(["/admin", "Admin"]);

  const linkCls = (href: string) =>
    cn("rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-muted", path.startsWith(href) && "bg-muted text-primary");

  return (
    <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-2 px-4">
        <Link href={user ? "/dashboard" : "/"} className="mr-3 flex items-center gap-2 font-bold">
          <GraduationCap className="h-6 w-6 text-primary" /> LearnSphere
        </Link>
        <nav aria-label="Main" className="hidden flex-1 items-center gap-0.5 lg:flex">
          {links.map(([href, label]) => (
            <Link key={href} href={href} className={linkCls(href)}>
              {label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1 lg:ml-0">
          <ThemeToggle />
          {user ? (
            <>
              <Link href="/profile" className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "hidden sm:inline-flex")}>
                {user.name}
              </Link>
              <Button
                variant="outline"
                size="sm"
                onClick={async () => {
                  await logout();
                  router.push("/");
                }}
              >
                <LogOut className="h-4 w-4" /> Log out
              </Button>
            </>
          ) : (
            <>
              <Link href="/login" className={buttonVariants({ variant: "ghost", size: "sm" })}>
                Log in
              </Link>
              <Link href="/register" className={buttonVariants({ size: "sm" })}>
                Sign up
              </Link>
            </>
          )}
          <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Toggle menu" onClick={() => setOpen(!open)}>
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </Button>
        </div>
      </div>
      {open && (
        <nav aria-label="Mobile" className="grid gap-1 border-t p-3 lg:hidden">
          {[...links, ...(user ? ([["/profile", "Profile"]] as const) : [])].map(([href, label]) => (
            <Link key={href} href={href} className={linkCls(href)} onClick={() => setOpen(false)}>
              {label}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}
