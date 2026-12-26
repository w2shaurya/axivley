"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { brand } from "@/lib/brand";
import { AxivotLogo } from "./brand/axivot-logo";
import { sampleHref } from "@/lib/sample/source";

const links = [
  { href: "/assess", label: "Analyze a movement" },
  { href: sampleHref, label: "Try an example" },
  { href: "/symptoms", label: "Explore symptoms" },
  { href: "/history", label: "History" },
];

export function PrimaryNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Primary navigation" className="mx-auto flex max-w-6xl flex-col items-start gap-2 px-5 py-3 sm:px-8 md:flex-row md:items-center md:justify-between">
      <Link href="/" aria-current={pathname === "/" ? "page" : undefined}
        className="flex min-h-11 items-center gap-2 rounded-control text-2xl font-bold tracking-tight">
        <AxivotLogo />
        {brand.name}
      </Link>
      <ul className="grid w-full grid-cols-2 gap-1 md:flex md:w-auto">
        {links.map(({ href, label }) => (
          <li key={href}>
            <Link
              href={href}
              prefetch={href === sampleHref || href === "/symptoms" ? false : undefined}
              aria-current={pathname === href ? "page" : undefined}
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
