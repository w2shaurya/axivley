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
    <nav aria-label="Primary navigation">
      <ul className="flex flex-wrap gap-1">
        {links.map(({ href, label }) => (
          <li key={href}>
            <Link
              href={href}
              prefetch={href === "/symptoms" ? false : undefined}
              aria-current={pathname === href ? "page" : undefined}
              className="block rounded-control px-2.5 py-2 text-sm text-muted hover:bg-panel hover:text-ink aria-[current=page]:bg-panel aria-[current=page]:text-ink sm:px-3"
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
