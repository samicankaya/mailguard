import Link from "next/link";
import { CheckForm } from "@/components/check-form";

const examples = ["github.com", "vercel.com", "gmail.com"];

export default function Home() {
  return (
    <main className="space-y-12">
      <section className="space-y-5">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Can someone send email pretending to be your company?
        </h1>
        <p className="max-w-xl text-muted">
          MailGuard reads a domain&apos;s SPF, DMARC and MX records, follows every SPF include the
          way a receiving mail server would, and tells you in plain language what&apos;s missing.
        </p>
        <CheckForm autoFocus />
        <p className="text-sm text-muted">
          Try:{" "}
          {examples.map((d, i) => (
            <span key={d}>
              <Link href={`/check/${d}`} className="font-mono underline underline-offset-2 hover:text-foreground">
                {d}
              </Link>
              {i < examples.length - 1 ? ", " : ""}
            </span>
          ))}
        </p>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        {[
          ["SPF", "Lists the servers allowed to send for the domain. Also counts DNS lookups, because more than 10 silently breaks it."],
          ["DMARC", "Tells receivers what to do with mail that fails SPF/DKIM. Without it, spoofed mail usually gets delivered."],
          ["MX", "Shows who handles incoming mail, and whether the domain receives mail at all."],
        ].map(([title, text]) => (
          <div key={title} className="rounded-lg border border-line bg-card p-4">
            <h2 className="font-mono text-sm font-semibold">{title}</h2>
            <p className="mt-2 text-sm text-muted">{text}</p>
          </div>
        ))}
      </section>

      <section className="text-sm text-muted">
        <p>
          JSON API: <code className="font-mono text-foreground">GET /api/check?domain=example.com</code>
        </p>
      </section>
    </main>
  );
}
