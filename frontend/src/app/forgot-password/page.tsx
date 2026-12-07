"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { Alert, Card, Spinner } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api";
import { forgotSchema } from "@/lib/schemas";

export default function ForgotPassword() {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof forgotSchema>>({ resolver: zodResolver(forgotSchema) });
  return (
    <Card className="mx-auto mt-8 max-w-md p-6">
      <h1 className="text-2xl font-bold">Forgot your password?</h1>
      <p className="mb-6 text-sm text-muted-foreground">Enter your email and we&apos;ll send a reset link.</p>
      <form
        className="space-y-4"
        onSubmit={handleSubmit(async (v) => {
          setError("");
          try {
            setMessage((await api.post("/auth/forgot-password", v)).data.message);
          } catch (e) {
            setError(errorMessage(e));
          }
        })}
      >
        {error && <Alert>{error}</Alert>}
        {message && <Alert kind="success">{message}</Alert>}
        <Field label="Email" htmlFor="email" error={errors.email?.message}>
          <Input id="email" type="email" {...register("email")} />
        </Field>
        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting && <Spinner />} Send reset link
        </Button>
      </form>
      <Link href="/login" className="mt-4 inline-block text-sm text-primary hover:underline">Back to log in</Link>
    </Card>
  );
}
