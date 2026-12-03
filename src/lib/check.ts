import { cacheLife, cacheTag } from "next/cache";
import { createDnsClient } from "./dns";
import { buildReport, type Report } from "./report";

export const domainTag = (domain: string) => `domain:${domain}`;

/**
 * Cached entry point. DNS records change rarely, and every check costs up to
 * ~15 lookups (SPF includes are followed), so one result per domain is
 * reused for an hour. The tag lets the "Check again" action expire exactly
 * this domain without touching anything else.
 *
 * Callers must pass a domain that already went through normalizeDomain():
 * the argument is the cache key, so "Example.com" and "example.com" would
 * otherwise be two entries.
 */
export async function checkDomain(domain: string): Promise<Report> {
  "use cache";
  cacheTag(domainTag(domain));

  const report = await buildReport(domain, createDnsClient());

  // A check where a lookup failed is a temporary state, not an answer. An
  // earlier version cached it for an hour like any other result, so one DNS
  // hiccup showed "not graded" for that domain until the hour was up.
  // Exactly one cacheLife call runs per invocation, as the docs require.
  if (report.incomplete) cacheLife("seconds");
  else cacheLife("hours");

  return report;
}
