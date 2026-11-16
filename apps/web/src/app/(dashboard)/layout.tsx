import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { currentUserSchema } from "@gateflow/contracts";
import { SessionBoundary, LogoutButton } from "@/features/auth/session-boundary";
import { DashboardNav, WorkspaceBreadcrumb } from "@/components/dashboard-nav";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const cookieName = process.env.NODE_ENV === "production" ? "__Host-gateflow-session" : "gateflow-dev-session";
  const token = (await cookies()).get(cookieName)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) redirect("/login");
  let response: Response;
  try {
    response = await fetch(`http://127.0.0.1:${process.env.API_PORT ?? "4000"}/api/v1/auth/me`, {
      headers: { Cookie: `${cookieName}=${token}` }, cache: "no-store", signal: AbortSignal.timeout(5000),
    });
  } catch { throw new Error("The authentication service is unavailable. Check the backend and retry."); }
  if (response.status === 401) redirect("/login");
  if (!response.ok) throw new Error("Your session could not be verified. Try again shortly.");
  const { data: { user } } = currentUserSchema.parse(await response.json());
  return <SessionBoundary userId={user.id}><div className="min-h-screen lg:grid lg:grid-cols-[232px_minmax(0,1fr)]"><DashboardNav /><div className="min-w-0"><header className="shell-header"><WorkspaceBreadcrumb /><div className="flex min-w-0 flex-wrap items-center gap-4"><span className="max-w-60 break-all text-xs text-muted-foreground">{user.email}</span><LogoutButton /></div></header>{children}</div></div></SessionBoundary>;
}
