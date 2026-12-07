"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, refreshSession, tokenStore } from "@/lib/api";
import type { AuthResponse, User } from "@/lib/types";

interface AuthCtx {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (name: string, email: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
  setUser: (u: User) => void;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const qc = useQueryClient();
  const router = useRouter();

  // Restore the session on page load from the HttpOnly refresh cookie.
  useEffect(() => {
    let cancelled = false;
    refreshSession().then((s) => {
      if (!cancelled) {
        setUser(s?.user ?? null);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onExpired = () => {
      tokenStore.set(null);
      setUser(null);
      qc.clear();
      router.push("/login");
    };
    window.addEventListener("ls:session-expired", onExpired);
    return () => window.removeEventListener("ls:session-expired", onExpired);
  }, [qc, router]);

  const accept = useCallback((data: AuthResponse) => {
    tokenStore.set(data.access_token);
    setUser(data.user);
    return data.user;
  }, []);

  const value = useMemo<AuthCtx>(
    () => ({
      user,
      loading,
      setUser,
      login: async (email, password) => accept((await api.post<AuthResponse>("/auth/login", { email, password })).data),
      register: async (name, email, password) =>
        accept((await api.post<AuthResponse>("/auth/register", { name, email, password })).data),
      logout: async () => {
        await api.post("/auth/logout").catch(() => undefined);
        tokenStore.set(null);
        setUser(null);
        qc.clear();
      },
    }),
    [user, loading, accept, qc],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
