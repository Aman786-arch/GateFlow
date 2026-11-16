"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
export function GatewayExample({ endpoint }: { endpoint: string }) {
  const [message, setMessage] = useState("");
  const example = `Invoke-RestMethod -Uri '${endpoint}' -Headers @{ 'X-API-Key' = 'REPLACE_WITH_PRIVATE_KEY' }`;
  return <div className="mt-2 space-y-2"><code className="break-all text-xs">{endpoint}</code><Button variant="ghost" onClick={async () => { try { await navigator.clipboard.writeText(example); setMessage("Example copied with placeholder key."); } catch { setMessage("Copy failed. Select the example below."); } }}>Copy example</Button><details><summary className="cursor-pointer text-xs">PowerShell example</summary><code className="block break-all text-xs">{example}</code></details><p role="status" className="text-xs text-primary">{message}</p></div>;
}
