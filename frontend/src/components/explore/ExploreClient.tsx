"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import worldCountries from "@/data/world-countries.json";
import centroids from "@/data/world-centroids.json";
import snapshot from "@/data/directory-snapshot.json";
import { COUNTRY_FLAGS } from "@/lib/countryFlags";
import { fetchGroupRows, groupByName } from "@/lib/explorer/categoryGroups";
import { api } from "@/lib/api";
import type { Company } from "@/lib/types";
import oppData from "@/data/opportunitiesToday.json";
import manualVac from "@/data/manualVacancies.json";
import { PROVINCES, provinceOf } from "@/lib/province";

// Open roles by province, for the "click a province to see what's in it" panel.
// Province is derived from each role's free-text location (South Africa only;
// provinceOf returns null elsewhere, so other countries fall back to empty).
type ProvPost = { employer: string; title: string; location: string | null; closingDate?: string | null; url?: string; category?: string };
const PROV_NAME_TO_CODE: Record<string, string> = Object.fromEntries(PROVINCES.map((p) => [p.name, p.code]));
const ALL_PROV_POSTS: ProvPost[] = [
  ...(((oppData as { posts?: ProvPost[] }).posts) || []),
  ...(((manualVac as { posts?: ProvPost[] }).posts) || []),
];
function rolesInProvince(provinceName: string): ProvPost[] {
  const code = PROV_NAME_TO_CODE[provinceName];
  if (!code) return [];
  const today = new Date().toISOString().slice(0, 10);
  return ALL_PROV_POSTS.filter((p) => provinceOf(p.location) === code && (!p.closingDate || p.closingDate >= today));
}

export type GroupName = "universities" | "colleges" | "hospitals" | "ngos" | "government";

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

