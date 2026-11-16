"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { AuthApiError, authRequest } from "./api";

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
  if (state === "loading") return <p role="status" className="p-8 text-muted-foreground">Checking your session…</p>;
  if (state === "error") return <div role="alert" className="space-y-4 p-8"><p>Your session could not be verified. Check the backend and try again.</p><Button onClick={() => { setState("loading"); setAttempt(attempt + 1); }}>Retry session check</Button></div>;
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
  return <div><Button variant="outline" disabled={busy} onClick={logout}>{busy ? "Signing out…" : "Sign out"}</Button>{error && <p role="alert" className="mt-2 max-w-xs text-sm text-destructive">{error}</p>}</div>;
}
