"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { KeyRound, LayoutDashboard, Route, Waypoints } from "lucide-react";
import { cn } from "@/lib/utils";

function Links() {
  const pathname = usePathname();
  return <nav aria-label="Workspace navigation" className="flex flex-col gap-2">
    {[{ href: "/overview", name: "Overview", icon: LayoutDashboard }, { href: "/routes", name: "Routes", icon: Route }, { href: "/api-keys", name: "API Keys", icon: KeyRound }].map((item) => <Link key={item.href} href={item.href} aria-current={pathname === item.href ? "page" : undefined} className={cn("flex min-h-11 items-center gap-3 rounded-md px-3 text-sm hover:bg-secondary", pathname === item.href ? "bg-secondary text-foreground" : "text-muted-foreground")}><item.icon className="size-4" aria-hidden="true" />{item.name}</Link>)}
  </nav>;
}
export function DashboardNav() {
  const pathname = usePathname();
  return <aside className="border-b border-border bg-[#10131a] p-5 lg:sticky lg:top-0 lg:h-screen lg:border-r lg:border-b-0">
    <Link href="/overview" className="mb-5 flex min-h-11 items-center gap-3 text-lg font-semibold"><Waypoints className="size-6 text-primary" aria-hidden="true" />GateFlow<span className="ml-auto text-[10px] tracking-widest text-muted-foreground">LOCAL</span></Link>
    <div className="hidden lg:block"><Links /></div>
    <details key={pathname} className="lg:hidden"><summary className="min-h-11 cursor-pointer py-3 text-sm">Workspace menu</summary><Links /></details>
    <p className="mt-8 hidden text-xs leading-5 text-muted-foreground lg:block">Personal workspace<br />API infrastructure, built to learn.</p>
  </aside>;
}
