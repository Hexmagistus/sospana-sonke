"use client";

import { useMemo, useState, useCallback, useRef } from "react";
import data from "@/data/opportunitiesToday.json";
import manualData from "@/data/manualVacancies.json";
import { PROVINCES, provinceOf } from "@/lib/province";

type Post = {
  employer: string;
  title: string;
  location: string | null;
  closingDate: string | null;
  url: string;
  category?: string;
};

function todaySA() {
  return new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 10);
}

const CAT_ORDER = [
  "Government departments", "State-owned companies", "Municipalities",
  "JSE-listed companies", "Private companies",
  "Universities", "Colleges", "SETAs", "NGOs", "Other",
];
function catRank(c: string) {
  const i = CAT_ORDER.indexOf(c);
  return i === -1 ? CAT_ORDER.length : i;
}

type EmpNode = { emp: string; posts: Post[]; urls: string[] };
type CatNode = { cat: string; count: number; employers: EmpNode[] };

/** Open a list of URLs as new tabs, de-duped. All opens happen synchronously
 *  inside the click so the browser keeps treating them as user-initiated —
 *  a timer/delay would make every tab after the first get blocked. If pop-ups
 *  aren't allowed yet, only the first opens; the user allows pop-ups once and
 *  clicks again. Tabs (not feature windows) are less likely to be blocked. */
function openUrls(urls: string[], onResult: (msg: string) => void) {
  const uniq = [...new Set(urls)].filter(Boolean);
  if (!uniq.length) return;
  let opened = 0;
  let blocked = 0;
  for (const u of uniq) {
    const w = window.open(u, "_blank");
    if (w) { try { w.opener = null; } catch { /* ignore */ } opened++; }
    else blocked++;
  }
  if (blocked > 0 && opened <= 1) {
    onResult('Browser blocked the extra tabs — click the pop-up icon in the address bar, choose "Always allow", then press Open all again');
  } else if (blocked > 0) {
    onResult(`Opened ${opened}, ${blocked} blocked — allow pop-ups and try again`);
  } else {
    onResult(`Opened ${opened} page${opened > 1 ? "s" : ""}`);
  }
}

