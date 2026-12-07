"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { api } from "@/lib/api";
import NotificationBell from "@/components/NotificationBell";
import HeaderCompanySelect from "@/components/HeaderCompanySelect";
import { isExplorerPath, OPEN_MENU_EVENT } from "@/lib/explorer/explorerPaths";
import { publicCountries } from "@/lib/countryPageData";

/** Countries the site covers; South Africa has its own careers page. */
const COUNTRIES = publicCountries().map((c) => ({
  href: c.slug === "south-africa" ? "/sa-careers" : `/countries/${c.slug}`,
  name: c.name,
  flag: c.flag,
}));

// Account pages only; the public header row lists countries instead.
const LINKS = [
  { href: "/launchpad", label: "Launchpad" },
  { href: "/explore", label: "Explore Africa" },
  { href: "/reviews", label: "Reviews" },
  { href: "/security", label: "Security" },
];

const ACCOUNT_ONLY = new Set(["/security"]);


export default function Nav() {
  const { user } = useAuth();
  const pathname = usePathname();
  const [unread, setUnread] = useState(0);
  const [unreadMsgs, setUnreadMsgs] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  // Desktop drawer for the explorer pages, which have no top bar from `lg` up.
  const [drawerOpen, setDrawerOpen] = useState(false);
  const explorer = isExplorerPath(pathname);

  // Keep the Notifications link's badge current: poll while logged in, and
  // refresh immediately whenever the notifications page marks something read
  // (it dispatches this event) or the user navigates between pages.
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    async function refresh() {
      try {
        const res = await api.get<{ unread: number }>("/notifications/unread-count");
        if (!cancelled) setUnread(res.unread);
      } catch {
        // a missed poll shouldn't disrupt navigation
      }
    }
    async function refreshMsgs() {
      try {
        const res = await api.get<{ unread: number }>("/messages/unread-count");
        if (!cancelled) setUnreadMsgs(res.unread);
      } catch {
        // a missed poll shouldn't disrupt navigation
      }
    }
    refresh();
    refreshMsgs();
    const id = setInterval(() => { refresh(); refreshMsgs(); }, 30000);
    window.addEventListener("notifications:changed", refresh);
    window.addEventListener("messages:changed", refreshMsgs);
    return () => {
      cancelled = true;
      clearInterval(id);
      window.removeEventListener("notifications:changed", refresh);
      window.removeEventListener("messages:changed", refreshMsgs);
    };
  }, [user, pathname]);

  // Close the mobile menu on every navigation so it doesn't stay open
  // when the user taps a link and lands on the new page.
  useEffect(() => {
    setMenuOpen(false);
    setDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!explorer) return;
    const open = () => setDrawerOpen(true);
    window.addEventListener(OPEN_MENU_EVENT, open);
    return () => window.removeEventListener(OPEN_MENU_EVENT, open);
  }, [explorer]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setDrawerOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  // Everyone sees the nav now. Account-only pages are listed only for an existing session.
  const links = user ? LINKS : LINKS.filter((l) => !ACCOUNT_ONLY.has(l.href));

  const countryList = (cls: string) => (
    <ul className={cls} aria-label="Countries covered">
      {COUNTRIES.map((c) => {
        const active = pathname === c.href;
        return (
          <li key={c.href}>
            <Link
              href={c.href}
              aria-current={active ? "page" : undefined}
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium leading-4 transition-colors motion-reduce:transition-none xl:text-xs ${
                active ? "bg-gold font-semibold text-navy" : "text-ss-muted hover:bg-ss-primary-soft hover:text-ss-text"
              }`}
            >
              <span aria-hidden="true">{c.flag}</span>
              {c.name}
            </Link>
          </li>
        );
      })}
    </ul>
  );

  const linkClass = (active: boolean) =>
    `rounded-md px-2 py-1.5 text-sm whitespace-nowrap transition xl:px-3 ${
      active ? "bg-gold font-semibold text-navy shadow-sm" : "text-ss-text hover:bg-ss-primary-soft"
    }`;

  const renderLink = (l: (typeof LINKS)[number], onClick?: () => void) => (
    <Link key={l.href} href={l.href} onClick={onClick} className={linkClass(pathname === l.href)}>
      {(l.href === "/notifications" && unread > 0) || (l.href === "/messages" && unreadMsgs > 0) ? (
        <span className="inline-flex items-center gap-1.5">
          {l.label}
          <span className="inline-flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-red-700 px-1 text-[10px] font-bold leading-none text-white">
            {(() => { const n = l.href === "/messages" ? unreadMsgs : unread; return n > 9 ? "9+" : n; })()}
          </span>
        </span>
      ) : (
        l.label
      )}
    </Link>
  );

  return (
    <>
    <nav className={`ss-navbar sticky top-0 z-30 border-b-2 border-gold bg-ss-surface shadow-[0_8px_24px_-18px_rgba(11,36,71,0.5)] ${explorer ? "lg:hidden" : ""}`}>
      <div className="mx-auto flex w-full max-w-6xl items-center gap-1 px-3 py-2.5 min-[360px]:px-4">
        <Link href="/" aria-label="Sospana Sonke home" className="mr-1 flex shrink-0 items-center gap-1.5 whitespace-nowrap min-[360px]:gap-2 sm:mr-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-mark.png" alt="Sospana Sonke" className="block h-8 w-8 max-w-none shrink-0 aspect-square rounded-xl min-[360px]:h-9 min-[360px]:w-9 object-cover shadow-[0_0_22px_-2px_var(--ss-primary-glow)] ring-1 ring-gold/50" />
          <span className="flex flex-col leading-tight">
            <span className="text-[0.78rem] font-bold text-ss-text min-[360px]:text-[0.9rem] min-[400px]:text-base">Sospana&nbsp;Sonke</span>
            <span className="hidden text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7A5200] sm:block">Research • Opportunity • Impact</span>
          </span>
        </Link>
        <a
          href="/game/play.html"
          aria-label="Play the Gauteng Hustle Run game"
          className="ss-play-btn mr-1 inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[#A63A1E] px-3 text-sm font-bold text-white shadow-sm ring-2 ring-gold/60 hover:bg-[#8A2F17] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#067589]"
        >
          <span aria-hidden="true">🎮</span> Play
        </a>

        {/* Desktop / tablet: full link row */}
        <div className="hidden min-w-0 flex-1 items-center gap-x-1 lg:flex">
          <nav aria-label="Countries" className="min-w-0 flex-1 overflow-x-auto">
            {countryList("flex w-max items-center gap-x-0.5")}
          </nav>
          {links.map((l) => renderLink(l))}
          {user?.role === "admin" && (
            <Link href="/admin" className={linkClass(pathname.startsWith("/admin"))}>
              Admin
            </Link>
          )}
          <HeaderCompanySelect className="w-48 shrink-0 xl:w-56" />
          <div className="ml-auto flex shrink-0 items-center gap-3 whitespace-nowrap pl-2">
            {user && <NotificationBell unread={unread} />}
          </div>
        </div>

        {/* Mobile: theme toggle + hamburger, pushed to the right */}
        <div className="ml-auto flex items-center gap-0 min-[360px]:gap-1 lg:hidden">
          {user && <NotificationBell unread={unread} />}
          {(links.length > 0 || user?.role === "admin") && (
          <button
            type="button"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
            className="flex h-11 w-[2.3rem] items-center justify-center rounded-md text-ss-text hover:bg-ss-primary-soft min-[400px]:w-11 lg:h-9 lg:w-9"
          >
            {menuOpen ? (
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 6l12 12M18 6L6 18" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            )}
          </button>
          )}
        </div>
      </div>

      {/* Mobile: countries in one horizontally scrollable row */}
      <div className="border-t border-ss-border px-3 py-1.5 lg:hidden">
        <nav aria-label="Countries" className="overflow-x-auto">
          {countryList("flex w-max items-center gap-x-0.5")}
        </nav>
      </div>

      {/* Mobile: stacked dropdown panel */}
      {menuOpen && (links.length > 0 || user?.role === "admin") && (
        <div className="border-t border-ss-border px-4 pb-3 pt-2 lg:hidden">
          <div className="flex flex-col gap-1">
            {links.map((l) => renderLink(l, () => setMenuOpen(false)))}
            {user?.role === "admin" && (
              <Link
                href="/admin"
                onClick={() => setMenuOpen(false)}
                className={linkClass(pathname.startsWith("/admin"))}
              >
                Admin
              </Link>
            )}
          </div>
        </div>
      )}
    </nav>

    {/* Desktop explorer pages: the same links, in a drawer opened by the Menu button beside the logo. */}
    {explorer && drawerOpen && (
      <div className="fixed inset-0 z-50 hidden lg:block" onMouseDown={(e) => { if (e.target === e.currentTarget) setDrawerOpen(false); }}>
        <div className="absolute inset-0 bg-slate-900/40" aria-hidden="true" onMouseDown={() => setDrawerOpen(false)} />
        <aside
          role="dialog"
          aria-modal="true"
          aria-label="Site menu"
          className="absolute left-0 top-0 flex h-full w-72 flex-col overflow-y-auto border-r border-ss-border bg-ss-surface p-4 shadow-2xl"
        >
          <div className="mb-3 flex items-center justify-between">
            <span className="flex items-center gap-2 font-bold text-ss-text">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo-mark.png" alt="" className="h-8 w-8 rounded-lg object-cover ring-1 ring-gold/50" />
              Sospana&nbsp;Sonke
            </span>
            <button
              type="button"
              autoFocus
              aria-label="Close menu"
              onClick={() => setDrawerOpen(false)}
              className="flex h-8 w-8 items-center justify-center rounded-md text-ss-text hover:bg-ss-primary-soft"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </div>
          <div className="flex flex-col gap-1">
            {links.map((l) => renderLink(l, () => setDrawerOpen(false)))}
            {user?.role === "admin" && (
              <Link href="/admin" onClick={() => setDrawerOpen(false)} className={linkClass(pathname.startsWith("/admin"))}>
                Admin
              </Link>
            )}
          </div>
          <div className="mt-4 flex items-center gap-3 border-t border-ss-border pt-3">
            {user && <NotificationBell unread={unread} />}
          </div>
        </aside>
      </div>
    )}
    </>
  );
}
