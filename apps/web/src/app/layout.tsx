import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GateFlow | Developer workspace",
  description: "Local foundation for an API gateway and management platform.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body className="font-sans antialiased">{children}</body></html>;
}
