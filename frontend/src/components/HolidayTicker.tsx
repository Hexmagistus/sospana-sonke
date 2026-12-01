"use client";

/** Homepage commemoration ticker: a prominent "Today" highlight for any
 * international observance falling on the current date (e.g. World AIDS Day on
 * 1 December), plus a gentle scrolling strip of the observances coming up. Data
 * is the curated src/data/worldObservances.json. Links to the full /holidays
 * reference. Renders nothing only if the data is somehow empty. */

import { useEffect, useMemo, useState } from "react";
import observancesData from "@/data/worldObservances.json";

type Obs = { date: string; name: string; emoji: string; blurb: string };
const OBS: Obs[] = (observancesData as { observances: Obs[] }).observances || [];

function mmdd(d: Date): string {
  return `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function HolidayTicker() {
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => setMounted(true), []);

  const { today, upcoming } = useMemo(() => {
    const key = mmdd(new Date());
    const sorted = [...OBS].sort((a, b) => a.date.localeCompare(b.date));
    const today = sorted.filter((o) => o.date === key);
    const after = sorted.filter((o) => o.date > key);
    const before = sorted.filter((o) => o.date <= key);
    // start the strip from the next few upcoming, wrapping around the year
    const upcoming = [...after, ...before].slice(0, 16);
    return { today, upcoming };
  }, [mounted]);

  if (!mounted || OBS.length === 0) return null;
  const strip = [...upcoming, ...upcoming]; // doubled for a seamless loop

  return (
    <div className="ss-tick">
      {today.length > 0 && (
        <button className="ss-tick-today" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          <span className="ss-tick-tag">Today</span>
          <span className="ss-tick-em">{today[0].emoji}</span>
          <span className="ss-tick-name">{today.map((o) => o.name).join(" · ")}</span>
          <span className="ss-tick-caret">{open ? "▴" : "▾"}</span>
        </button>
      )}
      {open && today.length > 0 && (
        <div className="ss-tick-blurb">
          {today.map((o) => (
            <p key={o.name}><strong>{o.emoji} {o.name}.</strong> {o.blurb}</p>
          ))}
          <a href="/holidays">See every country's public holidays →</a>
        </div>
      )}
      <a className="ss-tick-strip" href="/holidays" title="See all holidays and observances" aria-label="Upcoming observances">
        <span className="ss-tick-label">Upcoming</span>
        <span className="ss-tick-mask">
          <span className="ss-tick-track">
            {strip.map((o, i) => (
              <span className="ss-tick-item" key={i}>{o.emoji} {o.name}<i>·</i></span>
            ))}
          </span>
        </span>
      </a>

      <style>{CSS}</style>
    </div>
  );
}

const CSS = `
.ss-tick{position:absolute;top:14px;left:50%;transform:translateX(-50%);z-index:22;display:flex;flex-direction:column;align-items:center;gap:6px;max-width:min(620px,70vw);pointer-events:none}
.ss-tick>*{pointer-events:auto}
.ss-tick-today{display:inline-flex;align-items:center;gap:8px;background:linear-gradient(90deg,rgba(245,179,1,.22),rgba(94,234,212,.18));border:1px solid rgba(245,179,1,.45);color:#fff;border-radius:999px;padding:6px 12px;cursor:pointer;font-size:.84rem;backdrop-filter:blur(10px);box-shadow:0 8px 28px -14px rgba(0,0,0,.7)}
.ss-tick-today:hover{border-color:rgba(245,179,1,.7)}
.ss-tick-tag{font-size:.62rem;text-transform:uppercase;letter-spacing:.1em;font-weight:800;color:#05161e;background:#F5B301;padding:2px 7px;border-radius:999px}
.ss-tick-em{font-size:1rem}
.ss-tick-name{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:46vw}
.ss-tick-caret{color:#F5B301;font-size:.7rem}
.ss-tick-blurb{background:rgba(7,26,34,.94);border:1px solid rgba(94,234,212,.28);border-radius:14px;padding:12px 14px;max-width:min(560px,86vw);color:#ddf4f0;font-size:.82rem;line-height:1.5;backdrop-filter:blur(14px);box-shadow:0 20px 50px -24px rgba(0,0,0,.85)}
.ss-tick-blurb p{margin:0 0 8px}
.ss-tick-blurb strong{color:#fff}
.ss-tick-blurb a{color:#5eead4;text-decoration:none;font-weight:600}
.ss-tick-strip{display:inline-flex;align-items:center;gap:8px;max-width:min(620px,70vw);background:rgba(5,22,30,.6);border:1px solid rgba(94,234,212,.16);border-radius:999px;padding:4px 6px 4px 12px;backdrop-filter:blur(8px);text-decoration:none}
.ss-tick-label{font-size:.6rem;text-transform:uppercase;letter-spacing:.1em;color:#7fa7a3;font-weight:700;flex:0 0 auto}
.ss-tick-mask{overflow:hidden;width:min(440px,52vw);mask-image:linear-gradient(90deg,transparent,#000 8%,#000 92%,transparent)}
.ss-tick-track{display:inline-flex;white-space:nowrap;animation:ss-tick-scroll 48s linear infinite;will-change:transform}
.ss-tick-strip:hover .ss-tick-track{animation-play-state:paused}
.ss-tick-item{color:#cdeee8;font-size:.76rem;padding:0 2px}
.ss-tick-item i{color:#2f6f6a;font-style:normal;margin:0 10px}
@keyframes ss-tick-scroll{from{transform:translateX(0)}to{transform:translateX(-50%)}}
@media (max-width:760px){
  .ss-tick{top:auto;bottom:112px;max-width:94vw}
  .ss-tick-name{max-width:64vw}
  .ss-tick-mask{width:64vw}
}
@media (prefers-reduced-motion: reduce){ .ss-tick-track{animation:none} }
`;
