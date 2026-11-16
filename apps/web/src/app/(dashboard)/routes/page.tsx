import { RoutesPage } from "@/features/management/routes-page";
export default function Page() { return <RoutesPage gatewayOrigin={`http://127.0.0.1:${process.env.API_PORT ?? "4000"}`} />; }
