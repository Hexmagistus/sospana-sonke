import type { Metadata } from "next";
import ReviewsPanel from "@/components/ReviewsPanel";

export const metadata: Metadata = {
  title: "Reviews & suggestions · Sospana Sonke",
  description:
    "Read what people say about Sospana Sonke, leave your own rating, and suggest how we can improve. Free, no login.",
  alternates: { canonical: "/reviews" },
};

export default function ReviewsPage() {
  return (
    <div style={{ paddingTop: 24 }}>
      <ReviewsPanel />
    </div>
  );
}
