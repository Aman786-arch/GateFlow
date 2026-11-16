"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { credentialsSchema } from "@gateflow/contracts";
import { Waypoints } from "lucide-react";
import { Button } from "@/components/ui/button";
import { authRequest } from "./api";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [registered, setRegistered] = useState(false);
  const register = mode === "register";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const input = credentialsSchema.safeParse({ email, password });
    if (!input.success) { setError("Enter a valid email and a password between 12 and 128 characters."); return; }
    setBusy(true);
    try {
      await authRequest(registered ? "login" : mode, input.data);
      setPassword("");
      if (register && !registered) setRegistered(true);
      else window.location.replace("/overview");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not complete this request.");
      setPassword("");
    } finally { setBusy(false); }
  }
  return <main className="flex min-h-screen items-center justify-center px-4 py-12">
    <section className="w-full max-w-md rounded-xl border border-border bg-card p-6 sm:p-8" aria-labelledby="auth-title">
      <Link href="/" className="mb-8 flex items-center gap-3 text-lg font-semibold"><Waypoints className="size-6 text-primary" aria-hidden="true" />GateFlow</Link>
      <h1 id="auth-title" className="text-2xl font-semibold tracking-tight">{registered ? "Account created" : register ? "Create your workspace account" : "Sign in to your workspace"}</h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">{registered ? "Your account is ready. Enter your password to sign in." : register ? "Registration is available in local development. Hosted instances may disable signup." : "Manage your personal API infrastructure."}</p>
      <form onSubmit={submit} className="mt-6 space-y-5" aria-busy={busy}>
        <div><label htmlFor="email" className="text-sm font-medium">Email</label><input id="email" name="email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} disabled={busy} className="auth-input" /></div>
        <div><label htmlFor="password" className="text-sm font-medium">Password</label><input id="password" name="password" type="password" autoComplete={register && !registered ? "new-password" : "current-password"} required minLength={12} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} disabled={busy} aria-describedby="password-help auth-error" className="auth-input" /><p id="password-help" className="mt-2 text-xs text-muted-foreground">12–128 characters. Spaces are preserved.</p></div>
        <p id="auth-error" role="alert" className="text-sm text-destructive">{error}</p>
        {registered && <p role="status" className="text-sm text-primary">Registration succeeded. Sign in below.</p>}
        <Button type="submit" className="min-h-11 w-full" disabled={busy}>{busy ? "Please wait…" : register && !registered ? "Create account" : "Sign in"}</Button>
      </form>
      <p className="mt-6 text-sm text-muted-foreground">{register ? "Already have an account?" : "New to GateFlow?"} <Link className="text-primary underline underline-offset-4" href={register ? "/login" : "/register"}>{register ? "Sign in" : "Create account"}</Link></p>
    </section>
  </main>;
}
