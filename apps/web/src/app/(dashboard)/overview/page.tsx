import { AnalyticsDashboard } from "@/features/analytics/dashboard";
import { FoundationStatusPanel } from "@/components/foundation-status";
export default function Home() {
  return <main className="workspace-page"><AnalyticsDashboard /><section aria-label="Infrastructure status" className="space-y-5 border-t border-border pt-6"><h2 className="text-lg font-semibold">Infrastructure status</h2><FoundationStatusPanel /></section></main>;
}
