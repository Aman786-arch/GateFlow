"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { AuthApiError, authRequest } from "./api";
import { LogOut } from "lucide-react";

export function SessionBoundary({ children, userId }: { children: React.ReactNode; userId: string }) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let disposed = false;
    async function check() {
      if (document.visibilityState === "hidden") return;
      try {
        const user = await authRequest("me");
        if (user?.id !== userId) { window.location.replace("/overview"); return; }
        if (!disposed) setState("ready");
      } catch (error) {
        if (disposed) return;
        if (error instanceof AuthApiError && error.status === 401) window.location.replace("/login");
        setState("error");
      }
    }
    void check();
    const timer = setInterval(() => { void check(); }, 60000);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => { disposed = true; clearInterval(timer); window.removeEventListener("focus", check); document.removeEventListener("visibilitychange", check); };
  }, [attempt, userId]);
  if (state === "loading") return <main id="main-content" tabIndex={-1} className="flex min-h-screen items-center justify-center"><p role="status" className="rounded-lg border border-border bg-card px-8 py-6 text-sm text-muted-foreground">Checking your session…</p></main>;
  if (state === "error") return <main id="main-content" tabIndex={-1} className="mx-auto max-w-lg space-y-5 px-6 py-24"><h1 className="page-title">Connection interrupted</h1><p role="alert" className="text-sm leading-6 text-muted-foreground">Your session could not be verified. Check the backend and try again.</p><Button onClick={() => { setState("loading"); setAttempt(attempt + 1); }}>Retry session check</Button></main>;
  return children;
}

export function LogoutButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function logout() {
    window.dispatchEvent(new Event("gateflow:clear-secrets"));
    setBusy(true); setError("");
    try { await authRequest("logout"); window.location.replace("/login"); }
    catch (failure) {
      if (failure instanceof AuthApiError && failure.status === 401) { window.location.replace("/login"); return; }
      setError(failure instanceof Error ? failure.message : "Sign out failed."); setBusy(false);
    }
  }
  return <div><Button variant="ghost" disabled={busy} onClick={logout}><LogOut aria-hidden="true" />{busy ? "Signing out…" : "Sign out"}</Button>{error && <p role="alert" className="mt-2 max-w-xs text-sm text-destructive">{error}</p>}</div>;
}
