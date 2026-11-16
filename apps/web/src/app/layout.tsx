import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GateFlow | Developer workspace",
  description: "Define routes, control API access, and understand real gateway traffic in one developer workspace.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body className="font-sans antialiased"><a className="skip-link" href="#main-content">Skip to content</a>{children}</body></html>;
}
