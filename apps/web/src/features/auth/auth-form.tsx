"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { credentialsSchema } from "@gateflow/contracts";
import { ArrowRight, Eye, EyeOff, KeyRound, Route, ShieldCheck } from "lucide-react";
import { Brand, GateMark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { authRequest } from "./api";

export function AuthForm({ mode, registrationEnabled = true }: { mode: "login" | "register"; registrationEnabled?: boolean }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [registered, setRegistered] = useState(false);
  const [visible, setVisible] = useState(false);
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
      setVisible(false);
      if (register && !registered) setRegistered(true);
      else window.location.replace("/overview");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not complete this request.");
      setPassword("");
      setVisible(false);
    } finally { setBusy(false); }
  }
  return <div className="auth-shell">
    <aside className="auth-aside"><Link href="/" className="self-start" aria-label="GateFlow home"><Brand /></Link><div className="my-auto py-16"><GateMark className="mb-8 size-14 text-link" /><p className="eyebrow">A workspace for your gateway</p><h2 className="max-w-md text-4xl font-medium leading-tight tracking-tight">Infrastructure.<br /><span className="text-muted-foreground">Without the guesswork.</span></h2><p className="mt-6 max-w-sm text-sm leading-7 text-muted-foreground">Connect trusted services, define access, and follow the requests that matter.</p><ul className="mt-10 space-y-5 text-sm text-muted-foreground">{[{ icon: Route, text: "Routes with deliberate boundaries" }, { icon: KeyRound, text: "Credentials scoped to a single route" }, { icon: ShieldCheck, text: "Atomic quotas, enforced before forwarding" }].map((item) => <li key={item.text} className="flex items-center gap-3"><item.icon aria-hidden="true" className="size-4 text-link" />{item.text}</li>)}</ul></div><p className="font-mono text-xs text-muted-foreground">GATEFLOW / LOCAL WORKSPACE</p></aside>
    <main id="main-content" tabIndex={-1} className="auth-main">
    <section className="auth-form-wrap" aria-labelledby="auth-title">
      <Link href="/" className="mb-12 inline-flex lg:hidden" aria-label="GateFlow home"><Brand /></Link>
      <p className="eyebrow">{register ? "Your next workspace" : "Welcome back"}</p>
      <h1 id="auth-title" className="text-3xl font-semibold tracking-tight">{registered ? "You’re all set." : register ? "Start with GateFlow." : "Back to your flow."}</h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">{registered ? "Your account is ready. Enter your password to sign in." : register ? "Create an account for your local gateway workspace. Registration may be disabled on this instance." : "Sign in to manage your routes, keys and traffic."}</p>
      <form onSubmit={submit} className="mt-6 space-y-5" aria-busy={busy}>
        <div><label htmlFor="email" className="form-label">Email address</label><input id="email" name="email" type="email" autoComplete="email" required maxLength={254} placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} disabled={busy} aria-describedby="auth-error" className="auth-input" /></div>
        <div><label htmlFor="password" className="form-label">Password</label><div className="relative"><input id="password" name="password" type={visible ? "text" : "password"} autoComplete={register && !registered ? "new-password" : "current-password"} required minLength={12} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} disabled={busy} aria-describedby="password-help auth-error" className="auth-input auth-password" /><Button type="button" variant="ghost" className="absolute right-0 top-0 px-3" aria-label={visible ? "Hide password" : "Show password"} aria-pressed={visible} disabled={busy} onClick={() => setVisible(!visible)}>{visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}</Button></div><p id="password-help" className="mt-2 text-xs text-muted-foreground">12–128 characters. Spaces are preserved.</p></div>
        <p id="auth-error" role="alert" className="text-sm text-destructive">{error}</p>
        {registered && <p role="status" className="text-sm text-success">Registration succeeded. Sign in below.</p>}
        <Button type="submit" className="min-h-11 w-full" disabled={busy}>{busy ? "Please wait…" : register && !registered ? "Create account" : "Sign in"}<ArrowRight aria-hidden="true" /></Button>
      </form>
      {registrationEnabled ? <p className="mt-6 text-center text-sm text-muted-foreground">{register ? "Already have an account?" : "New to GateFlow?"} <Link className="text-link underline underline-offset-4" href={register ? "/login" : "/register"}>{register ? "Sign in" : "Create account"}</Link></p> : <p className="mt-6 text-center text-sm text-muted-foreground">Controlled demo access. Use the account provided by the operator.</p>}<p className="mt-10 border-t border-border pt-5 text-center text-xs leading-6 text-muted-foreground">Your workspace. Your routes. Your credentials.</p>
    </section>
  </main></div>;
}

