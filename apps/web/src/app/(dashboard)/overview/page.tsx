import { AnalyticsDashboard } from "@/features/analytics/dashboard";
import { FoundationStatusPanel } from "@/components/foundation-status";
export default function Home() {
  return <main id="main-content" tabIndex={-1} className="workspace-page"><AnalyticsDashboard /><section aria-label="Infrastructure status" className="space-y-4"><h2 className="text-sm font-semibold">Infrastructure</h2><FoundationStatusPanel /></section></main>;
}
