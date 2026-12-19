import Link from "next/link";
import type { ReactNode } from "react";
import { PrimaryNav } from "./primary-nav";

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <>
      <a
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-10 focus:rounded-control focus:bg-panel focus:px-3 focus:py-2"
        href="#main-content"
      >
        Skip to main content
      </a>
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-2 px-5 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <Link href="/" className="rounded-control text-xl font-semibold tracking-tight">
            Kinema
          </Link>
          <PrimaryNav />
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-5 py-10 sm:px-8 sm:py-12">
        {children}
      </main>
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap gap-x-6 gap-y-2 px-5 py-4 text-sm leading-relaxed text-muted sm:px-8">
          <p>Videos stay in your browser. Kinema collects no usage data.</p>
          <p>Kinema provides educational 2D movement feedback. This feedback is not a medical diagnosis.</p>
        </div>
      </footer>
    </>
  );
}
