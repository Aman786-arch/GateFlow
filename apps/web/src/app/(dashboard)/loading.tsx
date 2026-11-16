export default function Loading() {
  return <main id="main-content" tabIndex={-1} className="workspace-page" aria-busy="true"><p className="eyebrow">GateFlow workspace</p><p role="status" className="text-sm text-muted-foreground">Loading your workspace…</p><div aria-hidden="true" className="h-32 rounded-lg border border-border bg-card" /></main>;
}
