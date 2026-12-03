import type { DnsClient } from "./dns";

export type Qualifier = "+" | "-" | "~" | "?";

export interface SpfTerm {
  qualifier: Qualifier;
  name: string; // "include", "ip4", "a", "mx", "all", "redirect", ...
  value: string | null;
}

export interface ParsedSpf {
  terms: SpfTerm[];
  all: Qualifier | null; // qualifier of the final "all", null if there is none
  redirect: string | null;
  unknown: string[]; // terms we couldn't parse (typos, garbage)
}

export function isSpfRecord(txt: string): boolean {
  return /^v=spf1(\s|$)/i.test(txt.trim());
}

export function parseSpf(record: string): ParsedSpf {
  const parts = record.trim().split(/\s+/).slice(1); // drop "v=spf1"
  const terms: SpfTerm[] = [];
  const unknown: string[] = [];
  let all: Qualifier | null = null;
  let redirect: string | null = null;

  for (const raw of parts) {
    // Modifiers look like name=value (redirect=, exp=).
    const mod = /^([a-z][a-z0-9_.-]*)=(.*)$/i.exec(raw);
    if (mod) {
      const name = mod[1].toLowerCase();
      if (name === "redirect") redirect = mod[2];
      terms.push({ qualifier: "+", name, value: mod[2] });
      continue;
    }

    // Mechanisms: optional qualifier, name, optional ":value" or "/cidr".
    const mech = /^([+\-~?]?)(all|include|a|mx|ptr|ip4|ip6|exists)([:/].*)?$/i.exec(raw);
    if (!mech) {
      unknown.push(raw);
      continue;
    }
    const qualifier = (mech[1] || "+") as Qualifier;
    const name = mech[2].toLowerCase();
    const value = mech[3] ? mech[3].replace(/^:/, "") : null;
    terms.push({ qualifier, name, value });
    if (name === "all") all = qualifier;
  }

  return { terms, all, redirect, unknown };
}

// RFC 7208 section 4.6.4: these terms each cost one DNS lookup, and a
// receiver must give up (permerror) after 10 of them, counted recursively.
const LOOKUP_TERMS = new Set(["include", "a", "mx", "ptr", "exists", "redirect"]);
export const SPF_LOOKUP_LIMIT = 10;

export interface LookupCount {
  count: number;
  problems: string[];
}

/**
 * Counts DNS lookups the way a receiving mail server would: follows include:
 * and redirect= into the other domain's SPF record. Large providers chain
 * several includes, so a record that looks short can still blow the limit.
 */
export async function countSpfLookups(
  spf: ParsedSpf,
  dns: DnsClient,
  seen: Set<string> = new Set(),
  depth = 0,
): Promise<LookupCount> {
  let count = 0;
  const problems: string[] = [];
  const follow: { name: string; target: string }[] = [];

  // Pass 1 (synchronous): count this record's lookups and decide which
  // includes to follow. Checking and adding to `seen` happens without an
  // await in between, so parallel branches can't both claim the same domain.
  for (const term of spf.terms) {
    if (!LOOKUP_TERMS.has(term.name)) continue;
    count++;

    if ((term.name === "include" || term.name === "redirect") && term.value) {
      const target = term.value.toLowerCase();
      // Macros (%{d} etc.) can't be resolved without a real message; count the hop only.
      if (target.includes("%")) continue;
      if (seen.has(target)) {
        problems.push(`${target} is included more than once (or in a loop).`);
        continue;
      }
      if (depth >= 8) {
        problems.push("Includes are nested too deeply to follow.");
        continue;
      }
      seen.add(target);
      follow.push({ name: term.name, target });
    }
  }

  // Pass 2: resolve all includes of this level at once. Done one by one,
  // a big provider chain (github.com has 10 lookups) took ~7 seconds.
  const subs = await Promise.all(
    follow.map(async ({ name, target }): Promise<LookupCount> => {
      const txt = await dns.txt(target);
      if (txt.status !== "found") {
        return { count: 0, problems: [`${name}:${target} has no TXT record (${txt.status}).`] };
      }
      const nested = txt.value.filter(isSpfRecord);
      if (nested.length !== 1) {
        return { count: 0, problems: [`${name}:${target} has ${nested.length} SPF records, needs exactly 1.`] };
      }
      return countSpfLookups(parseSpf(nested[0]), dns, seen, depth + 1);
    }),
  );
  for (const sub of subs) {
    count += sub.count;
    problems.push(...sub.problems);
  }

  return { count, problems };
}
