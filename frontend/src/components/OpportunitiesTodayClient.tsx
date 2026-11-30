"use client";

import { useMemo, useState } from "react";
import data from "@/data/opportunitiesToday.json";
import { PROVINCES, provinceOf } from "@/lib/province";
import { WHATSAPP_CHANNEL_URL } from "@/lib/social";

type Post = {
  employer: string;
  title: string;
  location: string | null;
  closingDate: string | null;
  url: string;
  category?: string;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function fmt(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}
function fmtLong(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const L = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return `${d} ${L[m - 1]} ${y}`;
}
function todaySA() {
  return new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 10);
}

export default function OpportunitiesTodayClient() {
  const today = todaySA();
  const date = (data as { date: string }).date;
  const allPosts = useMemo(
    () => (data as { posts: Post[] }).posts.filter((p) => !p.closingDate || p.closingDate >= today),
    [today],
  );

  const categories = useMemo(() => {
    const seen: string[] = [];
    for (const p of allPosts) {
      const c = p.category ?? "Other";
      if (!seen.includes(c)) seen.push(c);
    }
    return seen;
  }, [allPosts]);

  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [prov, setProv] = useState("");

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return allPosts.filter((p) => {
      if (cat && (p.category ?? "Other") !== cat) return false;
      if (prov && provinceOf(p.location) !== prov) return false;
      if (needle) {
        const hay = `${p.title} ${p.employer} ${p.location ?? ""}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [allPosts, q, cat, prov]);

  const employerCount = useMemo(() => new Set(filtered.map((p) => p.employer)).size, [filtered]);

  return (
    <div className="ot-shell">
      <header className="ot-head">
        <div className="ot-head-main">
          <span className="ot-date">{fmtLong(date)}</span>
          <h1 className="ot-title">Opportunities <span className="ot-accent">today</span></h1>
          <p className="ot-sub">
            <strong>{allPosts.length.toLocaleString("en-ZA")}</strong> open posts at <strong>{new Set(allPosts.map((p) => p.employer)).size}</strong> South African employers, each checked on the employer&apos;s official careers page. Apply only on the official links.
          </p>
        </div>
        <div className="ot-cta">
          <a className="ot-btn ot-btn-primary" href="/sa-careers">🇿🇦 SA careers pages</a>
          <a className="ot-btn" href={WHATSAPP_CHANNEL_URL} target="_blank" rel="noopener noreferrer">WhatsApp channel</a>
        </div>
      </header>

      <div className="ot-controls">
        <input
          className="ot-search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search role, employer or place…"
          aria-label="Search opportunities"
        />
        <div className="ot-chips">
          <button className={"ot-chip" + (cat === "" ? " is-on" : "")} onClick={() => setCat("")}>All</button>
          {categories.map((c) => (
            <button key={c} className={"ot-chip" + (cat === c ? " is-on" : "")} onClick={() => setCat(c)}>{c}</button>
          ))}
        </div>
        <select className="ot-select" value={prov} onChange={(e) => setProv(e.target.value)} aria-label="Filter by province">
          <option value="">All provinces</option>
          {PROVINCES.map((pv) => <option key={pv.code} value={pv.code}>{pv.name}</option>)}
        </select>
        <span className="ot-count">{filtered.length.toLocaleString("en-ZA")} shown · {employerCount} employers</span>
      </div>

      <div className="ot-list">
        {filtered.length === 0 ? (
          <div className="ot-empty">No open posts match your filters. Try clearing the search or province.</div>
        ) : (
          <ul className="ot-grid">
            {filtered.map((p) => (
              <li key={p.url + p.title}>
                <a className="ot-card" href={p.url} target="_blank" rel="noopener noreferrer">
                  <span className="ot-emp">{p.employer}</span>
                  <span className="ot-role">{p.title}</span>
                  <span className="ot-meta">
                    {p.location && <span className="ot-loc">📍 {p.location}</span>}
                    <span className="ot-close">{p.closingDate ? `Closes ${fmt(p.closingDate)}` : "Open"}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>

      <style>{CSS}</style>
    </div>
  );
}

const CSS = `
.ot-shell{position:fixed;inset:0;z-index:30;display:flex;flex-direction:column;gap:12px;padding:70px 18px 14px;color:#e6f6f4;font-family:var(--font-text,system-ui,sans-serif);overflow:hidden;
  background:
    radial-gradient(900px 480px at 100% -8%, rgba(94,234,212,.20), transparent 60%),
    radial-gradient(680px 420px at -6% 115%, rgba(245,179,1,.10), transparent 60%),
    linear-gradient(180deg,#0c1b33,#05161e 70%)}
.ot-head{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:14px}
.ot-date{font-size:.72rem;text-transform:uppercase;letter-spacing:.1em;color:#5eead4;font-weight:600}
.ot-title{font-family:var(--font-display,system-ui);font-size:clamp(1.6rem,1.1rem + 2vw,2.3rem);font-weight:800;letter-spacing:-.02em;margin:.1rem 0 0;color:#f3f7ff}
.ot-accent{background:linear-gradient(100deg,#ffd76a,#f5b301 42%,#5eead4);-webkit-background-clip:text;background-clip:text;color:transparent}
.ot-sub{margin:.35rem 0 0;color:#c5d3e8;font-size:.92rem;line-height:1.5;max-width:52rem}
.ot-sub strong{color:#5eead4}
.ot-cta{display:flex;gap:8px;flex-wrap:wrap}
.ot-btn{display:inline-flex;align-items:center;gap:6px;font-size:.84rem;font-weight:700;text-decoration:none;color:#cdeee8;background:rgba(255,255,255,.06);border:1px solid rgba(94,234,212,.2);padding:9px 14px;border-radius:10px}
.ot-btn:hover{background:rgba(94,234,212,.14)}
.ot-btn-primary{color:#063;background:linear-gradient(180deg,#86f0de,#5eead4 72%);border:0}
.ot-controls{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.ot-search{flex:1 1 240px;min-width:0;background:rgba(255,255,255,.06);border:1px solid rgba(94,234,212,.2);border-radius:12px;padding:10px 14px;color:#e6f6f4;outline:none;font-size:.95rem}
.ot-search::placeholder{color:#7fa7a3}
.ot-chips{display:flex;gap:6px;flex-wrap:wrap}
.ot-chip{font-size:.8rem;color:#cdeee8;background:rgba(255,255,255,.05);border:1px solid rgba(94,234,212,.16);padding:7px 12px;border-radius:999px;cursor:pointer}
.ot-chip:hover{background:rgba(94,234,212,.12)}
.ot-chip.is-on{background:rgba(94,234,212,.22);color:#fff;border-color:rgba(94,234,212,.45)}
.ot-select{background:rgba(255,255,255,.06);border:1px solid rgba(94,234,212,.2);border-radius:10px;padding:9px 12px;color:#e6f6f4;outline:none;font-size:.85rem}
.ot-select option{color:#0c1b33}
.ot-count{margin-left:auto;font-size:.78rem;color:#7fa7a3;white-space:nowrap}
.ot-list{flex:1;overflow-y:auto;min-height:0;padding-right:4px}
.ot-grid{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px}
.ot-card{display:flex;flex-direction:column;gap:3px;height:100%;background:rgba(7,26,34,.62);border:1px solid rgba(94,234,212,.14);border-radius:13px;padding:12px 14px;text-decoration:none;transition:border-color .15s,background .15s}
.ot-card:hover{border-color:rgba(94,234,212,.5);background:rgba(10,42,51,.8)}
.ot-emp{font-size:.72rem;font-weight:600;color:#5eead4;text-transform:uppercase;letter-spacing:.03em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ot-role{font-size:.95rem;font-weight:700;color:#eafaf7;line-height:1.25}
.ot-meta{display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:3px;font-size:.78rem}
.ot-loc{color:#9ec9c2}
.ot-close{color:#ffd76a;font-weight:600}
.ot-empty{color:#9ec9c2;padding:28px;text-align:center;font-size:.95rem}
.ot-list::-webkit-scrollbar{width:9px}
.ot-list::-webkit-scrollbar-thumb{background:rgba(94,234,212,.22);border-radius:9px}
@media (max-width:640px){
  .ot-shell{padding:64px 12px 12px}
  .ot-count{margin-left:0}
  .ot-grid{grid-template-columns:1fr}
}
`;
