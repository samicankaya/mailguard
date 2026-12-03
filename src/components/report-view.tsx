import type { Finding, Report } from "@/lib/report";
import { gradeColor } from "@/lib/grade-colors";
import { RecheckButton } from "./recheck-button";

const severityStyle: Record<Finding["severity"], { label: string; className: string }> = {
  critical: { label: "Fix", className: "bg-red-600 text-white" },
  warning: { label: "Improve", className: "bg-amber-500 text-black" },
  good: { label: "OK", className: "bg-green-700 text-white" },
  info: { label: "Info", className: "bg-line text-foreground" },
};

const order: Finding["severity"][] = ["critical", "warning", "good", "info"];

function Record({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-1 whitespace-pre-wrap break-all rounded-md border border-line bg-card px-3 py-2 font-mono text-xs">
        {value ?? "not found"}
      </dd>
    </div>
  );
}

export function ReportView({ report }: { report: Report }) {
  if (!report.exists) {
    return (
      <section className="rounded-lg border border-line bg-card p-6">
        <h1 className="font-mono text-xl">{report.domain}</h1>
        <p className="mt-2 text-muted">This domain doesn&apos;t exist in DNS. Check the spelling.</p>
      </section>
    );
  }

  const findings = [...report.findings].sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
  const checked = new Date(report.checkedAt);

  return (
    <article className="space-y-8">
      <section className="flex items-start gap-5">
        <div
          className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg text-4xl font-bold text-white"
          style={{ background: report.grade ? gradeColor[report.grade] : "#52525b" }}
          aria-label={report.grade ? `Grade ${report.grade}` : "No grade"}
        >
          {report.grade ?? "?"}
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="break-all font-mono text-2xl font-semibold">{report.domain}</h1>
          <p className="mt-1 text-sm text-muted">
            {report.grade ? `Score ${report.score}/100` : "Not graded"} · checked{" "}
            <time dateTime={report.checkedAt}>{checked.toUTCString().replace("GMT", "UTC")}</time>
          </p>
          {report.incomplete && (
            <p className="mt-2 text-sm text-amber-700 dark:text-amber-400">
              Some DNS lookups failed, so there is no grade. Try again in a minute.
            </p>
          )}
          <div className="mt-3">
            <RecheckButton domain={report.domain} />
          </div>
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">Findings</h2>
        <ul className="divide-y divide-line rounded-lg border border-line bg-card">
          {findings.map((f, i) => (
            <li key={i} className="flex gap-3 px-4 py-3">
              <span
                className={`mt-0.5 h-fit shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold ${severityStyle[f.severity].className}`}
              >
                {severityStyle[f.severity].label}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium">
                  <span className="mr-2 font-mono text-xs text-muted">{f.area}</span>
                  {f.title}
                </p>
                <p className="mt-0.5 break-words text-sm text-muted">{f.detail}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">Raw records</h2>
        <dl className="space-y-4">
          <Record label="SPF (TXT on the domain)" value={report.spf.record} />
          <Record label={`DMARC (TXT on _dmarc.${report.domain})`} value={report.dmarc.record} />
          <Record label="MX" value={report.mx.hosts.length ? report.mx.hosts.join("\n") : null} />
        </dl>
        {report.spf.lookups !== null && (
          <p className="mt-3 text-xs text-muted">SPF DNS lookups: {report.spf.lookups} of 10 allowed.</p>
        )}
      </section>
    </article>
  );
}

export function ReportSkeleton() {
  return (
    <div className="animate-pulse space-y-6" aria-busy="true" aria-label="Checking DNS records">
      <div className="flex gap-5">
        <div className="h-20 w-20 rounded-lg bg-line" />
        <div className="flex-1 space-y-3 pt-2">
          <div className="h-6 w-2/3 rounded bg-line" />
          <div className="h-4 w-1/3 rounded bg-line" />
        </div>
      </div>
      <div className="h-48 rounded-lg bg-line" />
    </div>
  );
}
