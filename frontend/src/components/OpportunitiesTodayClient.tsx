"use client";

import { useMemo, useState } from "react";
import data from "@/data/opportunitiesToday.json";
import manualData from "@/data/manualVacancies.json";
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

// A logical reading order for the top-level categories; anything else falls to the end.
const CAT_ORDER = [
  "Government departments", "State-owned companies", "Municipalities",
  "JSE-listed companies", "Private companies",
  "Universities", "Colleges", "SETAs", "NGOs", "Other",
];
function catRank(c: string) {
  const i = CAT_ORDER.indexOf(c);
  return i === -1 ? CAT_ORDER.length : i;
}

type EmpNode = { emp: string; posts: Post[] };
type CatNode = { cat: string; count: number; employers: EmpNode[] };

export default function OpportunitiesTodayClient() {
  const today = todaySA();
  const date = (data as { date: string }).date;
  const allPosts = useMemo(() => {
    const auto = (data as { posts: Post[] }).posts;
    const manual = (manualData as { posts: Post[] }).posts;
    // Manual entries are a fallback: drop them for any employer the scraper now covers.
    const autoEmployers = new Set(auto.map((p) => p.employer.trim().toLowerCase()));
    const extra = manual.filter((p) => !autoEmployers.has(p.employer.trim().toLowerCase()));
    return [...auto, ...extra].filter((p) => !p.closingDate || p.closingDate >= today);
  }, [today]);

  const [q, setQ] = useState("");
  const [prov, setProv] = useState("");

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return allPosts.filter((p) => {
      if (prov && provinceOf(p.location) !== prov) return false;
      if (needle) {
        const hay = `${p.title} ${p.employer} ${p.location ?? ""}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [allPosts, q, prov]);

  const tree: CatNode[] = useMemo(() => {
    const cats = new Map<string, Map<string, Post[]>>();
    for (const p of filtered) {
      const c = p.category ?? "Other";
      const e = p.employer;
      if (!cats.has(c)) cats.set(c, new Map());
      const emap = cats.get(c)!;
      if (!emap.has(e)) emap.set(e, []);
      emap.get(e)!.push(p);
    }
    return [...cats.entries()]
      .map(([cat, emap]) => ({
        cat,
        count: [...emap.values()].reduce((s, a) => s + a.length, 0),
        employers: [...emap.entries()]
          .map(([emp, posts]) => ({ emp, posts }))
          .sort((a, b) => b.posts.length - a.posts.length || a.emp.localeCompare(b.emp)),
      }))
      .sort((a, b) => catRank(a.cat) - catRank(b.cat) || b.count - a.count);
  }, [filtered]);

  const expand = q.trim().length > 0 || !!prov; // auto-open the tree while filtering
  const employerTotal = useMemo(() => new Set(allPosts.map((p) => p.employer)).size, [allPosts]);

  return (
    <div className="ot-shell">
      <div className="ot-inner">
        <header className="ot-head">
          <div>
            <span className="ot-date">{fmtLong(date)}</span>
            <h1 className="ot-title">Opportunities <span className="ot-accent">today</span></h1>
          </div>
          <div className="ot-cta">
            <a className="ot-btn ot-btn-primary" href="/sa-careers">🇿🇦 SA careers pages</a>
            <a className="ot-btn" href={WHATSAPP_CHANNEL_URL} target="_blank" rel="noopener noreferrer">WhatsApp channel</a>
          </div>
        </header>
        <p className="ot-sub">
          <strong>{allPosts.length.toLocaleString("en-ZA")}</strong> open posts at <strong>{employerTotal}</strong> South African employers, grouped by sector. Expand a sector, then an employer, to see its roles — each checked on the employer&apos;s official careers page. Apply only on the official links.
        </p>

        <div className="ot-filters">
          <input className="ot-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search role, employer or place…" aria-label="Search opportunities" />
          <select className="ot-select" value={prov} onChange={(e) => setProv(e.target.value)} aria-label="Filter by province">
            <option value="">All provinces</option>
            {PROVINCES.map((pv) => <option key={pv.code} value={pv.code}>{pv.name}</option>)}
          </select>
          <span className="ot-count">{filtered.length.toLocaleString("en-ZA")} roles{(q || prov) ? " match" : ""}</span>
        </div>

        <div className="ot-tree">
          {tree.length === 0 ? (
            <div className="ot-empty">No open roles match your search. Try clearing the filters.</div>
          ) : (
            tree.map((c) => (
              <details className="ot-cat" key={c.cat} open={expand}>
                <summary className="ot-cat-sum">
                  <span className="ot-tw" aria-hidden="true">▸</span>
                  <span className="ot-cat-name">{c.cat}</span>
                  <span className="ot-badge">{c.count}</span>
                </summary>
                <div className="ot-cat-body">
                  {c.employers.map((e) => (
                    <details className="ot-emp" key={e.emp} open={expand && tree.length <= 2}>
                      <summary className="ot-emp-sum">
                        <span className="ot-tw" aria-hidden="true">▸</span>
                        <span className="ot-emp-name">{e.emp}</span>
                        <span className="ot-badge ot-badge-sm">{e.posts.length}</span>
                      </summary>
                      <ul className="ot-jobs">
                        {e.posts.map((p) => (
                          <li key={p.url + p.title}>
                            <a className="ot-job" href={p.url} target="_blank" rel="noopener noreferrer">
                              <span className="ot-job-title">{p.title}</span>
                              <span className="ot-job-meta">
                                {p.location && <span className="ot-loc">📍 {p.location}</span>}
                                <span className="ot-close">{p.closingDate ? `Closes ${fmt(p.closingDate)}` : "Open"}</span>
                              </span>
                            </a>
                          </li>
                        ))}
                      </ul>
                    </details>
                  ))}
                </div>
              </details>
            ))
          )}
        </div>
      </div>
      <style>{CSS}</style>
    </div>
  );
}

const CSS = `
.ot-shell{position:relative;left:50%;right:50%;margin-left:-50vw;margin-right:-50vw;width:100vw;min-height:100vh;color:#e6f6f4;font-family:var(--font-text,system-ui,sans-serif);
  background:
    radial-gradient(900px 480px at 100% -6%, rgba(94,234,212,.18), transparent 60%),
    radial-gradient(680px 420px at -6% 112%, rgba(245,179,1,.09), transparent 60%),
    linear-gradient(180deg,#0c1b33,#05161e 72%)}
.ot-inner{max-width:1040px;margin:0 auto;padding:24px 18px 72px}
.ot-head{display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:12px}
.ot-date{font-size:.72rem;text-transform:uppercase;letter-spacing:.1em;color:#5eead4;font-weight:600}
.ot-title{font-family:var(--font-display,system-ui);font-size:clamp(1.7rem,1.2rem + 2vw,2.4rem);font-weight:800;letter-spacing:-.02em;margin:.1rem 0 0;color:#f3f7ff}
.ot-accent{background:linear-gradient(100deg,#ffd76a,#f5b301 42%,#5eead4);-webkit-background-clip:text;background-clip:text;color:transparent}
.ot-cta{display:flex;gap:8px;flex-wrap:wrap}
.ot-btn{display:inline-flex;align-items:center;gap:6px;font-size:.82rem;font-weight:700;text-decoration:none;color:#cdeee8;background:rgba(255,255,255,.06);border:1px solid rgba(94,234,212,.2);padding:9px 13px;border-radius:10px}
.ot-btn:hover{background:rgba(94,234,212,.14)}
.ot-btn-primary{color:#063;background:linear-gradient(180deg,#86f0de,#5eead4 72%);border:0}
.ot-sub{margin:.6rem 0 0;color:#c5d3e8;font-size:.9rem;line-height:1.55;max-width:60rem}
.ot-sub strong{color:#5eead4}
.ot-filters{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:16px 0 14px;position:sticky;top:0;z-index:2;padding:8px 0;background:linear-gradient(180deg,#0c1b33 70%,rgba(12,27,51,0))}
.ot-search{flex:1 1 240px;min-width:0;background:rgba(255,255,255,.06);border:1px solid rgba(94,234,212,.2);border-radius:12px;padding:10px 14px;color:#e6f6f4;outline:none;font-size:.95rem}
.ot-search::placeholder{color:#7fa7a3}
.ot-select{background:rgba(255,255,255,.06);border:1px solid rgba(94,234,212,.2);border-radius:10px;padding:10px 12px;color:#e6f6f4;outline:none;font-size:.85rem}
.ot-select option{color:#0c1b33}
.ot-count{font-size:.78rem;color:#7fa7a3;white-space:nowrap}

.ot-tree{display:flex;flex-direction:column;gap:6px}
.ot-cat{background:rgba(7,26,34,.5);border:1px solid rgba(94,234,212,.14);border-radius:12px;overflow:hidden}
.ot-cat[open]{background:rgba(7,26,34,.68)}
.ot-cat-sum{display:flex;align-items:center;gap:10px;cursor:pointer;list-style:none;padding:13px 16px;font-size:1.02rem;font-weight:700;color:#eafaf7}
.ot-cat-sum::-webkit-details-marker{display:none}
.ot-cat-name{flex:1}
.ot-cat-body{padding:2px 10px 10px 30px;display:flex;flex-direction:column;gap:3px}

.ot-emp{border-left:1px solid rgba(94,234,212,.16);border-radius:0}
.ot-emp-sum{display:flex;align-items:center;gap:9px;cursor:pointer;list-style:none;padding:8px 12px;font-size:.9rem;font-weight:600;color:#bfeee6}
.ot-emp-sum::-webkit-details-marker{display:none}
.ot-emp-sum:hover{color:#fff}
.ot-emp-name{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

.ot-tw{color:#5eead4;font-size:.7rem;transition:transform .15s;display:inline-block;width:.8em}
details[open] > summary > .ot-tw{transform:rotate(90deg)}
.ot-badge{font-size:.72rem;font-weight:700;color:#05161e;background:#5eead4;border-radius:999px;padding:2px 9px;min-width:1.6em;text-align:center}
.ot-badge-sm{background:rgba(94,234,212,.2);color:#9fe9dd}

.ot-jobs{list-style:none;margin:0;padding:2px 0 8px 22px;display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:6px}
.ot-job{display:flex;flex-direction:column;gap:2px;background:rgba(255,255,255,.03);border:1px solid rgba(94,234,212,.1);border-radius:9px;padding:9px 11px;text-decoration:none;transition:border-color .15s,background .15s}
.ot-job:hover{border-color:rgba(94,234,212,.45);background:rgba(10,42,51,.7)}
.ot-job-title{font-size:.86rem;font-weight:600;color:#eafaf7;line-height:1.3}
.ot-job-meta{display:flex;flex-wrap:wrap;gap:3px 10px;font-size:.74rem;margin-top:1px}
.ot-loc{color:#9ec9c2}
.ot-close{color:#ffd76a;font-weight:600}
.ot-empty{color:#9ec9c2;padding:36px;text-align:center}

@media (max-width:640px){
  .ot-inner{padding:18px 13px 60px}
  .ot-head{flex-direction:column}
  .ot-cat-body{padding-left:16px}
  .ot-jobs{grid-template-columns:1fr;padding-left:14px}
  .ot-count{margin-left:auto}
}
`;
