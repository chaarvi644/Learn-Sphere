"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { Alert, Card, Loading } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api";

function Verify() {
  const token = useSearchParams().get("token");
  const { user, setUser } = useAuth();
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [error, setError] = useState("");
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    if (!token) {
      setError("This verification link is missing its token.");
      setState("error");
      return;
    }
    api
      .post("/auth/verify-email", { token })
      .then(() => {
        setState("ok");
        if (user) setUser({ ...user, is_verified: true });
      })
      .catch((e) => {
        setError(errorMessage(e));
        setState("error");
      });
  }, [token, user, setUser]);
  if (state === "loading") return <Loading label="Verifying…" />;
  if (state === "error") return <Alert>{error}</Alert>;
  return (
    <>
      <Alert kind="success">Your email is verified. Thanks!</Alert>
      <Link href="/dashboard" className="mt-4 inline-block text-primary hover:underline">Go to dashboard</Link>
    </>
  );
}

export default function VerifyEmail() {
  return (
    <Card className="mx-auto mt-8 max-w-md p-6">
      <h1 className="mb-4 text-2xl font-bold">Email verification</h1>
      <Suspense fallback={<Loading />}>
        <Verify />
      </Suspense>
    </Card>
  );
}
