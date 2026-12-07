import Link from "next/link";
import data from "@/data/opportunitiesToday.json";
import manualData from "@/data/manualVacancies.json";

type Post = { employer: string; closingDate: string | null; url?: string };

/** Count open posts (with an application link) and their employers, from the
 *  same data the Launchpad uses. */
function stats() {
  const today = new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 10);
  const auto = (data as { posts: Post[] }).posts;
  const manual = (manualData as { posts: Post[] }).posts;
  const autoEmp = new Set(auto.map((p) => p.employer.trim().toLowerCase()));
  const extra = manual.filter((p) => !autoEmp.has(p.employer.trim().toLowerCase()));
  const open = [...auto, ...extra].filter(
    (p) => (!p.closingDate || p.closingDate >= today) && !!p.url && !!p.url.trim(),
  );
  return { roles: open.length, employers: new Set(open.map((p) => p.employer)).size };
}

/** Promo card linking to /launchpad (teal accent, to sit apart from the green
 *  "Opportunities today" card). */
export default function LaunchpadLink({ className = "" }: { className?: string }) {
  const { roles, employers } = stats();
  const line =
    roles > 0
      ? `Open the application pages for ${roles} open posts at ${employers} employers — one click per employer, or tick several and open them together. Best on a PC.`
      : "Open many application pages at once — one click per employer, or tick several and open them together. Best on a PC.";
  return (
    <Link
      href="/launchpad"
      className={`block rounded-lg border border-[#1F2328]/10 border-l-[6px] border-l-[#067589] bg-[#FFF8EC] p-4 text-[#1F2328] shadow-sm transition-colors hover:bg-[#FDF7E7] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1F2328] motion-reduce:transition-none ${className}`}
    >
      <span className="block text-base font-bold tracking-tight sm:text-lg">🚀 Application Launchpad →</span>
      <span className="mt-1 block text-sm text-slate-700">{line}</span>
    </Link>
  );
}
