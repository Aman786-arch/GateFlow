"use client";
import { Button } from "@/components/ui/button";
export default function DashboardError({ reset }: { reset: () => void }) {
  return <main className="space-y-4 p-8"><h1 className="text-xl font-semibold">Workspace unavailable</h1><p role="alert">Your session could not be verified. Check the backend and service connections.</p><Button onClick={reset}>Try again</Button><a href="/login" className="ml-4 text-primary underline">Return to sign in</a></main>;
}
