"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ChevronDown, Copy, Terminal } from "lucide-react";
export function GatewayExample({ endpoint }: { endpoint: string }) {
  const [message, setMessage] = useState("");
  const example = `Invoke-RestMethod -Uri '${endpoint}' -Headers @{ 'X-API-Key' = 'REPLACE_WITH_PRIVATE_KEY' }`;
  async function copy(value: string, confirmation: string) {
    try { await navigator.clipboard.writeText(value); setMessage(confirmation); }
    catch { setMessage("Clipboard unavailable. Select and copy the text manually."); }
  }
  return <div className="mt-3 space-y-2"><div className="gateway-endpoint"><code>{endpoint}</code><Button variant="ghost" className="ml-auto min-w-11 px-2" aria-label={`Copy gateway endpoint ${endpoint}`} onClick={() => void copy(endpoint, "Endpoint copied. No credentials included.")}><Copy aria-hidden="true" /></Button></div><details className="group"><summary className="flex min-h-11 cursor-pointer items-center gap-2 text-xs text-muted-foreground"><Terminal className="size-3.5" aria-hidden="true" />PowerShell example<ChevronDown aria-hidden="true" className="ml-auto size-3.5 group-open:rotate-180" /></summary><div className="rounded-md border border-border bg-background p-3"><code className="block break-all text-xs leading-6 text-muted-foreground">{example}</code><Button variant="ghost" className="mt-2" onClick={() => void copy(example, "Example copied with placeholder key.")}><Copy aria-hidden="true" />Copy example</Button></div></details><p role="status" className="text-xs text-link">{message}</p></div>;
}
