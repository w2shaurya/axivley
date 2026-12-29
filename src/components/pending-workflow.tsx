/** Provides Axivley's placeholder layout for an unfinished workspace. */

import Link from "next/link";

type PendingWorkflowProps = {
  title: string;
  milestone: string;
};

/** Show the supplied title and milestone with a navigation link back to Home. */
export function PendingWorkflow({ title, milestone }: PendingWorkflowProps) {
  return (
    <div className="max-w-2xl">
      <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
      <div className="mt-7 rounded-panel border border-line bg-panel p-6">
        <p className="font-mono text-sm text-caution tabular-nums">Not yet implemented</p>
        <p className="mt-2 text-muted">{milestone}</p>
      </div>
      <Link href="/" className="mt-6 inline-block rounded-control text-sm text-ink underline decoration-accent underline-offset-4">
        Back to Home
      </Link>
    </div>
  );
}
