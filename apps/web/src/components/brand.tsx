import { cn } from "@/lib/utils";

export function GateMark({ className }: { className?: string }) {
  return <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={cn("size-8 shrink-0", className)}>
    <path d="M6 25V7h8M26 7v18h-8" stroke="currentColor" strokeWidth="2.5" strokeLinecap="square" />
    <path d="M11 16h10m-4-4 4 4-4 4" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
  </svg>;
}
export function Brand() {
  return <span className="inline-flex items-center gap-2.5 text-lg font-semibold tracking-tight"><span className="brand-mark"><GateMark /></span>GateFlow</span>;
}
