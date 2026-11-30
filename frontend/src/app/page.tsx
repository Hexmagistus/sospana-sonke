import type { Metadata } from "next";
import ExploreClient from "@/components/explore/ExploreClient";

// The homepage IS the interactive map of Africa. It is client-only (MapLibre needs
// the browser); the shell renders instantly and the map mounts on load.
// The previous "Understand South Africa" landing is preserved in git history and can
// be restored at any time.
export const metadata: Metadata = {
  title: "Sospana Sonke — Jobs & Opportunities across Africa",
  description:
    "Explore verified employers and open opportunities across South Africa and the rest of Africa on an interactive map. Select a country to drill into its provinces. Free, no login.",
};

export default function HomePage() {
  return <ExploreClient />;
}
