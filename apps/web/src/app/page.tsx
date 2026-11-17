import Link from "next/link";
import { ArrowDown, ArrowRight, ChartNoAxesCombined, KeyRound, Route, ShieldCheck } from "lucide-react";
import { Brand, GateMark } from "@/components/brand";
import { Button } from "@/components/ui/button";

export default function Home() {
  return <div className="landing">
    <header className="landing-nav"><Link href="/" aria-label="GateFlow home"><Brand /></Link><nav aria-label="Public navigation" className="flex items-center gap-2 sm:gap-4"><Link href="#how-it-works" className="hidden text-sm text-muted-foreground hover:text-foreground sm:block">How it works</Link><Button asChild variant="ghost"><Link href="/login">Sign in</Link></Button><Button asChild><Link href={process.env.NODE_ENV === "production" ? "/login" : "/register"}>Get started<ArrowRight aria-hidden="true" /></Link></Button></nav></header>
    <main id="main-content" tabIndex={-1}>
      <section className="landing-hero" aria-labelledby="hero-title">
        <div className="hero-copy"><p className="eyebrow"><span className="inline-block size-1.5 rounded-full bg-primary" aria-hidden="true" />Your APIs. Your control.</p><h1 id="hero-title">A clear path for<br /><span className="text-muted-foreground">every request.</span></h1><p className="hero-description">Define the route. Control access. Understand the traffic. GateFlow brings your API gateway and its workspace into one focused tool.</p><div className="mt-8 flex flex-wrap gap-3"><Button asChild><Link href="/overview">Open workspace<ArrowRight aria-hidden="true" /></Link></Button><Button asChild variant="outline"><Link href="#how-it-works">Explore the flow<ArrowDown aria-hidden="true" /></Link></Button></div><p className="mt-6 font-mono text-xs text-muted-foreground">Built for local development. Designed to make infrastructure visible.</p></div>
        <div className="flow-diagram" role="img" aria-label="Request lifecycle: a client sends a request to GateFlow. GateFlow validates the route key and Redis quota, forwards to a trusted upstream, and records safe request metadata. This is an architecture diagram, not live traffic.">
          <div className="flex justify-between border-b border-border px-5 py-4 font-mono text-xs text-muted-foreground"><span>REQUEST LIFECYCLE</span><span>01 → 04</span></div>
          <div className="p-5 sm:p-7"><div className="flow-node"><span className="flow-index">01</span><div><p className="text-sm font-medium">Client request</p><p className="mt-1 font-mono text-xs text-muted-foreground">/gateway/&#123;routeId&#125;</p></div><Route className="ml-auto size-4 text-muted-foreground" aria-hidden="true" /></div><div className="flow-connector" />
            <div className="flow-gate"><div className="flex items-center gap-3"><GateMark className="text-primary" /><span className="font-semibold">GateFlow</span><span className="ml-auto font-mono text-xs text-muted-foreground">02</span></div><div className="mt-5 grid grid-cols-2 gap-2"><span className="flow-rule"><KeyRound aria-hidden="true" />Key validation</span><span className="flow-rule"><ShieldCheck aria-hidden="true" />Redis quota</span></div></div>
            <div className="flow-connector" /><div className="flow-node"><span className="flow-index">03</span><div><p className="text-sm font-medium">Trusted upstream</p><p className="mt-1 text-xs text-muted-foreground">Approved destination. Bounded forwarding.</p></div></div>
            <div className="mt-5 flex items-center gap-3 border-t border-dashed border-border pt-5"><ChartNoAxesCombined className="size-4 text-primary" aria-hidden="true" /><span className="text-xs text-muted-foreground">04 · Request metadata → your overview</span></div>
          </div><p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">Architecture diagram · no simulated traffic</p>
        </div>
      </section>
      <section id="how-it-works" className="landing-features" aria-labelledby="flow-title"><div className="mb-10 flex flex-wrap items-end justify-between gap-4"><div><p className="eyebrow">From configuration to clarity</p><h2 id="flow-title" className="text-2xl font-semibold tracking-tight">One workspace. Every layer.</h2></div><p className="max-w-sm text-sm leading-6 text-muted-foreground">A small, understandable gateway with real enforcement and real request data.</p></div><div className="feature-grid">{[
        { icon: Route, name: "Define your routes", text: "Choose a trusted service, allowed methods, deadlines and per-key request limits." },
        { icon: KeyRound, name: "Keep access deliberate", text: "Issue route-bound keys, reveal each secret once, and revoke access when it is no longer needed." },
        { icon: ChartNoAxesCombined, name: "See what happened", text: "Explore actual request volume, status codes and latency. Recording gaps stay visible." },
      ].map((feature, index) => <article key={feature.name} className="feature"><div className="mb-7 flex justify-between"><feature.icon className="size-5 text-primary" aria-hidden="true" /><span className="font-mono text-xs text-muted-foreground">0{index + 1}</span></div><h3 className="font-medium">{feature.name}</h3><p className="mt-3 text-sm leading-6 text-muted-foreground">{feature.text}</p></article>)}</div></section>
    </main><footer className="landing-footer"><Brand /><p className="text-xs text-muted-foreground">Developer infrastructure, built to understand.</p><Link href="/login" className="text-sm text-muted-foreground hover:text-foreground">Enter workspace →</Link></footer>
  </div>;
}
