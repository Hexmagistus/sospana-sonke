// Server-only reviews store. Reuses the same free Upstash Redis database (REST API) that
// powers the visitor counter — no Neon, no extra service. If it is not configured, callers
// get null/empty and the UI shows a friendly "reviews are warming up" state.
import { createHash } from "node:crypto";

const URL_ = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "";
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "";

export const reviewStoreConfigured = Boolean(URL_ && TOKEN);

type Cmd = (string | number)[];

async function pipeline(cmds: Cmd[]): Promise<unknown[] | null> {
  if (!reviewStoreConfigured || cmds.length === 0) return null;
  const res = await fetch(`${URL_.replace(/\/$/, "")}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(cmds),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`review store ${res.status}`);
  const out = (await res.json()) as { result?: unknown; error?: string }[];
  return out.map((r) => r.result ?? null);
}

/** One-way hash of the anonymous cookie id; the raw id and IP addresses are never stored. */
export function hashVisitor(id: string): string {
  const salt = process.env.VISIT_SALT || "sospana-sonke-visits";
  return createHash("sha256").update(`${salt}:rev:${id}`).digest("hex").slice(0, 32);
}

const LIST_KEY = "reviews:list";       // newest-first JSON of PUBLIC fields (no email)
const CONTACT_KEY = "reviews:contacts"; // private: only when an email is given; never served
const COUNT_KEY = "reviews:count";
const SUM_KEY = "reviews:sum";
const MAX_KEEP = 500;                   // cap the public list

export type PublicReview = { id: string; rating: number; comment: string; name: string; day: string; ts: number };
export type ReviewSummary = { count: number; average: number; reviews: PublicReview[] };

function saDay(d: Date): string {
  return d.toLocaleDateString("en-CA", { timeZone: "Africa/Johannesburg" });
}

/** Per-visitor throttle: one review / 60s and at most 8 / day. Returns a reason when blocked. */
export async function rateLimited(visitor: string): Promise<false | "too-fast" | "daily-cap"> {
  const day = saDay(new Date());
  const burst = await pipeline([["SET", `rev:rl:${visitor}`, "1", "NX", "EX", 60]]);
  if (burst && burst[0] === null) return "too-fast";
  const capRes = await pipeline([["INCR", `rev:cap:${visitor}:${day}`], ["EXPIRE", `rev:cap:${visitor}:${day}`, 172800]]);
  const n = Number(capRes?.[0] || 0);
  if (n > 8) return "daily-cap";
  return false;
}

export async function addReview(input: {
  rating: number;
  comment: string;
  name: string;
  email: string;
  visitor: string;
}): Promise<PublicReview | null> {
  const ts = Date.now();
  const id = createHash("sha256").update(`${ts}:${input.visitor}:${input.comment}`).digest("hex").slice(0, 12);
  const pub: PublicReview = {
    id,
    rating: input.rating,
    comment: input.comment,
    name: input.name,
    day: saDay(new Date(ts)),
    ts,
  };
  const cmds: Cmd[] = [
    ["LPUSH", LIST_KEY, JSON.stringify(pub)],
    ["LTRIM", LIST_KEY, 0, MAX_KEEP - 1],
    ["INCR", COUNT_KEY],
    ["INCRBY", SUM_KEY, input.rating],
  ];
  if (input.email) {
    // Private contact record — stored apart so it is NEVER returned by any read path.
    cmds.push(["LPUSH", CONTACT_KEY, JSON.stringify({ id, day: pub.day, name: input.name, email: input.email, comment: input.comment, rating: input.rating })]);
    cmds.push(["LTRIM", CONTACT_KEY, 0, 2000]);
  }
  const res = await pipeline(cmds);
  return res === null ? null : pub;
}

export async function readReviews(limit = 30): Promise<ReviewSummary> {
  const n = Math.min(Math.max(limit, 1), 100);
  const res = await pipeline([["LRANGE", LIST_KEY, 0, n - 1], ["GET", COUNT_KEY], ["GET", SUM_KEY]]);
  if (!res) return { count: 0, average: 0, reviews: [] };
  const raw = Array.isArray(res[0]) ? (res[0] as string[]) : [];
  const reviews: PublicReview[] = [];
  for (const s of raw) {
    try {
      const v = JSON.parse(s) as PublicReview;
      if (v && typeof v.rating === "number" && typeof v.comment === "string") reviews.push(v);
    } catch {
      /* skip malformed */
    }
  }
  const count = Number(res[1] || 0);
  const sum = Number(res[2] || 0);
  const average = count > 0 ? Math.round((sum / count) * 10) / 10 : 0;
  return { count, average, reviews };
}
