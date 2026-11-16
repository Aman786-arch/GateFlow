import { KeysPage } from "@/features/management/keys-page";
export default async function Page({ searchParams }: { searchParams: Promise<{ routeId?: string | string[] }> }) {
  const params = await searchParams;
  const routeId = typeof params.routeId === "string" && params.routeId.length <= 64 ? params.routeId : "";
  return <KeysPage key={routeId} initialRouteId={routeId} />;
}
