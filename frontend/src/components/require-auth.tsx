"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "./auth-provider";
import { Loading } from "./ui/misc";

export function RequireAuth({ children, admin = false }: { children: React.ReactNode; admin?: boolean }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);
  if (loading || !user) return <Loading />;
  if (admin && user.role !== "admin")
    return <p className="py-16 text-center text-muted-foreground">403 — administrators only.</p>;
  return <>{children}</>;
}
