import { Suspense } from "react";
import { normalizeDomain } from "@/lib/domain";
import { checkDomain } from "@/lib/check";
import { ReportSkeleton, ReportView } from "@/components/report-view";
import { CheckForm } from "@/components/check-form";

// Applies to this page and to the "Check again" Server Action it uses.
export const maxDuration = 15;

export async function generateMetadata({ params }: PageProps<"/check/[domain]">) {
  const { domain } = await params;
  const result = normalizeDomain(decodeURIComponent(domain));
  const name = result.ok ? result.domain : "Invalid domain";
  return {
    title: `${name} email security`,
    description: `SPF, DMARC and MX check for ${name}.`,
  };
}

export default function Page({ params }: PageProps<"/check/[domain]">) {
  // The page shell (form + skeleton) is static. Only the report waits for DNS.
  return (
    <main className="space-y-10">
      <CheckForm />
      <Suspense fallback={<ReportSkeleton />}>
        <Report params={params} />
      </Suspense>
    </main>
  );
}

async function Report({ params }: { params: PageProps<"/check/[domain]">["params"] }) {
  const { domain: raw } = await params;
  const result = normalizeDomain(decodeURIComponent(raw));

  if (!result.ok) {
    return (
      <section className="rounded-lg border border-line bg-card p-6">
        <p className="font-mono">{decodeURIComponent(raw)}</p>
        <p className="mt-2 text-sm text-muted">{result.reason}</p>
      </section>
    );
  }

  // Non-canonical spellings never get here: src/proxy.ts redirects them first.
  const report = await checkDomain(result.domain);
  return <ReportView report={report} />;
}
