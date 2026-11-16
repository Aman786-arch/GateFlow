import { ArrowUpRight, BookOpen, Command, Layers3, LayoutDashboard, Terminal, Waypoints } from "lucide-react";
import { FoundationStatusPanel } from "@/components/foundation-status";

export default function Home() {
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[224px_1fr]">
      <aside className="border-b border-border bg-[#10131a] p-5 lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:border-r lg:border-b-0">
        <a href="#overview" className="flex items-center gap-3 text-lg font-semibold tracking-tight" aria-label="GateFlow overview">
          <span className="flex size-9 items-center justify-center rounded-lg bg-foreground text-background"><Waypoints className="size-5" aria-hidden="true" /></span>
          GateFlow<span className="ml-auto rounded border border-border px-1.5 py-0.5 text-[10px] font-medium tracking-widest text-muted-foreground">LOCAL</span>
        </a>
        <nav aria-label="Workspace navigation" className="mt-6 flex gap-2 lg:flex-col">
          <a href="#overview" aria-current="page" className="flex min-h-11 items-center gap-3 rounded-md bg-secondary px-3 text-sm"><LayoutDashboard className="size-4 text-primary" aria-hidden="true" />Overview</a>
          <a href="#setup" className="flex min-h-11 items-center gap-3 rounded-md px-3 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground"><Terminal className="size-4" aria-hidden="true" />Local setup</a>
        </nav>
        <div className="mt-auto hidden border-t border-border pt-5 text-xs leading-5 text-muted-foreground lg:block">
          <div className="mb-2 flex items-center gap-2 text-foreground"><Layers3 className="size-4" aria-hidden="true" />Personal workspace</div>
          API infrastructure, built to learn.<br />Foundation · v0.1.0
        </div>
      </aside>
      <div className="min-w-0">
        <header className="flex h-16 items-center justify-between border-b border-border px-5 text-xs text-muted-foreground sm:px-8">
          <span className="flex items-center gap-2"><Command className="size-3.5" aria-hidden="true" /><span>Workspace</span><span className="px-1 text-border">/</span><span className="text-foreground">Overview</span></span>
          <span className="rounded-full border border-border px-3 py-1">Development</span>
        </header>
        <main id="overview" className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-8 sm:py-10">
          <div>
            <p className="mb-3 text-xs font-medium tracking-[0.16em] text-primary uppercase">Your infrastructure, in view</p>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Workspace overview</h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">A clear starting point for your APIs. Check the local services that will power routing, access control, and real request insights.</p>
          </div>
          <FoundationStatusPanel />
          <section id="setup" aria-labelledby="setup-title" className="scroll-mt-6 rounded-xl border border-border bg-card">
            <div className="flex items-start justify-between gap-3 border-b border-border p-5 sm:p-6">
              <div><h2 id="setup-title" className="font-semibold">Bring your workspace online</h2><p className="mt-1 text-sm text-muted-foreground">Run these from the repository root in PowerShell.</p></div>
              <Terminal className="mt-1 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </div>
            <ol className="grid gap-6 p-5 sm:p-6 xl:grid-cols-3">
              {[
                { n: "01", title: "Keep cloud credentials private", command: "npm.cmd run db:validate", detail: "Neon and Upstash connections stay in the ignored root .env. Never paste connection strings into the dashboard." },
                { n: "02", title: "Verify PostgreSQL & Redis", command: "npm.cmd run test:services", detail: "Checks the configured cloud services with isolated expiring Redis keys. Docker is not required." },
                { n: "03", title: "Run your workspace", command: "npm.cmd run dev", detail: "Starts Next.js, Express, and the controlled sample upstream. Route management arrives in the next phase." },
              ].map((step) => <li key={step.n} className="min-w-0"><p className="mb-3 font-mono text-xs text-primary">{step.n}</p><h3 className="text-sm font-medium">{step.title}</h3><div className="my-3 overflow-x-auto rounded-md border border-border bg-background p-3"><code className="whitespace-nowrap text-xs text-foreground">{step.command}</code></div><p className="text-xs leading-5 text-muted-foreground">{step.detail}</p></li>)}
            </ol>
          </section>
          <footer className="flex flex-col justify-between gap-3 border-t border-border pt-5 text-xs text-muted-foreground sm:flex-row">
            <span className="flex items-center gap-2"><BookOpen className="size-4" aria-hidden="true" />Setup and verification details live in README.md.</span>
            <a href="/healthz/live" className="inline-flex min-h-8 items-center gap-1 hover:text-foreground">Open liveness endpoint<ArrowUpRight className="size-3.5" aria-hidden="true" /></a>
          </footer>
        </main>
      </div>
    </div>
  );
}
