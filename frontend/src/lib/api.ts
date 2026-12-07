import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";
import type { AuthResponse } from "./types";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

/**
 * The short-lived access token lives ONLY in this module's memory — never in localStorage or
 * sessionStorage — so an XSS bug cannot read it from storage. Persistence across reloads comes
 * from the HttpOnly refresh cookie, which JavaScript cannot read at all.
 */
let accessToken: string | null = null;
export const tokenStore = {
  get: () => accessToken,
  set: (t: string | null) => {
    accessToken = t;
  },
};

export const api = axios.create({ baseURL: API_URL, withCredentials: true });

api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const t = tokenStore.get();
  if (t) config.headers.Authorization = `Bearer ${t}`;
  return config;
});

let refreshing: Promise<AuthResponse | null> | null = null;

/** Single-flight refresh: concurrent 401s share one /auth/refresh call. */
export function refreshSession(): Promise<AuthResponse | null> {
  if (!refreshing) {
    refreshing = axios
      .post<AuthResponse>(`${API_URL}/auth/refresh`, null, { withCredentials: true })
      .then((r) => {
        tokenStore.set(r.data.access_token);
        return r.data;
      })
      .catch(() => {
        tokenStore.set(null);
        return null;
      })
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

api.interceptors.response.use(
  (r) => r,
  async (error: AxiosError) => {
    const cfg = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined;
    const isAuthCall = cfg?.url?.startsWith("/auth/");
    if (error.response?.status === 401 && cfg && !cfg._retried && !isAuthCall) {
      cfg._retried = true;
      const session = await refreshSession();
      if (session) {
        cfg.headers.Authorization = `Bearer ${session.access_token}`;
        return api(cfg);
      }
      if (typeof window !== "undefined") window.dispatchEvent(new Event("ls:session-expired"));
    }
    return Promise.reject(error);
  },
);

export function errorMessage(e: unknown): string {
  if (axios.isAxiosError(e)) {
    const d = e.response?.data?.detail;
    if (typeof d === "string") return d;
    if (!e.response) return "Cannot reach the server. Is the backend running?";
    return `Request failed (${e.response.status})`;
  }
  return e instanceof Error ? e.message : "Something went wrong";
}
