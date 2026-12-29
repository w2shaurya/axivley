/** Provides Axivley's shared navigation, main landmark and privacy footer. */

import type { ReactNode } from "react";
import Link from "next/link";
import { brand } from "@/lib/brand";
import { NavigationState, PrimaryNav } from "./primary-nav";

/**
 * Wrap route content in a single focusable main landmark. The skip link targets it and navigation
 * state spans the page.
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <NavigationState>
      <a
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-10 focus:rounded-control focus:bg-panel focus:px-3 focus:py-2"
        href="#main-content"
      >
        Skip to main content
      </a>
      <header className="border-b border-divider">
        <PrimaryNav />
      </header>
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-8 sm:py-8">
        {children}
      </main>
      <footer className="border-t border-divider">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4 text-sm leading-relaxed text-muted sm:px-8 xl:gap-x-5">
          <Link href="/methodology" className="inline-flex min-h-11 items-center text-accent underline underline-offset-4">
            How it works
          </Link>
          <p>Videos stay in your browser. {brand.name} collects no usage data.</p>
          <p>{brand.scope}</p>
        </div>
      </footer>
    </NavigationState>
  );
}
