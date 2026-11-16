import { CircleAlert, CircleCheck, Inbox } from "lucide-react";
import { cn } from "@/lib/utils";

export function StatusBadge({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "success" | "warning" | "danger" | "neutral" }) {
  return <span className={cn("status-badge", `status-${tone}`)}><span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />{children}</span>;
}
export function Notice({ children, tone = "error" }: { children: React.ReactNode; tone?: "error" | "success" | "warning" }) {
  const Icon = tone === "success" ? CircleCheck : CircleAlert;
  return <div role={tone === "error" ? "alert" : "status"} className={cn("notice", `notice-${tone}`)}><Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><div className="min-w-0 flex-1">{children}</div></div>;
}
export function EmptyState({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="empty-state"><Inbox aria-hidden="true" className="mb-4 size-6 text-muted-foreground" /><h3 className="text-sm font-medium">{title}</h3><div className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">{children}</div></div>;
}
