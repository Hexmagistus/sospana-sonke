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
import HolidayTicker from "@/components/HolidayTicker";
import worldObs from "@/data/worldObservances.json";

type WObs = { date: string; name: string; emoji: string; blurb: string };
const W_OBS: WObs[] = (worldObs as { observances: WObs[] }).observances || [];
function todayObservances(): WObs[] {
  const d = new Date();
  const k = `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return W_OBS.filter((o) => o.date === k);
}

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

// Map an explorer category chip to the right /companies filter. Only the four
// real backend groups (universities, colleges, hospitals, ngos, government) may
// be sent as `group`; SOE and listed/private are source_type filters instead.
// Sending an unknown group returns 422, which is why those chips showed zero.
function applyCategory(params: URLSearchParams, category: string) {
  if (!category) return;
  switch (category) {
    case "government": params.set("group", "government"); break;
    case "university": params.set("group", "universities"); break;
    case "college": params.set("group", "colleges"); break;
    case "soe": params.set("source_type", "SOE"); break;
    case "jse": params.set("source_type", "JSE,PRIVATE"); break;
    default: params.set("group", category);
  }
}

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

// One collapsible country row in the mobile directory. Employers load lazily on
// first open (or come pre-loaded in group mode).
function CountryNode({ c, api, category, preEmployers }: { c: { name: string; count: number; flag: string }; api: string; category: string; preEmployers?: Employer[] }) {
  const [open, setOpen] = useState(false);
  const [emp, setEmp] = useState<Employer[] | null>(preEmployers ?? null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [done, setDone] = useState<boolean>(!!preEmployers);

  const load = useCallback(async () => {
    if (preEmployers) { setEmp(preEmployers); setDone(true); return; }
    if (!api) { setEmp([]); setDone(true); return; }
    setLoading(true);
    try {
      const params = new URLSearchParams({ country: c.name, limit: "60" });
      applyCategory(params, category);
      const res = await fetch(`${api}/companies?${params.toString()}`, { headers: { Accept: "application/json" } });
      const data = res.ok ? await res.json() : [];
      const rows: Employer[] = Array.isArray(data) ? data : data.companies || data.items || [];
      setEmp(rows);
      setDone(rows.length < 60);
    } catch {
      setEmp([]);
      setDone(true);
    } finally {
      setLoading(false);
    }
  }, [api, c.name, category, preEmployers]);

  // Load the next batch of employers and append them to the list, so "View all"
  // keeps the same card layout instead of jumping to a differently-styled page.
  const loadMore = useCallback(async () => {
    if (!api || !emp || loadingMore || done) return;
    setLoadingMore(true);
    try {
      const params = new URLSearchParams({ country: c.name, limit: "60", offset: String(emp.length) });
      applyCategory(params, category);
      const res = await fetch(`${api}/companies?${params.toString()}`, { headers: { Accept: "application/json" } });
      const data = res.ok ? await res.json() : [];
      const rows: Employer[] = Array.isArray(data) ? data : data.companies || data.items || [];
      setEmp((prev) => [...(prev || []), ...rows]);
      setDone(rows.length < 60);
    } catch {
      setDone(true);
    } finally {
      setLoadingMore(false);
    }
  }, [api, c.name, category, emp, loadingMore, done]);

  useEffect(() => { if (open) { setEmp(null); setDone(false); load(); } }, [category]); // eslint-disable-line react-hooks/exhaustive-deps

  const openTotal = emp ? emp.reduce((s, e) => s + (e.open_vacancies || 0), 0) : 0;

  return (
    <details className="ssm-node" onToggle={(e) => { const o = (e.currentTarget as HTMLDetailsElement).open; setOpen(o); if (o && emp === null && !loading) load(); }}>
      <summary className="ssm-sum">
        <span className="ssm-flag">{c.flag}</span>
        <span className="ssm-name">{c.name}</span>
        {c.count > 0 && <span className="ssm-count">{c.count}</span>}
        <span className="ssm-caret">▸</span>
      </summary>
      <div className="ssm-kids">
        {loading && <div className="ssm-muted">Loading employers…</div>}
        {!loading && emp && emp.length === 0 && (
          <a className="ssm-muted" href={`/employers?country=${encodeURIComponent(c.name)}`}>Open the directory →</a>
        )}
        {!loading && emp && emp.map((e) => (
          <div key={e.company_name} className="ssm-emp">
            <span className="ssm-emp-name">{e.company_name}</span>
            <span className="ssm-emp-meta">{e.source_type}</span>
            {typeof e.open_vacancies === "number" && e.open_vacancies > 0 && <span className="ssm-emp-open">{e.open_vacancies} open</span>}
            {e.careers_url && <a className="ssm-emp-link" href={e.careers_url} target="_blank" rel="noreferrer">Careers →</a>}
          </div>
        ))}
        {!loading && emp && emp.length > 0 && !done && (
          <button
            type="button"
            className="ssm-all"
            onClick={loadMore}
            disabled={loadingMore}
            style={{ background: "none", border: "none", padding: 0, font: "inherit", textAlign: "left", cursor: loadingMore ? "default" : "pointer", width: "100%" }}
          >
            {loadingMore
              ? "Loading more…"
              : `View all employers in ${c.name}${openTotal > 0 ? ` — ${openTotal} open so far` : ""} ↓`}
          </button>
        )}
        {!loading && emp && emp.length > 0 && done && emp.length > 12 && (
          <div className="ssm-muted">All {emp.length} employers shown{openTotal > 0 ? ` · ${openTotal} open` : ""}</div>
        )}
      </div>
    </details>
  );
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
  const [loadingMoreEmp, setLoadingMoreEmp] = useState(false);
  const [empDone, setEmpDone] = useState(false);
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

  // Phones get a clean collapsible country directory by default — the world map
  // is an unreadable mass of pins on a small screen. A button opens the full
  // interactive map (with provinces) for anyone who wants it, so nothing is lost.
  const [mounted, setMounted] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [mobileMapOpen, setMobileMapOpen] = useState(false);
  useEffect(() => {
    setMounted(true);
    const mq = window.matchMedia("(max-width: 760px)");
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener?.("change", update);
    return () => mq.removeEventListener?.("change", update);
  }, []);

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
    if (group) { setEmployers((employersByCountry && employersByCountry[name]) || []); setEmpDone(true); setLoadingEmp(false); return; }
    if (!API) { setEmployers(null); setEmpDone(true); return; }
    setLoadingEmp(true);
    setEmployers(null);
    setEmpDone(false);
    try {
      const params = new URLSearchParams({ country: name, limit: "60" });
      applyCategory(params, cat);
      const res = await fetch(`${API}/companies?${params.toString()}`, { headers: { Accept: "application/json" } });
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      const rows: Employer[] = Array.isArray(data) ? data : data.companies || data.items || [];
      setEmployers(rows);
      setEmpDone(rows.length < 60);
    } catch {
      setEmployers([]);
      setEmpDone(true);
    } finally {
      setLoadingEmp(false);
    }
  }, [group, employersByCountry]);

  // Append the next batch of employers to the desktop country panel inline,
  // keeping the same card layout instead of linking out to /employers.
  const loadMoreEmployers = useCallback(async () => {
    if (!API || !selected || !employers || loadingMoreEmp || empDone) return;
    setLoadingMoreEmp(true);
    try {
      const params = new URLSearchParams({ country: selected, limit: "60", offset: String(employers.length) });
      applyCategory(params, category);
      const res = await fetch(`${API}/companies?${params.toString()}`, { headers: { Accept: "application/json" } });
      const data = res.ok ? await res.json() : [];
      const rows: Employer[] = Array.isArray(data) ? data : data.companies || data.items || [];
      setEmployers((prev) => [...(prev || []), ...rows]);
      setEmpDone(rows.length < 60);
    } catch {
      setEmpDone(true);
    } finally {
      setLoadingMoreEmp(false);
    }
  }, [selected, employers, category, loadingMoreEmp, empDone]);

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
    if (isMobile && !mobileMapOpen) return; // phones default to the directory, not the map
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
  }, [mounted, isMobile, mobileMapOpen, groupReady]); // eslint-disable-line react-hooks/exhaustive-deps

  const selFlag = selected ? flag(selected) : "";
  const selCount = selected ? effectiveCounts[selected] || 0 : 0;

  // ---- MOBILE: clean collapsible directory (the map is one tap away) ----
  if (mounted && isMobile && !mobileMapOpen) {
    return (
      <div className="ssm">
        <div className="ssm-hero">
          <div className="ssm-brand">◆ Sospana Sonke</div>
          <div className="ssm-tag">{groupMeta ? groupMeta.title : "Research · Opportunity · Impact"}</div>
          <div className="ssm-metrics">
            <span><strong>{totals.employers.toLocaleString()}</strong> {groupMeta ? groupMeta.noun : "employers"}</span>
            <span><strong>{totals.countries}</strong> countries</span>
            {!group && <span><strong>6</strong> continents</span>}
            {reviewSummary && reviewSummary.count > 0 ? (
              <a className="ssm-rate" href="/reviews">★ {reviewSummary.average.toFixed(1)} · {reviewSummary.count} review{reviewSummary.count === 1 ? "" : "s"}</a>
            ) : (
              <a className="ssm-rate" href="/reviews">★ Rate us</a>
            )}
          </div>
        </div>

        {todayObservances().length > 0 && (
          <a className="ssm-todaybar" href="/holidays">
            <span className="ssm-today-tag">Today</span>
            <span className="ssm-today-name">{todayObservances()[0].emoji} {todayObservances().map((o) => o.name).join(" · ")}</span>
            <span className="ssm-today-go">→</span>
          </a>
        )}

        <button className="ssm-mapbtn" onClick={() => { setLeftOpen(false); setMobileMapOpen(true); }}>🗺️ Open the interactive map</button>

        <nav className="ssm-links">
          <a href="/employers">Employers</a>
          <a href="/opportunities-today">Vacancies</a>
          <a href="/holidays">Holidays</a>
        </nav>

        <input
          className="ssm-searchbox"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search countries…"
          aria-label="Search countries"
        />

        {!group && (
          <div className="ssm-chips">
            {CATEGORIES.map((cat) => (
              <button key={cat.id || "all"} className={"ssm-chip" + (category === cat.id ? " on" : "")} onClick={() => setCategory(cat.id)}>{cat.label}</button>
            ))}
          </div>
        )}

        <div className="ssm-listhead">Countries ({filteredList.length})</div>
        <div className="ssm-tree">
          {group && !groupReady && <div className="ssm-muted">Loading {groupMeta?.noun || "employers"}…</div>}
          {groupReady && filteredList.map((c) => (
            <CountryNode key={c.name} c={c} api={API} category={category} preEmployers={group ? (employersByCountry?.[c.name] || []) : undefined} />
          ))}
          {groupReady && filteredList.length === 0 && <div className="ssm-muted">No countries match “{search}”.</div>}
        </div>

        <div className="ssm-foot">Free · verified against official careers pages.</div>

        <style>{CSS}</style>
      </div>
    );
  }

  return (
    <div className="ss-explore">
      <div ref={mapEl} className="ss-map-canvas" aria-label="Interactive map of the world" />
      {isMobile && mobileMapOpen && (
        <button className="ss-mobile-back" onClick={() => setMobileMapOpen(false)}>‹ List</button>
      )}
      {!ready && <div className="ss-loading">{group ? `Loading ${groupMeta?.noun || "employers"}…` : "Loading the world map…"}</div>}
      {!group && <HolidayTicker />}

      {/* top-left brand + collapse (hidden on mobile where the Back pill sits) */}
      <div className="ss-brand" style={isMobile && mobileMapOpen ? { display: "none" } : undefined}>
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
            <span className="ss-muted">
              Showing {employers ? employers.length : 0}{!category ? ` of ${selCount}` : ""} employers
              {employers && employers.reduce((s, e) => s + (e.open_vacancies || 0), 0) > 0
                ? ` — ${employers.reduce((s, e) => s + (e.open_vacancies || 0), 0)} open so far`
                : ""}
            </span>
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
            {!loadingEmp && employers && employers.length > 0 && !empDone && (
              <button type="button" className="ss-loadmore" onClick={loadMoreEmployers} disabled={loadingMoreEmp}>
                {loadingMoreEmp ? "Loading more…" : "Load more employers ↓"}
              </button>
            )}
            {!loadingEmp && employers && employers.length > 0 && empDone && employers.length > 60 && (
              <div className="ss-muted">All {employers.length} employers shown</div>
            )}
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
.ss-loadmore{margin-top:10px;width:100%;padding:10px;background:rgba(94,234,212,.08);border:1px solid rgba(94,234,212,.35);border-radius:8px;color:#5eead4;font-size:.85rem;font-weight:600;cursor:pointer}
.ss-loadmore:hover{background:rgba(94,234,212,.16)}
.ss-loadmore:disabled{opacity:.6;cursor:default}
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
.ssm-todaybar{display:flex;align-items:center;gap:9px;margin-top:12px;background:linear-gradient(90deg,rgba(245,179,1,.16),rgba(94,234,212,.1));border:1px solid rgba(245,179,1,.4);border-radius:12px;padding:10px 12px;text-decoration:none;color:#eafaf7}
.ssm-today-tag{flex:0 0 auto;font-size:.6rem;text-transform:uppercase;letter-spacing:.1em;font-weight:800;color:#05161e;background:#F5B301;padding:2px 8px;border-radius:999px}
.ssm-today-name{flex:1;font-size:.86rem;font-weight:600}
.ssm-today-go{color:#F5B301}
.ssm-mapbtn{display:block;width:100%;margin:12px 0 2px;background:linear-gradient(90deg,rgba(94,234,212,.2),rgba(45,212,191,.1));border:1px solid rgba(94,234,212,.4);color:#eafaf7;padding:13px 14px;border-radius:12px;font-size:.95rem;font-weight:600;cursor:pointer}
.ssm-mapbtn:active{opacity:.85}
.ss-mobile-back{position:absolute;top:16px;left:16px;z-index:25;background:rgba(5,22,30,.82);border:1px solid rgba(94,234,212,.32);color:#5eead4;border-radius:999px;padding:9px 16px;font-size:.9rem;font-weight:600;cursor:pointer;backdrop-filter:blur(8px)}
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
