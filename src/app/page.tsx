import Link from "next/link";

const workflows = [
  { href: "/assess", title: "Assess movement", detail: "Extract and review pose tracking from a local video." },
  { href: "/symptoms", title: "Map symptoms", detail: "An independent anatomy mapper." },
  { href: "/history", title: "Review history", detail: "Saved sessions, trends and comparisons." },
];

export default function Home() {
  return (
    <>
      <div className="grid items-end gap-8 border-b border-line pb-10 md:grid-cols-[1.7fr_1fr]">
        <div>
          <h1 className="max-w-2xl text-4xl leading-tight font-semibold tracking-tight sm:text-6xl">
            Exercise movement review
          </h1>
          <p className="mt-4 max-w-lg text-base leading-relaxed text-muted sm:text-lg">
            Kinema is being built to show how movement changes from rep to rep.
          </p>
        </div>
        <aside aria-labelledby="privacy-heading" className="rounded-panel border border-line bg-panel p-5 sm:p-6">
          <h2 id="privacy-heading" className="font-semibold">
            On-device privacy
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Video stays in this browser. Kinema collects no usage data.
          </p>
        </aside>
      </div>
      <section className="mt-9" aria-labelledby="planned-workflows">
        <h2 id="planned-workflows" className="text-lg font-semibold">
          Workflows
        </h2>
        <ul className="mt-4 grid gap-3 md:grid-cols-3">
          {workflows.map(({ href, title, detail }) => (
            <li key={href}>
              <Link
                href={href}
                prefetch={href === "/symptoms" ? false : undefined}
                className="block h-full rounded-panel border border-line bg-panel p-5 hover:border-accent"
              >
                <span className="block font-semibold">{title}</span>
                <span className="mt-2 block text-sm leading-relaxed text-muted">{detail}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
