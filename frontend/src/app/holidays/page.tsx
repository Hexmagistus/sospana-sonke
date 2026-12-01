import type { Metadata } from "next";
import HolidaysClient from "@/components/HolidaysClient";

export const metadata: Metadata = {
  title: "Public holidays around the world",
  description: "Every country's public holidays with a brief explanation of what each one marks, plus the international days the world commemorates together.",
  alternates: { canonical: "/holidays" },
};

export default function HolidaysPage() {
  return <HolidaysClient />;
}
