import type { Metadata } from "next";
import OpportunitiesTodayClient from "@/components/OpportunitiesTodayClient";

// Static data (no database/backend). Re-rendered hourly so posts whose closing date has passed drop off.
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Opportunities found today | Sospana Sonke",
  description: "Open posts at South African employers, checked on their official careers pages. Free, no login.",
};

export default function OpportunitiesTodayPage() {
  return <OpportunitiesTodayClient />;
}
