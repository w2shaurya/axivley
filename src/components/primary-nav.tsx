"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/", label: "Home" },
  { href: "/assess", label: "Assess" },
  { href: "/symptoms", label: "Symptoms" },
  { href: "/history", label: "History" },
];

export function PrimaryNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Primary navigation" className="w-full sm:w-auto">
      <ul className="grid grid-cols-4 gap-1 sm:flex">
        {links.map(({ href, label }) => (
          <li key={href}>
            <Link
              href={href}
              prefetch={href === "/symptoms" ? false : undefined}
              aria-current={pathname === href ? "page" : undefined}
              className="flex min-h-11 items-center justify-center rounded-control px-1 text-sm whitespace-nowrap text-muted hover:bg-panel hover:text-ink aria-[current=page]:bg-panel aria-[current=page]:text-ink aria-[current=page]:underline aria-[current=page]:decoration-accent aria-[current=page]:decoration-2 aria-[current=page]:underline-offset-4 sm:px-3"
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
