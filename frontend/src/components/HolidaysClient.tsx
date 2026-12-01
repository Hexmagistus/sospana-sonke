"use client";

/** /holidays — every country's public holidays (from date-holidays, 198 countries)
 * with a brief explanation each, plus the international observances that power the
 * homepage ticker. Dark theme to match the homepage. */

import { useEffect, useMemo, useState } from "react";
import observancesData from "@/data/worldObservances.json";

type Hol = { date: string; name: string; blurb: string };
type Country = { code: string; name: string; holidays: Hol[] };
type Obs = { date: string; name: string; emoji: string; blurb: string };

const OBS: Obs[] = (observancesData as { observances: Obs[] }).observances || [];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const YEARS = [2026, 2027];

function mmdd(d: Date): string {
  return `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function fmtDate(iso: string): { day: string; mon: string; wk: string } {
  const [y, m, d] = iso.split("-").map(Number);
  const wk = WK[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return { day: String(d), mon: MONTHS[m - 1], wk };
}

export default function HolidaysClient() {
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(YEARS.includes(thisYear) ? thisYear : YEARS[0]);
  const [data, setData] = useState<{ countries: Country[] } | null>(null);
  const [country, setCountry] = useState("South Africa");
  const [showObs, setShowObs] = useState(false);

  useEffect(() => {
    let on = true;
    setData(null);
    fetch(`/data/holidays-${year}.json`)
      .then((r) => (r.ok ? r.json() : { countries: [] }))
      .then((d) => { if (on) setData(d); })
      .catch(() => { if (on) setData({ countries: [] }); });
    return () => { on = false; };
  }, [year]);

  const countries = data?.countries || [];
  const current = useMemo(() => countries.find((c) => c.name === country) || null, [countries, country]);
  const todayObs = useMemo(() => { const k = mmdd(new Date()); return OBS.filter((o) => o.date === k); }, []);
  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <div className="hol">
      <header className="hol-head">
        <div className="hol-brand">◆ Sospana Sonke</div>
        <h1>Public holidays around the world</h1>
        <p className="hol-sub">Every country&rsquo;s public holidays with a short note on what each one marks, plus the international days the world commemorates together.</p>
      </header>

      {todayObs.length > 0 && (
        <div className="hol-today">
          <span className="hol-today-tag">Today</span>
          <div>
            {todayObs.map((o) => (
              <p key={o.name}><strong>{o.emoji} {o.name}.</strong> {o.blurb}</p>
            ))}
          </div>
        </div>
      )}

      <div className="hol-controls">
        <label className="hol-field">
          <span>Country</span>
          <select value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Choose a country">
            {countries.map((c) => <option key={c.code} value={c.name}>{c.name}</option>)}
          </select>
        </label>
        <div className="hol-years">
          {YEARS.map((y) => (
            <button key={y} className={"hol-year" + (y === year ? " on" : "")} onClick={() => setYear(y)}>{y}</button>
          ))}
        </div>
      </div>

      {!data && <div className="hol-muted">Loading holidays…</div>}

      {data && current && (
        <div className="hol-list">
          <div className="hol-count">{current.name} · {current.holidays.length} public holiday{current.holidays.length === 1 ? "" : "s"} in {year}</div>
          {current.holidays.map((h, i) => {
            const f = fmtDate(h.date);
            const isToday = h.date === todayIso;
            return (
              <div className={"hol-row" + (isToday ? " is-today" : "")} key={`${h.date}-${i}`}>
                <div className="hol-date">
                  <span className="hol-day">{f.day}</span>
                  <span className="hol-mon">{f.mon}</span>
                  <span className="hol-wk">{f.wk}</span>
                </div>
                <div className="hol-body">
                  <div className="hol-name">{h.name}{isToday && <span className="hol-badge">Today</span>}</div>
                  <div className="hol-blurb">{h.blurb}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {data && !current && (
        <div className="hol-muted">No public-holiday data for that country.</div>
      )}

      <div className="hol-obs">
        <button className="hol-obs-toggle" onClick={() => setShowObs((v) => !v)} aria-expanded={showObs}>
          {showObs ? "▾" : "▸"} International observances ({OBS.length}) — world days marked everywhere
        </button>
        {showObs && (
          <div className="hol-obs-grid">
            {OBS.map((o) => {
              const [m, d] = o.date.split("-").map(Number);
              return (
                <div className="hol-obs-item" key={o.name}>
                  <div className="hol-obs-date">{d} {MONTHS[m - 1]}</div>
                  <div className="hol-obs-name">{o.emoji} {o.name}</div>
                  <div className="hol-obs-blurb">{o.blurb}</div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <footer className="hol-foot">
        Public-holiday dates from the open-source date-holidays dataset ({countries.length} countries). Dates and observances can vary by year, region and official proclamation — check locally before relying on a date. <a href="/">← Back to the map</a>
      </footer>

      <style>{CSS}</style>
    </div>
  );
}

const CSS = `
.hol{background:#05161e;color:#e6f6f4;min-height:100vh;padding:24px 16px 56px;max-width:860px;margin:0 auto;font-family:var(--font-text,system-ui,sans-serif)}
.hol-head{margin-bottom:18px}
.hol-brand{font-family:var(--font-display,system-ui);font-weight:700;color:#5eead4;font-size:1.05rem}
.hol-head h1{font-family:var(--font-display,system-ui);font-size:1.8rem;margin:10px 0 6px;color:#fff;line-height:1.15}
.hol-sub{color:#9ec9c2;font-size:.92rem;line-height:1.5;margin:0;max-width:60ch}
.hol-today{display:flex;gap:12px;align-items:flex-start;background:linear-gradient(90deg,rgba(245,179,1,.14),rgba(94,234,212,.1));border:1px solid rgba(245,179,1,.4);border-radius:14px;padding:14px 16px;margin:18px 0}
.hol-today-tag{flex:0 0 auto;font-size:.62rem;text-transform:uppercase;letter-spacing:.1em;font-weight:800;color:#05161e;background:#F5B301;padding:3px 9px;border-radius:999px;margin-top:2px}
.hol-today p{margin:0 0 6px;font-size:.9rem;line-height:1.5;color:#eafaf7}
.hol-today strong{color:#fff}
.hol-controls{display:flex;flex-wrap:wrap;gap:14px;align-items:flex-end;margin:20px 0 14px}
.hol-field{display:flex;flex-direction:column;gap:5px;font-size:.72rem;text-transform:uppercase;letter-spacing:.08em;color:#7fa7a3}
.hol-field select{min-width:240px;background:rgba(255,255,255,.05);border:1px solid rgba(94,234,212,.22);border-radius:10px;padding:11px 12px;color:#eafaf7;font-size:1rem;outline:none}
.hol-years{display:flex;gap:6px;margin-left:auto}
.hol-year{background:rgba(255,255,255,.04);border:1px solid rgba(94,234,212,.16);color:#cdeee8;padding:9px 14px;border-radius:10px;font-size:.9rem;cursor:pointer}
.hol-year.on{background:rgba(94,234,212,.2);color:#fff;border-color:rgba(94,234,212,.45)}
.hol-count{font-size:.74rem;text-transform:uppercase;letter-spacing:.07em;color:#7fa7a3;margin:6px 2px 12px}
.hol-list{display:flex;flex-direction:column;gap:8px}
.hol-row{display:flex;gap:14px;background:rgba(7,26,34,.6);border:1px solid rgba(94,234,212,.12);border-radius:12px;padding:12px 14px}
.hol-row.is-today{border-color:rgba(245,179,1,.5);background:rgba(245,179,1,.08)}
.hol-date{flex:0 0 58px;display:flex;flex-direction:column;align-items:center;justify-content:center;background:rgba(94,234,212,.08);border-radius:10px;padding:6px 4px}
.hol-day{font-size:1.4rem;font-weight:800;color:#5eead4;line-height:1}
.hol-mon{font-size:.7rem;text-transform:uppercase;letter-spacing:.06em;color:#bfeee6}
.hol-wk{font-size:.62rem;color:#7fa7a3;margin-top:2px}
.hol-body{min-width:0}
.hol-name{font-size:1rem;font-weight:600;color:#eafaf7;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.hol-badge{font-size:.6rem;text-transform:uppercase;letter-spacing:.08em;font-weight:800;color:#05161e;background:#F5B301;padding:2px 7px;border-radius:999px}
.hol-blurb{font-size:.86rem;color:#9ec9c2;line-height:1.5;margin-top:3px}
.hol-muted{color:#9ec9c2;font-size:.9rem;padding:16px 2px}
.hol-obs{margin-top:28px;border-top:1px solid rgba(94,234,212,.14);padding-top:16px}
.hol-obs-toggle{background:transparent;border:0;color:#5eead4;font-size:.95rem;font-weight:600;cursor:pointer;padding:4px 0;text-align:left}
.hol-obs-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px;margin-top:12px}
.hol-obs-item{background:rgba(7,26,34,.55);border:1px solid rgba(94,234,212,.1);border-radius:11px;padding:11px 13px}
.hol-obs-date{font-size:.7rem;text-transform:uppercase;letter-spacing:.07em;color:#7fa7a3}
.hol-obs-name{font-size:.92rem;font-weight:600;color:#eafaf7;margin:3px 0}
.hol-obs-blurb{font-size:.8rem;color:#9ec9c2;line-height:1.45}
.hol-foot{margin-top:30px;font-size:.78rem;color:#6f9893;line-height:1.6}
.hol-foot a{color:#5eead4;text-decoration:none}
@media (max-width:600px){ .hol-head h1{font-size:1.5rem} .hol-field select{min-width:0;width:100%} .hol-years{margin-left:0} }
`;
