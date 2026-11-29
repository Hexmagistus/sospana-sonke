import type { Metadata } from "next";
import ExploreClient from "@/components/explore/ExploreClient";

export const metadata: Metadata = {
  title: "Explore Africa — Sospana Sonke",
  description:
    "Explore employment opportunities, verified employers and institutions across Africa on an interactive geographical map. Select a country to drill into its provinces.",
};

// The map is client-only (MapLibre needs the browser). The shell renders instantly.
export default function ExplorePage() {
  return <ExploreClient />;
}
