import type { NextRequest } from "next/server";
import { normalizeDomain } from "@/lib/domain";
import { checkDomain } from "@/lib/check";
import { clientIp, rateLimit } from "@/lib/rate-limit";

// No `runtime` export: Cache Components always runs on Node.js, which is what
// node:dns needs anyway (the deprecated Edge runtime has no DNS module).
// A check is ~15 DNS lookups with 2.5s timeouts; anything past 15s is a hung resolver.
export const maxDuration = 15;

/**
 * Public JSON API: GET /api/check?domain=example.com
 *
 * Two cache layers:
 * 1. checkDomain() is a "use cache" function (per-instance, tagged per domain).
 * 2. This response carries s-maxage, so Vercel's CDN answers repeat requests
 *    for the same URL without invoking the function at all. On serverless
 *    that second layer is the one that actually saves money, because
 *    in-memory cache entries don't reliably survive between invocations.
 */
export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("domain") ?? "";
  const result = normalizeDomain(raw);
  if (!result.ok) {
    return Response.json({ error: result.reason }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  // Only reached on a CDN miss, so this limits real function invocations.
  const limit = rateLimit(`api:${clientIp(request.headers.get("x-forwarded-for"))}`, 30, 60_000);
  if (!limit.ok) {
    return Response.json(
      { error: "Rate limit exceeded." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec), "Cache-Control": "no-store" } },
    );
  }

  try {
    const report = await checkDomain(result.domain);
    // Don't let the CDN keep a half-failed result for an hour.
    const cache = report.incomplete
      ? "no-store"
      : "public, s-maxage=3600, stale-while-revalidate=86400";
    return Response.json(report, { headers: { "Cache-Control": cache } });
  } catch (err) {
    console.error("check failed", result.domain, err);
    return Response.json({ error: "Check failed. Try again." }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