export default function LaunchpadClient() {
  const today = todaySA();
  const date = (data as { date?: string }).date;

  const allPosts = useMemo<Post[]>(() => {
    const auto = (data as { posts: Post[] }).posts;
    const manual = (manualData as { posts: Post[] }).posts;
    const autoEmployers = new Set(auto.map((p) => p.employer.trim().toLowerCase()));
    const extra = manual.filter((p) => !autoEmployers.has(p.employer.trim().toLowerCase()));
    return [...auto, ...extra].filter(
      (p) => (!p.closingDate || p.closingDate >= today) && !!p.url && !!p.url.trim(),
    );
  }, [today]);

  const employerCount = useMemo(
    () => new Set(allPosts.map((p) => p.employer)).size,
    [allPosts],
  );
  const urlCount = useMemo(
    () => new Set(allPosts.map((p) => p.url)).size,
    [allPosts],
  );

  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [prov, setProv] = useState("");
  const [openEmps, setOpenEmps] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState("");
  const toastTimer = useRef<number | undefined>(undefined);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 2600);
  }, []);

  const keyOf = (p: Post) => `${p.employer}|${p.title}|${p.url}`;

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

  const tree: CatNode[] = useMemo(() => {
    const cats = new Map<string, Map<string, Post[]>>();
    for (const p of filtered) {
      const c = p.category ?? "Other";
      if (!cats.has(c)) cats.set(c, new Map());
      const emap = cats.get(c)!;
      if (!emap.has(p.employer)) emap.set(p.employer, []);
      emap.get(p.employer)!.push(p);
    }
    return [...cats.entries()]
      .map(([c, emap]) => ({
        cat: c,
        count: [...emap.values()].reduce((s, a) => s + a.length, 0),
        employers: [...emap.entries()]
          .map(([emp, posts]) => ({
            emp,
            posts,
            urls: [...new Set(posts.map((p) => p.url))],
          }))
          .sort((a, b) => a.emp.localeCompare(b.emp)),
      }))
      .sort((a, b) => catRank(a.cat) - catRank(b.cat) || a.cat.localeCompare(b.cat));
  }, [filtered]);

  const categories = useMemo(() => {
    const s = new Set(allPosts.map((p) => p.category ?? "Other"));
    return [...s].sort((a, b) => catRank(a) - catRank(b) || a.localeCompare(b));
  }, [allPosts]);

  const searching = q.trim().length > 0;

  const toggleEmp = (k: string) =>
    setOpenEmps((prev) => {
      const n = new Set(prev);
      if (n.has(k)) n.delete(k); else n.add(k);
      return n;
    });

  const toggleSel = (p: Post) =>
    setSelected((prev) => {
      const n = new Set(prev);
      const k = keyOf(p);
      if (n.has(k)) n.delete(k); else n.add(k);
      return n;
    });

  const selectedUrls = useMemo(() => {
    const byKey = new Map(allPosts.map((p) => [keyOf(p), p.url]));
    return [...new Set([...selected].map((k) => byKey.get(k)).filter(Boolean) as string[])];
  }, [selected, allPosts]);

  const copySelected = () => {
    navigator.clipboard
      .writeText(selectedUrls.join("\n"))
      .then(() => showToast(`Copied ${selectedUrls.length} links`))
      .catch(() => showToast("Copy failed — try again"));
  };

  return (
    <div className="lp-root">
      <style>{LP_CSS}</style>

      <header className="lp-head">
        <h1>Application Launchpad</h1>
        <p className="lp-sub">
          Open every application link fast, on your PC. Pick an employer and hit{" "}
          <b>Open all</b>, or tick the roles you want and open them together.
        </p>
        <div className="lp-stats">
          <div className="lp-stat"><b>{allPosts.length}</b> open roles</div>
          <div className="lp-stat"><b>{employerCount}</b> employers</div>
          <div className="lp-stat"><b>{urlCount}</b> application links</div>
          <div className="lp-stat"><b>SA</b> only{date ? ` · updated ${date}` : ""}</div>
        </div>
        <div className="lp-note">
          💡 <b>First time on a PC:</b> when you press &ldquo;Open all&rdquo;, your browser
          will likely block the extra tabs and show a small pop-up icon in the address bar.
          Click it, choose <b>&ldquo;Always allow pop-ups from this site&rdquo;</b>, then
          press the button again — all the pages will open at once.
        </div>
      </header>

      <div className="lp-controls">
        <input
          className="lp-q"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="🔍 Search role, employer or town…"
          autoComplete="off"
          aria-label="Search roles"
        />
        <select className="lp-select" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Filter by sector">
          <option value="">All sectors</option>
          {categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select className="lp-select" value={prov} onChange={(e) => setProv(e.target.value)} aria-label="Filter by province">
          <option value="">All provinces</option>
          {PROVINCES.map((p) => (
            <option key={p.code} value={p.code}>{p.name}</option>
          ))}
        </select>
        <span className="lp-live">Showing {filtered.length} of {allPosts.length}</span>
      </div>

      <main className="lp-main">
        {tree.length === 0 && <p className="lp-empty">No roles match your search.</p>}
        {tree.map((c) => (
          <section className="lp-cat" key={c.cat}>
            <h2>{c.cat} <span className="lp-catn">{c.count}</span></h2>
            {c.employers.map((e) => {
              const k = `${c.cat}::${e.emp}`;
              const open = searching || openEmps.has(k);
              return (
                <div className={`lp-emp${open ? " open" : ""}`} key={k}>
                  <div className="lp-emp-head" onClick={() => toggleEmp(k)}>
                    <span className="lp-chev">▶</span>
                    <span className="lp-name">{e.emp}</span>
                    <span className="lp-rc">{e.posts.length} {e.posts.length === 1 ? "role" : "roles"}</span>
                    <button
                      type="button"
                      className="lp-openall"
                      onClick={(ev) => { ev.stopPropagation(); openUrls(e.urls, showToast); }}
                    >
                      Open all ({e.urls.length}) ↗
                    </button>
                  </div>
                  {open && (
                    <div className="lp-roles">
                      {e.posts.map((p) => {
                        const k2 = keyOf(p);
                        return (
                          <div className="lp-role" key={k2}>
                            <input
                              type="checkbox"
                              checked={selected.has(k2)}
                              onChange={() => toggleSel(p)}
                              aria-label={`Select ${p.title}`}
                            />
                            <div className="lp-info">
                              <div className="lp-t">{p.title}</div>
                              <div className="lp-m">
                                {p.location || ""}
                                {p.closingDate ? <> · <span className="lp-close">Closes {p.closingDate}</span></> : null}
                              </div>
                            </div>
                            <a className="lp-apply" href={p.url} target="_blank" rel="noopener noreferrer">Apply ↗</a>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        ))}
      </main>

      <p className="lp-foot">
        Links go to each employer&rsquo;s own careers / application page. Always confirm the
        role and closing date on the employer&rsquo;s site before applying. South Africa only, for now.
      </p>

      {selected.size > 0 && (
        <div className="lp-bar">
          <span className="lp-barsel">{selected.size} selected</span>
          <button type="button" className="lp-b-open" onClick={() => openUrls(selectedUrls, showToast)}>Open selected ↗</button>
          <button type="button" className="lp-b-copy" onClick={copySelected}>Copy links</button>
          <button type="button" className="lp-b-clear" onClick={() => setSelected(new Set())}>Clear</button>
        </div>
      )}

      {toast && <div className="lp-toast">{toast}</div>}
    </div>
  );
}

const LP_CSS = `
.lp-root{max-width:1040px;margin:0 auto;padding:0 16px 96px;color:var(--ss-text)}
.lp-head{padding:22px 0 6px}
.lp-head h1{margin:0 0 4px;font-size:1.6rem;letter-spacing:.3px}
.lp-sub{color:var(--ss-text-muted);margin:0 0 14px;font-size:.95rem}
.lp-stats{display:flex;gap:10px;flex-wrap:wrap}
.lp-stat{background:var(--ss-surface);border:1px solid var(--ss-border);border-radius:10px;padding:8px 14px;font-size:.85rem}
.lp-stat b{font-size:1.15rem;color:#FCC033;display:block}
.lp-note{background:var(--ss-primary-soft);border:1px solid var(--ss-border);border-left:3px solid #FCC033;border-radius:8px;padding:10px 14px;margin:14px 0 0;font-size:.85rem}
.lp-controls{position:sticky;top:0;z-index:20;background:var(--ss-glass);backdrop-filter:blur(8px);border-bottom:1px solid var(--ss-border);padding:12px 0;margin-top:14px;display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.lp-q{flex:1;min-width:200px;background:var(--ss-surface);border:1px solid var(--ss-border);color:var(--ss-text);border-radius:10px;padding:11px 14px;font-size:.95rem}
.lp-q:focus{outline:none;border-color:#FCC033}
.lp-select{background:var(--ss-surface);border:1px solid var(--ss-border);color:var(--ss-text);border-radius:10px;padding:11px 12px;font-size:.9rem}
.lp-live{color:var(--ss-text-muted);font-size:.85rem;white-space:nowrap}
.lp-main{padding-top:6px}
.lp-cat>h2{font-size:1rem;color:#FCC033;text-transform:uppercase;letter-spacing:1px;margin:22px 0 10px;padding-bottom:6px;border-bottom:1px solid var(--ss-border)}
.lp-catn{color:var(--ss-text-muted);font-size:.8rem;font-weight:400;text-transform:none;letter-spacing:0}
.lp-emp{background:var(--ss-surface);border:1px solid var(--ss-border);border-radius:12px;margin:0 0 10px;overflow:hidden}
.lp-emp-head{display:flex;align-items:center;gap:12px;padding:13px 16px;cursor:pointer;user-select:none}
.lp-emp-head:hover{background:var(--ss-surface-elevated)}
.lp-name{font-weight:600;flex:1;min-width:0}
.lp-rc{color:var(--ss-text-muted);font-size:.8rem;background:var(--ss-primary-soft);border:1px solid var(--ss-border);border-radius:20px;padding:2px 10px;white-space:nowrap}
.lp-chev{color:var(--ss-text-muted);transition:transform .15s;font-size:.75rem}
.lp-emp.open .lp-chev{transform:rotate(90deg)}
.lp-openall{background:var(--ss-success);color:#05210f;border:none;border-radius:8px;padding:7px 13px;font-weight:700;font-size:.8rem;cursor:pointer;white-space:nowrap}
.lp-openall:hover{filter:brightness(1.08)}
.lp-roles{border-top:1px solid var(--ss-border)}
.lp-role{display:flex;align-items:flex-start;gap:11px;padding:11px 16px;border-bottom:1px solid var(--ss-border)}
.lp-role:last-child{border-bottom:none}
.lp-role:hover{background:var(--ss-surface-elevated)}
.lp-role input[type=checkbox]{margin-top:3px;width:17px;height:17px;accent-color:var(--ss-success);flex-shrink:0;cursor:pointer}
.lp-info{flex:1;min-width:0}
.lp-t{font-weight:500;font-size:.95rem}
.lp-m{color:var(--ss-text-muted);font-size:.8rem;margin-top:2px}
.lp-close{color:#FCC033}
.lp-apply{background:var(--ss-primary-soft);border:1px solid var(--ss-border);color:var(--ss-success);text-decoration:none;border-radius:8px;padding:6px 12px;font-size:.82rem;font-weight:700;white-space:nowrap;flex-shrink:0}
.lp-apply:hover{border-color:var(--ss-success)}
.lp-empty{color:var(--ss-text-muted);text-align:center;padding:40px}
.lp-foot{color:var(--ss-text-muted);font-size:.8rem;padding:14px 0 0}
.lp-bar{position:fixed;left:0;right:0;bottom:0;z-index:40;background:var(--ss-panel);backdrop-filter:blur(8px);border-top:2px solid var(--ss-success);padding:12px 16px;display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.lp-barsel{font-weight:700;flex:1;min-width:110px;color:var(--ss-text)}
.lp-bar button{border:none;border-radius:9px;padding:11px 16px;font-weight:700;font-size:.9rem;cursor:pointer}
.lp-b-open{background:var(--ss-success);color:#05210f}
.lp-b-copy{background:var(--ss-surface-elevated);color:var(--ss-text);border:1px solid var(--ss-border)!important}
.lp-b-clear{background:transparent;color:var(--ss-text-muted);border:1px solid var(--ss-border)!important}
.lp-toast{position:fixed;bottom:84px;left:50%;transform:translateX(-50%);background:var(--ss-success);color:#05210f;padding:10px 18px;border-radius:10px;font-weight:700;z-index:50;font-size:.9rem;box-shadow:0 8px 24px -8px rgba(0,0,0,.5)}
@media(max-width:600px){.lp-openall{padding:7px 10px}.lp-emp-head{gap:8px;flex-wrap:wrap}.lp-name{flex-basis:100%;order:-1}}
`;
