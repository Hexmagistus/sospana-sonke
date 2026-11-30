import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { addReview, hashVisitor, rateLimited, readReviews, reviewStoreConfigured } from "@/lib/reviewStore";

export const dynamic = "force-dynamic";

const COOKIE = "ss_vid";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Public: recent reviews + average. Cached briefly at the edge. */
export async function GET() {
  if (!reviewStoreConfigured) return NextResponse.json({ count: 0, average: 0, reviews: [] });
  try {
    const data = await readReviews(30);
    return NextResponse.json(data, {
      headers: { "Cache-Control": "public, max-age=30, s-maxage=60, stale-while-revalidate=120" },
    });
  } catch {
    return NextResponse.json({ count: 0, average: 0, reviews: [] });
  }
}

/**
 * Submit a review. Body: { rating 1-5, comment, name?, email?, website? (honeypot) }.
 * Stores a public record (rating + comment + first name) and, if an email is given, a separate
 * private contact record that is never served back. Throttled per anonymous browser cookie.
 */
export async function POST(req: NextRequest) {
  if (!reviewStoreConfigured) return NextResponse.json({ ok: false, reason: "not-configured" }, { status: 503 });

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, reason: "bad-json" }, { status: 400 });
  }

  // Honeypot: real users never fill this hidden field. Pretend success, store nothing.
  if (typeof body.website === "string" && body.website.trim() !== "") {
    return NextResponse.json({ ok: true, review: null });
  }

  const rating = Math.round(Number(body.rating));
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
    return NextResponse.json({ ok: false, reason: "rating-required" }, { status: 400 });
  }
  const comment = (typeof body.comment === "string" ? body.comment : "").replace(/\s+/g, " ").trim().slice(0, 1000);
  const name = (typeof body.name === "string" ? body.name : "").replace(/\s+/g, " ").trim().slice(0, 40);
  const emailRaw = (typeof body.email === "string" ? body.email : "").trim().slice(0, 120);
  const email = EMAIL_RE.test(emailRaw) ? emailRaw : "";

  // Need at least a rating; a star-only review is allowed but we nudge for a comment client-side.
  const existing = req.cookies.get(COOKIE)?.value;
  const id = existing && /^[0-9a-f-]{36}$/.test(existing) ? existing : randomUUID();
  const visitor = hashVisitor(id);

  try {
    const limited = await rateLimited(visitor);
    if (limited === "too-fast") return NextResponse.json({ ok: false, reason: "too-fast" }, { status: 429 });
    if (limited === "daily-cap") return NextResponse.json({ ok: false, reason: "daily-cap" }, { status: 429 });

    const review = await addReview({ rating, comment, name, email, visitor });
    if (!review) return NextResponse.json({ ok: false, reason: "store-unreachable" }, { status: 503 });

    const res = NextResponse.json({ ok: true, review });
    if (!existing) {
      res.cookies.set(COOKIE, id, { httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: 365 * 86400 });
    }
    return res;
  } catch {
    return NextResponse.json({ ok: false, reason: "error" }, { status: 503 });
  }
}
