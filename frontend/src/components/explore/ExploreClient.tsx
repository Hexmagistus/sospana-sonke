"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import worldCountries from "@/data/world-countries.json";
import centroids from "@/data/world-centroids.json";
import snapshot from "@/data/directory-snapshot.json";
import { COUNTRY_FLAGS } from "@/lib/countryFlags";

type LngLat = [number, number];
const CENTROIDS = centroids as unknown as Record<string, LngLat>;
const COUNTS = ((snapshot as any).by_country || {}) as Record<string, number>;
const API = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");

const CATEGORIES = [
  { id: "", label: "All employers" },
  { id: "government", label: "Government" },
  { id: "soe", label: "State-owned" },
  { id: "university", label: "Universities" },
  { id: "college", label: "Colleges" },
  { id: "jse", label: "Listed & private" },
];

type Employer = {
  company_name: string;
  source_type: string;
  country: string;
  careers_url: string | null;
  open_vacancies?: number;
};

function flag(name: string): string {
  return COUNTRY_FLAGS[name] || "🏳️";
}

export default function ExploreClient() {
  const mapEl = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);
  const provMarkersRef = useRef<any[]>([]);
  const provinceCacheRef = useRef<any>(null);
  const provCentroidsRef = useRef<Record<string, Record<string, LngLat>> | null>(null);
  const hoverId = useRef<string | number | null>(null);

  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [employers, setEmployers] = useState<Employer[] | null>(null);
  const [loadingEmp, setLoadingEmp] = useState(false);
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [leftOpen, setLeftOpen] = useState(true);
  const [reviewSummary, setReviewSummary] = useState<{ average: number; count: number } | null>(null);
  useEffect(() => {
    fetch("/api/reviews", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d && typeof d.count === "number") setReviewSummary({ average: d.average || 0, count: d.count || 0 }); })
      .catch(() => {});
  }, []);

  const countryList = useMemo(() => {
    return Object.keys(COUNTS)
      .filter((n) => CENTROIDS[n])
      .map((n) => ({ name: n, count: COUNTS[n] || 0, flag: flag(n) }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, []);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return countryList;
    return countryList.filter((c) => c.name.toLowerCase().includes(q));
  }, [countryList, search]);

  const totals = useMemo(() => {
    let employersTotal = 0;
    let withOpps = 0;
    for (const c of countryList) {
      employersTotal += c.count;
      if (c.count > 0) withOpps += 1;
    }
    return { countries: countryList.length, employers: employersTotal, active: withOpps };
  }, [countryList]);

  // ---- fetch employers for a country ----
  const loadEmployers = useCallback(async (name: string, cat: string) => {
    if (!API) { setEmployers(null); return; }
    setLoadingEmp(true);
    setEmployers(null);
    try {
      const params = new URLSearchParams({ country: name, limit: "12" });
      if (cat) params.set("group", cat);
      const res = await fetch(`${API}/companies?${params.toString()}`, { headers: { Accept: "application/json" } });
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      const rows: Employer[] = Array.isArray(data) ? data : data.companies || data.items || [];
      setEmployers(rows);
    } catch {
      setEmployers([]);
    } finally {
      setLoadingEmp(false);
    }
  }, []);

  // ---- province rendering ----
  const showProvinces = useCallback(async (name: string) => {
    const map = mapRef.current;
    if (!map) return;
    try {
      if (!provinceCacheRef.current) {
        const [geo, cen] = await Promise.all([
          fetch("/geo/africa-provinces.json").then((r) => r.json()),
          fetch("/geo/africa-province-centroids.json").then((r) => r.json()).catch(() => ({})),
        ]);
        provinceCacheRef.current = geo;
        provCentroidsRef.current = cen;
      }
      const all = provinceCacheRef.current;
      const feats = (all.features || []).filter((f: any) => f.properties.country === name);
      const src = map.getSource("provinces");
      if (!feats.length) { if (src) src.setData({ type: "FeatureCollection", features: [] }); return; }
      if (src) src.setData({ type: "FeatureCollection", features: feats });
      map.setPaintProperty("province-line", "line-opacity", 0.8);
      map.setPaintProperty("province-fill", "fill-opacity", 0.14);
      map.setPaintProperty("country-fill", "fill-opacity", 0.35);
      // province labels
      provMarkersRef.current.forEach((m) => m.remove());
      provMarkersRef.current = [];
      const maplibregl = (window as any).__maplibregl;
      const cen = (provCentroidsRef.current || {})[name] || {};
      for (const [prov, ll] of Object.entries(cen)) {
        const el = document.createElement("div");
        el.className = "ss-prov-label";
        el.textContent = prov;
        const mk = new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat(ll as LngLat).addTo(map);
        provMarkersRef.current.push(mk);
      }
    } catch {
      /* provinces are a progressive enhancement */
    }
  }, []);

  const clearProvinces = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource("provinces");
    if (src) src.setData({ type: "FeatureCollection", features: [] });
    try {
      map.setPaintProperty("province-line", "line-opacity", 0);
      map.setPaintProperty("province-fill", "fill-opacity", 0);
      map.setPaintProperty("country-fill", "fill-opacity", 0.85);
    } catch { /* map gone */ }
    provMarkersRef.current.forEach((m) => m.remove());
    provMarkersRef.current = [];
  }, []);

  const selectCountry = useCallback((name: string) => {
    const map = mapRef.current;
    setSelected(name);
    setEmployers(null);
    loadEmployers(name, category);
    const c = CENTROIDS[name];
    if (map && c) map.flyTo({ center: c, zoom: 4.6, speed: 0.9, curve: 1.5, essential: true });
    showProvinces(name);
    markersRef.current.forEach((m) => { m.getElement().style.opacity = "0"; m.getElement().style.pointerEvents = "none"; });
  }, [category, loadEmployers, showProvinces]);

  const backToContinent = useCallback(() => {
    const map = mapRef.current;
    setSelected(null);
    setEmployers(null);
    clearProvinces();
    markersRef.current.forEach((m) => { m.getElement().style.opacity = "1"; m.getElement().style.pointerEvents = "auto"; });
    if (map) map.flyTo({ center: [12, 20], zoom: 1.5, speed: 0.9, essential: true });
  }, [clearProvinces]);

  useEffect(() => {
    if (selected) loadEmployers(selected, category);
  }, [category]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- init map ----
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const maplibregl: any = (await import("maplibre-gl")).default;
      (window as any).__maplibregl = maplibregl;
      if (cancelled || !mapEl.current) return;

      const style: any = {
        version: 8,
        sources: {
          countries: { type: "geojson", data: worldCountries as any, promoteId: "name" },
          provinces: { type: "geojson", data: { type: "FeatureCollection", features: [] }, promoteId: "province" },
        },
        layers: [
          { id: "bg", type: "background", paint: { "background-color": "#05161e" } },
          {
            id: "country-fill", type: "fill", source: "countries",
            paint: {
              "fill-color": [
                "case",
                ["boolean", ["feature-state", "selected"], false], "#115e59",
                ["boolean", ["feature-state", "hover"], false], "#0e4a4f",
                "#0a2a33",
              ],
              "fill-opacity": 0.85,
            },
          },
          { id: "country-line", type: "line", source: "countries",
            paint: { "line-color": "#2dd4bf", "line-width": ["case", ["boolean", ["feature-state", "selected"], false], 2.2, 0.6], "line-opacity": 0.5 } },
          { id: "province-fill", type: "fill", source: "provinces",
            paint: { "fill-color": ["case", ["boolean", ["feature-state", "hover"], false], "#2dd4bf", "#134e52"], "fill-opacity": 0 } },
          { id: "province-line", type: "line", source: "provinces",
            paint: { "line-color": "#5eead4", "line-width": 0.8, "line-opacity": 0 } },
        ],
      };

      const map = new maplibregl.Map({
        container: mapEl.current,
        style,
        center: [12, 20],
        zoom: 1.5,
        minZoom: 1,
        maxZoom: 9,
        attributionControl: false,
        dragRotate: false,
        renderWorldCopies: false,
      });
      mapRef.current = map;
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");

      map.on("load", () => {
        if (cancelled) return;
        // country hover
        map.on("mousemove", "country-fill", (e: any) => {
          if (!e.features?.length) return;
          map.getCanvas().style.cursor = "pointer";
          const id = e.features[0].id;
          if (hoverId.current !== null && hoverId.current !== id)
            map.setFeatureState({ source: "countries", id: hoverId.current }, { hover: false });
          hoverId.current = id;
          map.setFeatureState({ source: "countries", id }, { hover: true });
        });
        map.on("mouseleave", "country-fill", () => {
          map.getCanvas().style.cursor = "";
          if (hoverId.current !== null) map.setFeatureState({ source: "countries", id: hoverId.current }, { hover: false });
          hoverId.current = null;
        });
        map.on("click", "country-fill", (e: any) => {
          const name = e.features?.[0]?.properties?.name;
          if (name) selectCountry(name);
        });

        // country markers (employer counts)
        for (const c of countryList) {
          const ll = CENTROIDS[c.name];
          if (!ll) continue;
          const el = document.createElement("div");
          el.className = "ss-marker" + (c.count > 0 ? "" : " ss-marker-empty");
          el.innerHTML = `<span class="ss-marker-flag">${c.flag}</span>` + (c.count > 0 ? `<span class="ss-marker-count">${c.count}</span>` : "");
          el.title = `${c.name}: ${c.count} employers`;
          el.dataset.count = String(c.count);
          el.addEventListener("click", (ev) => { ev.stopPropagation(); selectCountry(c.name); });
          const mk = new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat(ll).addTo(map);
          markersRef.current.push(mk);
        }
        // Mobile declutter: at low zoom a small screen becomes a solid mass of pins,
        // so show only the biggest-employer countries, revealing more as you zoom in.
        const applyDensity = () => {
          const z = map.getZoom();
          const mobile = typeof window !== "undefined" && window.innerWidth <= 760;
          const minCount = !mobile ? 0 : z >= 4 ? 0 : z >= 3 ? 20 : z >= 2 ? 70 : 140;
          const flagOnly = mobile && z < 3.2;
          for (const mk of markersRef.current) {
            const el = mk.getElement() as HTMLElement;
            const cnt = Number(el.dataset.count || "0");
            el.style.display = minCount === 0 || cnt >= minCount ? "" : "none";
            el.classList.toggle("ss-flagonly", flagOnly && cnt > 0);
          }
        };
        map.on("zoom", applyDensity);
        applyDensity();
        setReady(true);
      });
    })();
    return () => {
      cancelled = true;
      markersRef.current.forEach((m) => m.remove());
      provMarkersRef.current.forEach((m) => m.remove());
      if (mapRef.current) { mapRef.current.remove(); mapRef.current = null; }
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const selFlag = selected ? flag(selected) : "";
  const selCount = selected ? COUNTS[selected] || 0 : 0;

  return (
    <div className="ss-explore">
      <div ref={mapEl} className="ss-map-canvas" aria-label="Interactive map of the world" />
      {!ready && <div className="ss-loading">Loading the world map…</div>}

      {/* top-left brand + collapse */}
      <div className="ss-brand">
        <a href="/" className="ss-brand-link">◆ Sospana Sonke</a>
        <button className="ss-collapse" onClick={() => setLeftOpen((v) => !v)} aria-label="Toggle panel">
          {leftOpen ? "‹" : "›"}
        </button>
      </div>

      {/* LEFT floating panel */}
      {leftOpen && (
        <aside className="ss-left">
          <div className="ss-search">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search countries…"
              aria-label="Search countries"
            />
          </div>
          <nav className="ss-nav">
            <a href="/employers">Employers</a>
            <a href="/opportunities-today">Vacancies</a>
            <a href="/government">Government</a>
            <a href="/agent">Career Agent</a>
          </nav>
          <div className="ss-list-head">Countries ({filteredList.length})</div>
          <ul className="ss-country-list">
            {filteredList.map((c) => (
              <li key={c.name}>
                <button className={"ss-country-row" + (selected === c.name ? " is-active" : "")} onClick={() => selectCountry(c.name)}>
                  <span className="ss-cl-flag">{c.flag}</span>
                  <span className="ss-cl-name">{c.name}</span>
                  {c.count > 0 && <span className="ss-cl-count">{c.count}</span>}
                </button>
              </li>
            ))}
          </ul>
        </aside>
      )}

      {/* RIGHT floating filters */}
      <aside className="ss-right">
        <div className="ss-right-title">Filters</div>
        {CATEGORIES.map((cat) => (
          <button
            key={cat.id || "all"}
            className={"ss-filter" + (category === cat.id ? " is-active" : "")}
            onClick={() => setCategory(cat.id)}
          >
            {cat.label}
          </button>
        ))}
      </aside>

      {/* COUNTRY detail panel */}
      {selected && (
        <section className="ss-country-panel">
          <button className="ss-back" onClick={backToContinent}>‹ Back to world map</button>
          <div className="ss-cp-head">
            <span className="ss-cp-flag">{selFlag}</span>
            <div>
              <h2>{selected}</h2>
              <p>{selCount} employer{selCount === 1 ? "" : "s"} in the directory</p>
            </div>
          </div>
          <div className="ss-cp-actions">
            <a href={`/employers?country=${encodeURIComponent(selected)}`}>View all employers →</a>
          </div>
          <div className="ss-cp-list">
            {loadingEmp && <div className="ss-muted">Loading employers…</div>}
            {!loadingEmp && employers && employers.length === 0 && (
              <div className="ss-muted">No employers loaded. <a href={`/employers?country=${encodeURIComponent(selected)}`}>Open the directory →</a></div>
            )}
            {!loadingEmp && employers && employers.map((emp) => (
              <div key={emp.company_name} className="ss-emp">
                <div className="ss-emp-name">{emp.company_name}</div>
                <div className="ss-emp-meta">
                  <span>{emp.source_type}</span>
                  {typeof emp.open_vacancies === "number" && emp.open_vacancies > 0 && <span>· {emp.open_vacancies} open</span>}
                </div>
                {emp.careers_url && <a className="ss-emp-link" href={emp.careers_url} target="_blank" rel="noreferrer">Careers page →</a>}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* BOTTOM stats bar */}
      <div className="ss-bottom">
        <div><strong>{totals.countries}</strong> countries</div>
        <div><strong>{totals.employers.toLocaleString()}</strong> employers tracked</div>
        <div><strong>6</strong> continents</div>
        {reviewSummary && reviewSummary.count > 0 ? (
          <a className="ss-rating" href="/reviews" title="Read and leave reviews">★ {reviewSummary.average.toFixed(1)} · {reviewSummary.count} review{reviewSummary.count === 1 ? "" : "s"}</a>
        ) : (
          <a className="ss-rating" href="/reviews" title="Rate Sospana Sonke">★ Rate us</a>
        )}
        <div className="ss-bottom-note">Free · verified against official careers pages</div>
      </div>

      <style>{CSS}</style>
    </div>
  );
}

const CSS = `
.ss-explore{position:fixed;inset:0;z-index:50;background:#05161e;color:#e6f6f4;font-family:var(--font-text,system-ui,sans-serif);overflow:hidden}
.ss-map-canvas{position:absolute;inset:0}
.ss-loading{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#5eead4;font-size:1rem;letter-spacing:.02em}
.ss-brand{position:absolute;top:16px;left:16px;z-index:20;display:flex;align-items:center;gap:8px}
.ss-brand-link{font-family:var(--font-display,system-ui);font-weight:700;color:#5eead4;text-decoration:none;font-size:1.05rem;background:rgba(5,22,30,.6);padding:8px 14px;border-radius:12px;border:1px solid rgba(94,234,212,.25);backdrop-filter:blur(8px)}
.ss-collapse{width:34px;height:34px;border-radius:10px;border:1px solid rgba(94,234,212,.25);background:rgba(5,22,30,.6);color:#5eead4;cursor:pointer;backdrop-filter:blur(8px)}
.ss-left{position:absolute;top:66px;left:16px;bottom:64px;width:300px;max-width:78vw;z-index:15;display:flex;flex-direction:column;gap:12px;background:rgba(7,26,34,.72);border:1px solid rgba(94,234,212,.16);border-radius:16px;padding:14px;backdrop-filter:blur(14px);box-shadow:0 24px 60px -30px rgba(0,0,0,.8)}
.ss-search input{width:100%;background:rgba(255,255,255,.05);border:1px solid rgba(94,234,212,.18);border-radius:10px;padding:10px 12px;color:#e6f6f4;outline:none;font-size:.92rem}
.ss-search input::placeholder{color:#7fa7a3}
.ss-nav{display:flex;flex-wrap:wrap;gap:6px}
.ss-nav a{font-size:.8rem;color:#bfeee6;text-decoration:none;background:rgba(255,255,255,.05);padding:6px 10px;border-radius:999px;border:1px solid rgba(94,234,212,.14)}
.ss-nav a:hover{background:rgba(94,234,212,.14)}
.ss-list-head{font-size:.72rem;text-transform:uppercase;letter-spacing:.08em;color:#7fa7a3;padding:2px 2px 0}
.ss-country-list{list-style:none;margin:0;padding:0;overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:2px}
.ss-country-row{display:flex;align-items:center;gap:10px;width:100%;background:transparent;border:0;color:#d7efeb;padding:8px 10px;border-radius:10px;cursor:pointer;text-align:left;font-size:.9rem}
.ss-country-row:hover{background:rgba(94,234,212,.1)}
.ss-country-row.is-active{background:rgba(94,234,212,.18);color:#fff}
.ss-cl-flag{font-size:1.05rem}
.ss-cl-name{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ss-cl-count{font-size:.72rem;color:#5eead4;background:rgba(94,234,212,.12);padding:2px 7px;border-radius:999px}
.ss-right{position:absolute;top:66px;right:16px;z-index:15;display:flex;flex-direction:column;gap:6px;background:rgba(7,26,34,.72);border:1px solid rgba(94,234,212,.16);border-radius:16px;padding:12px;backdrop-filter:blur(14px);width:168px}
.ss-right-title{font-size:.72rem;text-transform:uppercase;letter-spacing:.08em;color:#7fa7a3;margin-bottom:2px}
.ss-filter{text-align:left;background:rgba(255,255,255,.04);border:1px solid rgba(94,234,212,.12);color:#cdeee8;padding:8px 10px;border-radius:9px;cursor:pointer;font-size:.82rem}
.ss-filter:hover{background:rgba(94,234,212,.1)}
.ss-filter.is-active{background:rgba(94,234,212,.2);color:#fff;border-color:rgba(94,234,212,.4)}
.ss-country-panel{position:absolute;top:66px;right:200px;width:320px;max-width:84vw;z-index:16;background:rgba(7,26,34,.86);border:1px solid rgba(94,234,212,.2);border-radius:16px;padding:16px;backdrop-filter:blur(16px);box-shadow:0 24px 60px -24px rgba(0,0,0,.85);max-height:calc(100vh - 150px);overflow-y:auto}
.ss-back{background:transparent;border:0;color:#5eead4;cursor:pointer;font-size:.85rem;padding:0 0 10px}
.ss-cp-head{display:flex;gap:12px;align-items:center}
.ss-cp-flag{font-size:2rem}
.ss-cp-head h2{margin:0;font-size:1.2rem;font-family:var(--font-display,system-ui);color:#fff}
.ss-cp-head p{margin:2px 0 0;font-size:.82rem;color:#9ec9c2}
.ss-cp-actions{margin:12px 0}
.ss-cp-actions a{color:#5eead4;text-decoration:none;font-size:.88rem;font-weight:600}
.ss-cp-list{display:flex;flex-direction:column;gap:8px}
.ss-emp{background:rgba(255,255,255,.04);border:1px solid rgba(94,234,212,.1);border-radius:10px;padding:10px}
.ss-emp-name{font-size:.9rem;font-weight:600;color:#eafaf7}
.ss-emp-meta{font-size:.75rem;color:#9ec9c2;margin-top:2px;text-transform:capitalize}
.ss-emp-link{font-size:.78rem;color:#5eead4;text-decoration:none;display:inline-block;margin-top:6px}
.ss-muted{color:#9ec9c2;font-size:.85rem}
.ss-muted a{color:#5eead4}
.ss-bottom{position:absolute;left:16px;right:16px;bottom:14px;z-index:14;display:flex;flex-wrap:wrap;gap:20px;align-items:center;background:rgba(7,26,34,.7);border:1px solid rgba(94,234,212,.14);border-radius:14px;padding:10px 18px;backdrop-filter:blur(12px);font-size:.82rem;color:#bfeee6}
.ss-bottom strong{color:#5eead4;font-size:1rem}
.ss-bottom-note{margin-left:auto;color:#7fa7a3;font-size:.76rem}
.ss-rating{display:inline-flex;align-items:center;gap:6px;color:#F5B301;font-weight:700;text-decoration:none;background:rgba(245,179,1,.12);border:1px solid rgba(245,179,1,.32);padding:5px 12px;border-radius:999px;font-size:.82rem}
.ss-rating:hover{background:rgba(245,179,1,.22)}
.ss-marker{display:flex;align-items:center;gap:4px;cursor:pointer;transition:opacity .3s,transform .2s;transform-origin:center}
.ss-marker:hover{transform:scale(1.12)}
.ss-marker-flag{font-size:1.1rem;filter:drop-shadow(0 1px 2px rgba(0,0,0,.6))}
.ss-marker-count{font-size:.68rem;font-weight:700;color:#05161e;background:#5eead4;padding:1px 6px;border-radius:999px;box-shadow:0 2px 8px rgba(0,0,0,.4)}
.ss-marker-empty{opacity:.55}
.ss-marker-empty .ss-marker-flag{font-size:.9rem}
.ss-flagonly .ss-marker-count{display:none}
.ss-prov-label{font-size:.66rem;color:#bdeee7;background:rgba(5,22,30,.55);padding:1px 6px;border-radius:6px;border:1px solid rgba(94,234,212,.18);white-space:nowrap;pointer-events:none}
.maplibregl-ctrl-group{background:rgba(7,26,34,.8)!important;border:1px solid rgba(94,234,212,.2)!important}
.maplibregl-ctrl-group button+button{border-top:1px solid rgba(94,234,212,.15)!important}
@media (max-width:760px){
  .ss-left{top:62px;width:84vw;bottom:auto;max-height:46vh}
  .ss-right{top:auto;bottom:70px;right:12px;flex-direction:row;flex-wrap:wrap;width:auto;max-width:76vw}
  .ss-country-panel{right:12px;left:12px;width:auto;top:auto;bottom:70px;max-height:50vh}
  .ss-bottom{font-size:.72rem;gap:10px}
  .ss-bottom-note{display:none}
  .ss-marker-flag{font-size:.95rem}
  .ss-marker-count{font-size:.6rem;padding:1px 5px}
}
`;
