<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
  <img src="docs/logo-light.svg" alt="MailGuard" height="40">
</picture>

# MailGuard

Checks whether a domain is protected against email spoofing. Type a domain, and MailGuard reads its SPF, DMARC and MX records, follows every SPF include the way a receiving mail server would, and explains what's wrong in plain language.

**Live:** https://mailguard-self.vercel.app

![Report for example.com](docs/screenshot.png)

Built with Next.js 16 (App Router, Cache Components), TypeScript and Tailwind, deployed on Vercel.

## What it checks

- **SPF:** missing record, more than one record (a permanent error), `+all` / `?all` / no final `all`, unknown terms, and the total DNS lookup count across all nested includes (receivers give up after 10).
- **DMARC:** missing record, more than one record (RFC 7489 says receivers then ignore DMARC entirely), invalid syntax, `p=none`, `pct` below 100, missing or malformed `rua` report addresses.
- **MX:** who handles mail (Google Workspace, Microsoft 365, Yandex...) and whether the domain receives mail at all.

DKIM is not checked: its selector name isn't discoverable from DNS.

## Decisions worth explaining

### "Couldn't check" is not the same as "missing"

Every DNS answer is one of four states: found, no record of this type, domain doesn't exist, or lookup failed (`src/lib/dns.ts`). A failed lookup never turns into "No DMARC record". If any lookup failed, the report gets **no grade** and says so. The first version graded anyway: when every lookup failed, nothing was deducted and a broken check came out as "A, 100/100". There's a test for that now.

### DNS-over-HTTPS instead of `node:dns`

The first version used `node:dns`. Testing against real domains showed two problems:

1. Pinned to 1.1.1.1 / 8.8.8.8 over UDP, about a third of queries from a home network timed out. One check took ~15 seconds.
2. With the local resolver, large answers broke. microsoft.com publishes 63 TXT records; the router's DNS returned a malformed packet, Node reported `ENODATA`, and the report said **"No SPF record". That was false.**

Lookups now go over HTTPS to Cloudflare, falling back to Google (`src/lib/dns.ts`). TCP has no UDP size limit, and the results no longer depend on the host's resolver. A first check takes 0.1–0.8 s.

### Caching

- `checkDomain()` is a `"use cache"` function tagged `domain:<name>`. A complete result lives for `hours`; a result where a lookup failed gets `seconds`, so a temporary DNS problem doesn't stick for an hour (`src/lib/check.ts`).
- **Check again** is a Server Action that calls `updateTag`, not `revalidateTag`: the person who clicked should see the fresh result immediately, not a stale copy served while revalidating.
- On serverless, the default in-memory `use cache` store isn't shared between instances and often doesn't survive between invocations. So the JSON API (`/api/check`) also sends `s-maxage=3600, stale-while-revalidate=86400`, and Vercel's CDN answers repeat requests without invoking the function. Incomplete results are sent with `no-store` so the CDN never keeps them.
- The report page is Partial Prerendering: the form and skeleton are static, only the report streams in.

### One URL per report

`/check/Example.COM`, `/check/example.com.` and `/check/örnek.com` get a 308 to the canonical form in `src/proxy.ts`. This used to be a `permanentRedirect()` inside the page, but the prerendered shell had already been sent with a 200 by then, so the same report lived under several URLs and several cache entries.

### Things that cost money or can be abused

- Server Actions are public POST endpoints, so `recheckAction` validates the domain again on the server and is rate limited (5 per minute per IP). The JSON API allows 30 per minute.
- The rate limiter is in memory, so on serverless it limits per instance, not globally. It stops one client hammering the button for free; for a hard global limit, replace the `Map` in `src/lib/rate-limit.ts` with Redis/Upstash. The function signature stays the same.
- `maxDuration = 15` on the page and the API route. A dead DNS provider costs at most ~6 s (3 s timeout × 2 providers).
- `images.remotePatterns` is empty, so `next/image` can't be used to optimize arbitrary remote URLs on this project's bill.
- Every share link gets its own OG card with the grade (`opengraph-image.tsx`), built from the cached result instead of new lookups.

![OG card](docs/og-card.png)

## API

```
GET /api/check?domain=example.com
```

Returns the full report as JSON. `400` for invalid input, `429` when rate limited.

## Running it

```bash
npm install
npm run dev       # http://localhost:3000
npm test          # 39 unit tests, no network (DNS is faked)
npm run build
```

If HTTPS requests fail locally with `SELF_SIGNED_CERT_IN_CHAIN`, something on your machine (antivirus, corporate proxy) is inspecting TLS. Start Node with the system certificate store instead of disabling verification:

```bash
NODE_OPTIONS=--use-system-ca npm run dev
```

## Project layout

```
src/lib/domain.ts      input normalisation (URLs, emails, IDN -> punycode)
src/lib/dns.ts         DNS-over-HTTPS client with the four-state result
src/lib/spf.ts         SPF parser and recursive lookup counter
src/lib/dmarc.ts       DMARC parser
src/lib/report.ts      findings and grading (pure, takes an injected DNS client)
src/lib/check.ts       cached entry point
src/app/actions.ts     Server Actions (form, "check again")
src/app/api/check      JSON API with CDN cache headers
src/proxy.ts           canonical URL redirects
```
