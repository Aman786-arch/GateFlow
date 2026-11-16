"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { KeyRound, LayoutDashboard, Route, Terminal } from "lucide-react";
import { Brand } from "@/components/brand";

function Links() {
  const pathname = usePathname();
  return <nav aria-label="Workspace navigation" className="flex flex-col gap-1">
    {[{ href: "/overview", name: "Overview", icon: LayoutDashboard }, { href: "/routes", name: "Routes", icon: Route }, { href: "/api-keys", name: "API Keys", icon: KeyRound }].map((item) => <Link key={item.href} href={item.href} aria-current={pathname === item.href ? "page" : undefined} className="nav-link"><item.icon className="size-4" aria-hidden="true" />{item.name}</Link>)}
  </nav>;
}
export function DashboardNav() {
  const pathname = usePathname();
  return <aside className="shell-nav">
    <Link href="/overview" className="mb-3 inline-flex min-h-11 items-center px-2 lg:mb-9" aria-label="GateFlow overview"><Brand /></Link>
    <div className="hidden lg:block"><p className="eyebrow px-3">Workspace</p><Links /></div>
    <details key={pathname} className="lg:hidden"><summary className="min-h-11 cursor-pointer py-3 text-sm text-muted-foreground">Workspace menu</summary><Links /></details>
    <div className="mt-auto hidden border-t border-border px-3 pt-5 lg:block"><div className="flex items-center gap-2 text-xs"><Terminal className="size-3.5 text-muted-foreground" aria-hidden="true" />Local environment</div><p className="mt-2 text-xs leading-5 text-muted-foreground">Personal gateway workspace<br />Loopback access only</p></div>
  </aside>;
}

export function WorkspaceBreadcrumb() {
  const path = usePathname();
  const name = path === "/routes" ? "Routes" : path === "/api-keys" ? "API Keys" : "Overview";
  return <p className="flex items-center gap-3 text-xs"><span className="text-muted-foreground">Workspace</span><span aria-hidden="true" className="text-muted-foreground">/</span><span>{name}</span></p>;
}
