import Link from "next/link";
import type { ReactNode } from "react";
import { PrimaryNav } from "./primary-nav";

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <>
      <a
        className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-10 focus:rounded-control focus:bg-panel focus:px-3 focus:py-2"
        href="#main-content"
      >
        Skip to content
      </a>
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-4 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <Link href="/" className="rounded-control text-xl font-semibold tracking-tight">
            Kinema
          </Link>
          <PrimaryNav />
        </div>
      </header>
      <main id="main-content" className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-16">
        {children}
      </main>
    </>
  );
}
