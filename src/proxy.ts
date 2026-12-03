import { NextResponse, type NextRequest } from "next/server";
import { normalizeDomain } from "@/lib/domain";

/**
 * Canonical report URLs. /check/Example.COM, /check/example.com. and
 * /check/örnek.com all get a real 308 to one URL before anything renders.
 *
 * This used to be a permanentRedirect() inside the page, but the page shell
 * is prerendered and starts streaming with a 200 before the redirect runs, so
 * crawlers and the CDN saw two different URLs for the same report (and two
 * cache entries). Doing it here means the redirect happens before rendering.
 */
export function proxy(request: NextRequest) {
  const raw = request.nextUrl.pathname.slice("/check/".length);
  const result = normalizeDomain(decodeURIComponent(raw));

  // Invalid input falls through; the page explains what's wrong with it.
  if (result.ok && result.domain !== raw) {
    const url = request.nextUrl.clone();
    url.pathname = `/check/${result.domain}`;
    return NextResponse.redirect(url, 308);
  }
  return NextResponse.next();
}

export const config = {
  // One path segment only, so /check/x/opengraph-image is not matched.
  matcher: "/check/:domain",
};
