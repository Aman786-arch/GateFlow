import { RoutesPage } from "@/features/management/routes-page";
export default function Page() {
  const origin = process.env.NODE_ENV === "production" ? process.env.APP_ORIGIN : `http://127.0.0.1:${process.env.API_PORT ?? "4000"}`;
  if (!origin || new URL(origin).origin !== origin || (process.env.NODE_ENV === "production" && !origin.startsWith("https://"))) throw new Error("Invalid APP_ORIGIN.");
  return <RoutesPage gatewayOrigin={origin} />;
}
