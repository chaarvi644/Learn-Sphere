"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { Alert, Card, Loading, Spinner } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api";
import { resetSchema } from "@/lib/schemas";

function ResetForm() {
  const token = useSearchParams().get("token") ?? "";
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof resetSchema>>({ resolver: zodResolver(resetSchema) });
  if (!token) return <Alert>This reset link is missing its token. Request a new one.</Alert>;
  if (done)
    return (
      <>
        <Alert kind="success">Password updated.</Alert>
        <Link href="/login" className="mt-4 inline-block text-primary hover:underline">Log in with your new password</Link>
      </>
    );
  return (
    <form
      className="space-y-4"
      onSubmit={handleSubmit(async (v) => {
        setError("");
        try {
          await api.post("/auth/reset-password", { token, password: v.password });
          setDone(true);
        } catch (e) {
          setError(errorMessage(e));
        }
      })}
    >
      {error && <Alert>{error}</Alert>}
      <Field label="New password" htmlFor="password" error={errors.password?.message}>
        <Input id="password" type="password" autoComplete="new-password" {...register("password")} />
      </Field>
      <Field label="Confirm password" htmlFor="confirm" error={errors.confirm?.message}>
        <Input id="confirm" type="password" autoComplete="new-password" {...register("confirm")} />
      </Field>
      <Button type="submit" className="w-full" disabled={isSubmitting}>
        {isSubmitting && <Spinner />} Set new password
      </Button>
    </form>
  );
}

export default function ResetPassword() {
  return (
    <Card className="mx-auto mt-8 max-w-md p-6">
      <h1 className="mb-4 text-2xl font-bold">Choose a new password</h1>
      <Suspense fallback={<Loading />}>
        <ResetForm />
      </Suspense>
    </Card>
  );
}
