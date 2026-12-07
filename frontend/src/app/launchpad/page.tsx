import type { Metadata } from "next";
import LaunchpadClient from "@/components/LaunchpadClient";

// Static data (no database/backend). Re-rendered hourly so posts whose closing
// date has passed drop off; the data files themselves are refreshed daily.
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Application Launchpad | Sospana Sonke",
  description:
    "Open every open South African vacancy's application page in one click. Pick an employer and open all its roles, or select roles across employers and open them together. Free, no login.",
};

export default function LaunchpadPage() {
  return <LaunchpadClient />;
}
