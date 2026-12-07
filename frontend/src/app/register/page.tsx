"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useAuth } from "@/components/auth-provider";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { Alert, Card, Spinner } from "@/components/ui/misc";
import { errorMessage } from "@/lib/api";
import { registerSchema, type RegisterForm } from "@/lib/schemas";

export default function RegisterPage() {
  const { register: signUp } = useAuth();
  const router = useRouter();
  const [error, setError] = useState("");
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<RegisterForm>({ resolver: zodResolver(registerSchema) });

  return (
    <Card className="mx-auto mt-8 max-w-md p-6">
      <h1 className="text-2xl font-bold">Create your account</h1>
      <p className="mb-6 text-sm text-muted-foreground">Free forever. We&apos;ll email you a verification link.</p>
      <form
        className="space-y-4"
        onSubmit={handleSubmit(async (v) => {
          setError("");
          try {
            await signUp(v.name, v.email, v.password);
            router.push("/profile?welcome=1");
          } catch (e) {
            setError(errorMessage(e));
          }
        })}
      >
        {error && <Alert>{error}</Alert>}
        <Field label="Name" htmlFor="name" error={errors.name?.message}>
          <Input id="name" autoComplete="name" {...register("name")} />
        </Field>
        <Field label="Email" htmlFor="email" error={errors.email?.message}>
          <Input id="email" type="email" autoComplete="email" {...register("email")} />
        </Field>
        <Field label="Password" htmlFor="password" error={errors.password?.message}>
          <Input id="password" type="password" autoComplete="new-password" {...register("password")} />
        </Field>
        <Field label="Confirm password" htmlFor="confirm" error={errors.confirm?.message}>
          <Input id="confirm" type="password" autoComplete="new-password" {...register("confirm")} />
        </Field>
        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting && <Spinner />} Sign up
        </Button>
      </form>
      <p className="mt-4 text-sm">
        Already registered? <Link href="/login" className="text-primary hover:underline">Log in</Link>
      </p>
    </Card>
  );
}
