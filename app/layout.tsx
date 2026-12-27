import type { Metadata } from "next";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/dm-sans";
import "./globals.css";
import "./market.css";

export const metadata: Metadata = {
  title: "Twiggy Genie | Food delivery",
  description: "Explore nearby restaurants and order with Twiggy Genie.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
