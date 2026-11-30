"use client";

import { useEffect, useState } from "react";

type Review = { id: string; rating: number; comment: string; name: string; day: string; ts: number };
type Summary = { count: number; average: number; reviews: Review[] };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function fmtDay(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

function Stars({ value, size = 18 }: { value: number; size?: number }) {
  return (
    <span aria-label={`${value} out of 5`} style={{ color: "#F5B301", fontSize: size, letterSpacing: 1 }}>
      {"★★★★★".slice(0, Math.round(value))}
      <span style={{ color: "#d9dee6" }}>{"★★★★★".slice(Math.round(value))}</span>
    </span>
  );
}

export default function ReviewsPanel() {
  const [data, setData] = useState<Summary>({ count: 0, average: 0, reviews: [] });
  const [loading, setLoading] = useState(true);
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [msg, setMsg] = useState("");

  async function load() {
    try {
      const res = await fetch("/api/reviews", { cache: "no-store" });
      if (res.ok) setData((await res.json()) as Summary);
    } catch {
      /* keep what we have */
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    load();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (rating < 1) {
      setStatus("error");
      setMsg("Please tap a star rating first.");
      return;
    }
    setStatus("sending");
    setMsg("");
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating, comment, name, email, website }),
      });
      const out = (await res.json()) as { ok: boolean; reason?: string; review?: Review | null };
      if (res.ok && out.ok) {
        setStatus("done");
        setMsg("Thank you — your review has been posted.");
        setRating(0);
        setComment("");
        setName("");
        setEmail("");
        load();
      } else if (out.reason === "too-fast") {
        setStatus("error");
        setMsg("You just submitted a review — please wait a minute before another.");
      } else if (out.reason === "daily-cap") {
        setStatus("error");
        setMsg("Thanks for all the feedback today! Please come back tomorrow to add more.");
      } else {
        setStatus("error");
        setMsg("Sorry, that didn't go through. Please try again in a moment.");
      }
    } catch {
      setStatus("error");
      setMsg("Network problem — please try again.");
    }
  }

  return (
    <div style={{ maxWidth: 760, margin: "0 auto", padding: "0 16px 64px" }}>
      <header style={{ textAlign: "center", padding: "8px 0 20px" }}>
        <h1 style={{ fontSize: "1.8rem", fontWeight: 800, color: "#0c1b33", margin: 0 }}>Reviews &amp; suggestions</h1>
        <p style={{ color: "#4A4F57", marginTop: 8 }}>
          Tell us how Sospana Sonke is working for you, and suggest anything we can improve.
        </p>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 10, marginTop: 12 }}>
          <Stars value={data.average} size={22} />
          <span style={{ fontWeight: 700, color: "#0c1b33" }}>{data.average > 0 ? data.average.toFixed(1) : "—"}</span>
          <span style={{ color: "#6b7280" }}>
            {data.count === 0 ? "No reviews yet" : `from ${data.count.toLocaleString("en-ZA")} review${data.count === 1 ? "" : "s"}`}
          </span>
        </div>
      </header>

      <form
        onSubmit={submit}
        style={{
          border: "1px solid #e5e7eb",
          background: "#ffffff",
          borderRadius: 20,
          padding: 20,
          boxShadow: "0 18px 40px -28px rgba(12,27,51,0.4)",
        }}
      >
        <label style={{ display: "block", fontWeight: 700, color: "#0c1b33", marginBottom: 6 }}>Your rating</label>
        <div style={{ marginBottom: 14 }} onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              aria-label={`${n} star${n === 1 ? "" : "s"}`}
              onMouseEnter={() => setHover(n)}
              onClick={() => setRating(n)}
              style={{
                background: "none",
                border: "none",
                cursor: "pointer",
                fontSize: 32,
                lineHeight: 1,
                padding: "0 2px",
                color: (hover || rating) >= n ? "#F5B301" : "#d9dee6",
              }}
            >
              ★
            </button>
          ))}
        </div>

        <label htmlFor="rv-comment" style={{ display: "block", fontWeight: 700, color: "#0c1b33", marginBottom: 6 }}>
          Your review or suggestion
        </label>
        <textarea
          id="rv-comment"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          maxLength={1000}
          rows={4}
          placeholder="What do you like, and what should we improve?"
          style={{ width: "100%", borderRadius: 12, border: "1px solid #d1d5db", padding: "10px 12px", fontSize: "1rem", resize: "vertical" }}
        />
        <div style={{ textAlign: "right", fontSize: 12, color: "#9ca3af" }}>{comment.length}/1000</div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 6 }}>
          <div>
            <label htmlFor="rv-name" style={{ display: "block", fontWeight: 600, color: "#0c1b33", marginBottom: 6, fontSize: 14 }}>
              First name <span style={{ color: "#9ca3af", fontWeight: 400 }}>(optional)</span>
            </label>
            <input
              id="rv-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={40}
              placeholder="e.g. Thandi"
              style={{ width: "100%", borderRadius: 12, border: "1px solid #d1d5db", padding: "10px 12px", fontSize: "1rem" }}
            />
          </div>
          <div>
            <label htmlFor="rv-email" style={{ display: "block", fontWeight: 600, color: "#0c1b33", marginBottom: 6, fontSize: 14 }}>
              Email <span style={{ color: "#9ca3af", fontWeight: 400 }}>(optional, private)</span>
            </label>
            <input
              id="rv-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              maxLength={120}
              placeholder="So we can reply"
              style={{ width: "100%", borderRadius: 12, border: "1px solid #d1d5db", padding: "10px 12px", fontSize: "1rem" }}
            />
          </div>
        </div>

        {/* Honeypot: hidden from real users; bots that fill it are silently dropped. */}
        <div style={{ position: "absolute", left: "-9999px", top: "auto", width: 1, height: 1, overflow: "hidden" }} aria-hidden="true">
          <label htmlFor="rv-website">Website</label>
          <input id="rv-website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </div>

        <button
          type="submit"
          disabled={status === "sending"}
          style={{
            marginTop: 16,
            width: "100%",
            border: "none",
            borderRadius: 12,
            padding: "12px 18px",
            fontSize: "1rem",
            fontWeight: 700,
            color: "#063",
            cursor: status === "sending" ? "wait" : "pointer",
            background: "linear-gradient(180deg,#86f0de,#5eead4 72%)",
            opacity: status === "sending" ? 0.7 : 1,
          }}
        >
          {status === "sending" ? "Posting…" : "Post review"}
        </button>

        <p style={{ fontSize: 12, color: "#6b7280", marginTop: 10, marginBottom: 0 }}>
          Your email is never shown publicly. Reviews appear with your first name (or “Anonymous”) and are public.
        </p>
        {msg && (
          <p style={{ marginTop: 10, marginBottom: 0, fontWeight: 600, color: status === "done" ? "#1E6B40" : "#9A3722" }}>{msg}</p>
        )}
      </form>

      <section style={{ marginTop: 28 }}>
        <h2 style={{ fontSize: "1.2rem", fontWeight: 800, color: "#0c1b33", marginBottom: 12 }}>
          What people are saying
        </h2>
        {loading ? (
          <p style={{ color: "#6b7280" }}>Loading reviews…</p>
        ) : data.reviews.length === 0 ? (
          <p style={{ color: "#6b7280" }}>No reviews yet — be the first to share one.</p>
        ) : (
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 12 }}>
            {data.reviews.map((r) => (
              <li
                key={r.id}
                style={{ border: "1px solid #eef0f3", background: "#fff", borderRadius: 16, padding: "14px 16px" }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  <Stars value={r.rating} />
                  <span style={{ fontSize: 12, color: "#9ca3af" }}>{fmtDay(r.day)}</span>
                </div>
                {r.comment && <p style={{ margin: "8px 0 6px", color: "#1F2328", lineHeight: 1.55 }}>{r.comment}</p>}
                <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: "#0B6575" }}>— {r.name || "Anonymous"}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
