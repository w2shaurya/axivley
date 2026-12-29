/** Manages Axivley's current navigation item and responsive menu. */

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { brand } from "@/lib/brand";
import { AxivotLogo } from "./brand/axivot-logo";
import { sampleHref } from "@/lib/sample/source";

const links = [
  { href: "/assess", label: "Analyze a movement" },
  { href: sampleHref, label: "Try an example" },
  { href: "/symptoms", label: "Explore symptoms" },
  { href: "/history", label: "History" },
];

const SampleActive = createContext(false);
export const SampleNavigation = createContext<(active: boolean) => void>(() => {});

/** Share example activity between the workbench and navigation after the sample query is consumed. */
export function NavigationState({ children }: { children: ReactNode }) {
  const [sample, setSample] = useState(false);
  return (
    <SampleNavigation.Provider value={setSample}>
      <SampleActive.Provider value={sample}>{children}</SampleActive.Provider>
    </SampleNavigation.Provider>
  );
}

/** Reset mobile menu state on pathname changes and let active examples override the assessment link. */
export function PrimaryNav() {
  const pathname = usePathname();
  return <Navigation key={pathname} pathname={pathname} />;
}

/**
 * Mark the current page and close the menu on navigation or focus leaving the header. Escape
 * returns focus to the toggle.
 */
function Navigation({ pathname }: { pathname: string }) {
  const current = useContext(SampleActive) && pathname === "/assess" ? sampleHref : pathname;
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);

  function close() {
    setOpen(false);
    toggle.current?.focus();
  }

  return (
    <nav aria-label="Primary navigation"
      className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-5 py-2.5 sm:px-8 md:flex-nowrap md:py-3"
      onKeyDown={event => {
        if (open && event.key === "Escape") close();
      }}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}>
      <Link href="/" aria-current={pathname === "/" ? "page" : undefined}
        onNavigate={() => setOpen(false)}
        className="flex min-h-11 items-center gap-2 rounded-control text-2xl font-bold tracking-tight">
        <AxivotLogo />
        {brand.name}
      </Link>
      <button ref={toggle} type="button" aria-expanded={open} aria-controls="primary-links"
        className="flex min-h-11 items-center gap-2 rounded-control border border-line px-3 text-sm font-medium md:hidden"
        onClick={() => open ? close() : setOpen(true)}>
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2">
          <path d={open ? "M4 4l12 12M16 4L4 16" : "M2 4h16M2 10h16M2 16h16"} />
        </svg>
        {open ? "Close menu" : "Menu"}
      </button>
      <ul id="primary-links" className={`${open ? "grid" : "hidden"} w-full gap-1 md:flex md:w-auto`}>
        {links.map(({ href, label }) => (
          <li key={href}>
            <Link
              href={href}
              onNavigate={() => setOpen(false)}
              prefetch={href === sampleHref || href === "/symptoms" ? false : undefined}
              aria-current={current === href ? "page" : undefined}
              className="flex min-h-11 items-center justify-center rounded-control px-1 text-center text-sm font-medium text-muted hover:bg-panel hover:text-ink aria-[current=page]:bg-elevated aria-[current=page]:text-ink aria-[current=page]:underline aria-[current=page]:decoration-accent aria-[current=page]:decoration-2 aria-[current=page]:underline-offset-4 md:px-3"
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
