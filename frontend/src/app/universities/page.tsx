import type { Metadata } from "next";
import ExploreClient from "@/components/explore/ExploreClient";
import { groupByName } from "@/lib/explorer/categoryGroups";

// Same map/directory experience as the homepage, pre-filtered to this group.
const group = groupByName("universities");

export const metadata: Metadata = { title: group.title, description: group.blurb, alternates: { canonical: group.path } };

export default function Page() {
  return <ExploreClient group="universities" />;
}