export default function ExploreClient({ group }: { group?: GroupName } = {}) {
  const groupMeta = group ? groupByName(group) : null;
  const mapEl = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);
  const provMarkersRef = useRef<any[]>([]);
  const provinceCacheRef = useRef<any>(null);
  const provCentroidsRef = useRef<Record<string, Record<string, LngLat>> | null>(null);
  const hoverId = useRef<string | number | null>(null);

  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedProvince, setSelectedProvince] = useState<{ name: string; roles: ProvPost[] } | null>(null);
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

  // Render the map only after hydration (phones use the same desktop map view,
  // so there is no separate mobile branch — nothing is withheld on mobile).
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  // Group mode (/government, /universities, …): fetch that group's employers
  // once and derive country counts + per-country employer lists from them, so
  // the same map/directory shows figures filtered to the group. The homepage
  // (no group) keeps using the fast static snapshot counts.
  const [groupRows, setGroupRows] = useState<Company[] | null>(null);
  useEffect(() => {
    if (!group) return;
    let cancelled = false;
    fetchGroupRows(group, (p) => api.get<Company[]>(p))
      .then((rows) => { if (!cancelled) setGroupRows(rows); })
      .catch(() => { if (!cancelled) setGroupRows([]); });
    return () => { cancelled = true; };
  }, [group]);
  const groupReady = !group || groupRows !== null;

  const effectiveCounts = useMemo(() => {
    if (!group) return COUNTS;
    const c: Record<string, number> = {};
    for (const r of groupRows || []) {
      const n = (r.country || "").trim();
      if (n) c[n] = (c[n] || 0) + 1;
    }
    return c;
  }, [group, groupRows]);

  const employersByCountry = useMemo(() => {
    if (!group) return null;
    const m: Record<string, Employer[]> = {};
    for (const r of groupRows || []) {
      const n = (r.country || "").trim();
      if (!n) continue;
      (m[n] ||= []).push({
        company_name: r.company_name,
        source_type: r.source_type,
        country: n,
        careers_url: r.careers_url ?? null,
        open_vacancies: (r as { open_vacancies?: number }).open_vacancies,
      });
    }
    return m;
  }, [group, groupRows]);

  const countryList = useMemo(() => {
    return Object.keys(effectiveCounts)
      .filter((n) => CENTROIDS[n])
      .map((n) => ({ name: n, count: effectiveCounts[n] || 0, flag: flag(n) }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [effectiveCounts]);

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
    // Group mode already holds every employer in memory — no round-trip.
    if (group) { setEmployers((employersByCountry && employersByCountry[name]) || []); setLoadingEmp(false); return; }
    if (!API) { setEmployers(null); return; }
    setLoadingEmp(true);
    setEmployers(null);
    try {
      const params = new URLSearchParams({ country: name, limit: "60" });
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
  }, [group, employersByCountry]);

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
        const n = rolesInProvince(prov).length;
        const el = document.createElement("div");
        el.className = "ss-prov-label" + (n > 0 ? " has-roles" : "");
        el.innerHTML = n > 0 ? `${prov} <b>${n}</b>` : prov;
        el.title = n > 0 ? `${prov}: ${n} open role${n === 1 ? "" : "s"}` : prov;
        el.addEventListener("click", (ev) => { ev.stopPropagation(); openProvince(prov, name); });
        const mk = new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat(ll as LngLat).addTo(map);
        provMarkersRef.current.push(mk);
      }
    } catch {
      /* provinces are a progressive enhancement */
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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

  // Click a province → show the open roles located in it.
  const openProvince = useCallback((provinceName: string, country: string) => {
    setSelectedProvince({ name: provinceName, roles: rolesInProvince(provinceName) });
    const map = mapRef.current;
    const cen = (provCentroidsRef.current || {})[country]?.[provinceName] as LngLat | undefined;
    if (map && cen) map.flyTo({ center: cen, zoom: 5.4, speed: 0.8, essential: true });
  }, []);

  const selectCountry = useCallback((name: string) => {
    const map = mapRef.current;
    setSelected(name);
    setSelectedProvince(null);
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
    setSelectedProvince(null);
    setEmployers(null);
    clearProvinces();
    markersRef.current.forEach((m) => { m.getElement().style.opacity = "1"; m.getElement().style.pointerEvents = "auto"; });
    if (map) map.flyTo({ center: [12, 20], zoom: 1.5, speed: 0.9, essential: true });
  }, [clearProvinces]);

  useEffect(() => {
    if (selected) loadEmployers(selected, category);
  }, [category]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- init map (desktop/tablet only) ----
  useEffect(() => {
    if (!mounted) return; // run after hydration
    if (!groupReady) return; // in group mode, wait for the group's counts to load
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
          // If a province is drawn under the click, open it; else select the country.
          const prov = map.queryRenderedFeatures(e.point, { layers: ["province-fill"] });
          if (prov.length) {
            const pr = prov[0].properties?.province;
            const ctry = prov[0].properties?.country;
            if (pr && ctry) { openProvince(pr, ctry); return; }
          }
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
        // so (a) show only the biggest-employer countries and (b) drop the count
        // badges to a bare flag — the badges are what overlap in dense regions like
        // Europe. Everything is revealed again as you zoom in; desktop is untouched.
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
  }, [mounted, groupReady]); // eslint-disable-line react-hooks/exhaustive-deps

  const selFlag = selected ? flag(selected) : "";
  const selCount = selected ? effectiveCounts[selected] || 0 : 0;

  return (
    <div className="ss-explore">
      <div ref={mapEl} className="ss-map-canvas" aria-label="Interactive map of the world" />
      {!ready && <div className="ss-loading">{group ? `Loading ${groupMeta?.noun || "employers"}…` : "Loading the world map…"}</div>}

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

      {/* RIGHT floating filters (homepage only; group pages are already filtered) */}
      {!group && (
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
      )}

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
            <a href={`/employers?country=${encodeURIComponent(selected)}`}>
              View all employers
              {employers && employers.reduce((s, e) => s + (e.open_vacancies || 0), 0) > 0
                ? ` — ${employers.reduce((s, e) => s + (e.open_vacancies || 0), 0)} open`
                : ""} →
            </a>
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

      {/* PROVINCE roles panel */}
      {selectedProvince && (
        <section className="ss-prov-panel">
          <button className="ss-back" onClick={() => setSelectedProvince(null)}>‹ Back{selected ? ` to ${selected}` : ""}</button>
          <div className="ss-cp-head">
            <span className="ss-cp-flag">📍</span>
            <div>
              <h2>{selectedProvince.name}</h2>
              <p>{selectedProvince.roles.length} open role{selectedProvince.roles.length === 1 ? "" : "s"} here</p>
            </div>
          </div>
          <div className="ss-cp-list">
            {selectedProvince.roles.length === 0 && (
              <div className="ss-muted">No open roles mapped to this province yet. <a href="/opportunities-today">See all opportunities →</a></div>
            )}
            {selectedProvince.roles.slice(0, 60).map((r, i) => (
              <div key={`${r.employer}-${r.title}-${i}`} className="ss-emp">
                <div className="ss-emp-name">{r.title}</div>
                <div className="ss-emp-meta">
                  <span>{r.employer}</span>
                  {r.location ? <span>· {r.location}</span> : null}
                </div>
                {r.url && <a className="ss-emp-link" href={r.url} target="_blank" rel="noreferrer">View &amp; apply →</a>}
              </div>
            ))}
            {selectedProvince.roles.length > 60 && (
              <a className="ss-emp-link" href="/opportunities-today">+{selectedProvince.roles.length - 60} more on Opportunities today →</a>
            )}
          </div>
        </section>
      )}

      {/* BOTTOM stats bar */}
      <div className="ss-bottom">
        {groupMeta && <div className="ss-bottom-group"><strong>{groupMeta.title}</strong></div>}
        <div><strong>{totals.employers.toLocaleString()}</strong> {groupMeta ? groupMeta.noun : "employers tracked"}</div>
        <div><strong>{totals.countries}</strong> countries</div>
        {!group && <div><strong>6</strong> continents</div>}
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
.ss-bottom-group{color:#eafaf7}
.ss-bottom-group strong{color:#eafaf7;font-size:.92rem;text-transform:none}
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
.ss-prov-label{font-size:.66rem;color:#bdeee7;background:rgba(5,22,30,.55);padding:1px 6px;border-radius:6px;border:1px solid rgba(94,234,212,.18);white-space:nowrap;pointer-events:auto;cursor:pointer;transition:background .15s,transform .15s}
.ss-prov-label:hover{background:rgba(94,234,212,.22);color:#fff;transform:scale(1.06)}
.ss-prov-label.has-roles{color:#eafaf7;border-color:rgba(94,234,212,.4)}
.ss-prov-label b{color:#05161e;background:#5eead4;border-radius:999px;padding:0 5px;margin-left:3px;font-size:.6rem}
.ss-prov-panel{position:absolute;top:66px;left:332px;width:340px;max-width:40vw;z-index:17;background:rgba(7,26,34,.92);border:1px solid rgba(94,234,212,.28);border-radius:16px;padding:16px;backdrop-filter:blur(16px);box-shadow:0 24px 60px -24px rgba(0,0,0,.85);max-height:calc(100vh - 150px);overflow-y:auto}
.maplibregl-ctrl-group{background:rgba(7,26,34,.8)!important;border:1px solid rgba(94,234,212,.2)!important}
.maplibregl-ctrl-group button+button{border-top:1px solid rgba(94,234,212,.15)!important}
@media (max-width:760px){
  .ss-left{top:62px;width:84vw;bottom:auto;max-height:46vh}
  .ss-right{top:auto;bottom:70px;right:12px;flex-direction:row;flex-wrap:wrap;width:auto;max-width:76vw}
  .ss-country-panel{right:12px;left:12px;width:auto;top:auto;bottom:70px;max-height:50vh}
  .ss-prov-panel{right:12px;left:12px;width:auto;max-width:none;top:auto;bottom:70px;max-height:56vh}
  .ss-bottom{font-size:.72rem;gap:10px}
  .ss-bottom-note{display:none}
  .ss-marker-flag{font-size:.95rem}
  .ss-marker-count{font-size:.6rem;padding:1px 5px}
}

/* ---- MOBILE directory (clean collapsible tree, no map) ---- */
.ssm{background:#05161e;color:#e6f6f4;min-height:100vh;padding:16px 14px 48px;font-family:var(--font-text,system-ui,sans-serif);-webkit-tap-highlight-color:transparent}
.ssm-hero{padding:4px 2px 10px}
.ssm-brand{font-family:var(--font-display,system-ui);font-weight:700;color:#5eead4;font-size:1.35rem;line-height:1.1}
.ssm-tag{font-size:.72rem;letter-spacing:.14em;text-transform:uppercase;color:#7fa7a3;margin-top:4px}
.ssm-metrics{display:flex;flex-wrap:wrap;gap:8px 14px;margin-top:12px;font-size:.8rem;color:#bfeee6;align-items:center}
.ssm-metrics strong{color:#5eead4;font-size:.95rem}
.ssm-rate{color:#F5B301;font-weight:700;text-decoration:none;background:rgba(245,179,1,.12);border:1px solid rgba(245,179,1,.3);padding:3px 11px;border-radius:999px;font-size:.78rem}
.ssm-links{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0}
.ssm-links a{font-size:.8rem;color:#bfeee6;text-decoration:none;background:rgba(255,255,255,.05);padding:8px 13px;border-radius:999px;border:1px solid rgba(94,234,212,.14)}
.ssm-searchbox{width:100%;background:rgba(255,255,255,.05);border:1px solid rgba(94,234,212,.2);border-radius:12px;padding:13px 14px;color:#e6f6f4;outline:none;font-size:1rem;-webkit-appearance:none}
.ssm-searchbox::placeholder{color:#7fa7a3}
.ssm-chips{display:flex;gap:6px;overflow-x:auto;padding:12px 2px;margin:0 -2px;-webkit-overflow-scrolling:touch;scrollbar-width:none}
.ssm-chips::-webkit-scrollbar{display:none}
.ssm-chip{flex:0 0 auto;background:rgba(255,255,255,.04);border:1px solid rgba(94,234,212,.12);color:#cdeee8;padding:8px 13px;border-radius:999px;font-size:.8rem;white-space:nowrap}
.ssm-chip.on{background:rgba(94,234,212,.2);color:#fff;border-color:rgba(94,234,212,.4)}
.ssm-listhead{font-size:.72rem;text-transform:uppercase;letter-spacing:.08em;color:#7fa7a3;margin:8px 2px 10px}
.ssm-tree{display:flex;flex-direction:column;gap:7px}
.ssm-node{background:rgba(7,26,34,.6);border:1px solid rgba(94,234,212,.12);border-radius:12px;overflow:hidden}
.ssm-node[open]{border-color:rgba(94,234,212,.3);background:rgba(7,26,34,.8)}
.ssm-sum{display:flex;align-items:center;gap:11px;padding:14px;cursor:pointer;list-style:none;font-size:.98rem}
.ssm-sum::-webkit-details-marker{display:none}
.ssm-flag{font-size:1.2rem}
.ssm-name{flex:1}
.ssm-count{font-size:.74rem;color:#5eead4;background:rgba(94,234,212,.12);padding:2px 9px;border-radius:999px}
.ssm-caret{color:#5eead4;transition:transform .2s;font-size:.78rem}
.ssm-node[open] .ssm-caret{transform:rotate(90deg)}
.ssm-kids{padding:0 12px 12px;display:flex;flex-direction:column;gap:7px}
.ssm-emp{display:flex;flex-wrap:wrap;align-items:center;gap:5px 10px;background:rgba(255,255,255,.03);border:1px solid rgba(94,234,212,.08);border-radius:10px;padding:10px 12px}
.ssm-emp-name{font-size:.88rem;font-weight:600;color:#eafaf7;flex:1 1 100%}
.ssm-emp-meta{font-size:.72rem;color:#9ec9c2;text-transform:capitalize}
.ssm-emp-open{font-size:.72rem;color:#05161e;background:#5eead4;font-weight:700;padding:1px 8px;border-radius:999px}
.ssm-emp-link{font-size:.76rem;color:#5eead4;text-decoration:none;margin-left:auto}
.ssm-all{font-size:.82rem;color:#5eead4;text-decoration:none;font-weight:600;padding:5px 2px}
.ssm-muted{color:#9ec9c2;font-size:.84rem;text-decoration:none;display:inline-block}
.ssm-foot{margin-top:22px;font-size:.74rem;color:#6f9893;text-align:center;line-height:1.6}
`;
