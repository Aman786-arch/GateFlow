"use client";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/feedback";
export default function DashboardError({ reset }: { reset: () => void }) {
  return <main id="main-content" tabIndex={-1} className="workspace-page"><div className="max-w-lg space-y-5"><p className="eyebrow">Connection interrupted</p><h1 className="page-title">Workspace unavailable</h1><Notice tone="error">The workspace could not be loaded. Check the backend and service connections, then try again.</Notice><div className="flex flex-wrap items-center gap-4"><Button onClick={reset}>Try again</Button><a href="/login" className="inline-flex min-h-11 items-center text-sm text-link underline underline-offset-4">Return to sign in</a></div></div></main>;
}
