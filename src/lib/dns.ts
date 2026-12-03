/**
 * Result of one DNS question. The important part is that "the record doesn't
 * exist" and "we couldn't find out" are different answers. Telling a business
 * "you have no DMARC" because a lookup failed would be a false finding.
 */
export type Lookup<T> =
  | { status: "found"; value: T }
  | { status: "none" } // the name exists but has no records of this type
  | { status: "nxdomain" } // the name doesn't exist at all
  | { status: "error"; code: string }; // timeout, SERVFAIL, network...

export interface DnsClient {
  txt(name: string): Promise<Lookup<string[]>>;
  mx(name: string): Promise<Lookup<{ exchange: string; priority: number }[]>>;
}

/*
 * Why DNS-over-HTTPS instead of node:dns
 * --------------------------------------
 * Version 1 used node:dns. Two problems showed up in testing:
 *
 * 1. Pinned to 1.1.1.1/8.8.8.8 over UDP, about a third of queries from a home
 *    network timed out and one check took ~15s.
 * 2. On the local resolver, large answers broke. microsoft.com publishes 63
 *    TXT records; the router's DNS returned a malformed packet, node reported
 *    ENODATA, and the report said "No SPF record". That was false.
 *
 * DoH runs over HTTPS (TCP), so there is no UDP packet-size limit and no
 * dependence on whatever resolver the host has. Cloudflare first; if it
 * fails, Google, which serves the same JSON format.
 */
const PROVIDERS = ["https://cloudflare-dns.com/dns-query", "https://dns.google/resolve"];
const TYPE = { TXT: 16, MX: 15 } as const;
const TIMEOUT_MS = 3000;

interface DohAnswer {
  name: string;
  type: number;
  data: string;
}
interface DohResponse {
  Status: number; // 0 NOERROR, 2 SERVFAIL, 3 NXDOMAIN, ...
  Answer?: DohAnswer[];
}

async function query(name: string, type: keyof typeof TYPE): Promise<Lookup<string[]>> {
  let lastError = "UNKNOWN";
  for (const base of PROVIDERS) {
    try {
      const url = `${base}?name=${encodeURIComponent(name)}&type=${type}`;
      const res = await fetch(url, {
        headers: { accept: "application/dns-json" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) {
        lastError = `HTTP_${res.status}`;
        continue;
      }
      const body = (await res.json()) as DohResponse;
      if (body.Status === 3) return { status: "nxdomain" };
      if (body.Status !== 0) {
        lastError = `RCODE_${body.Status}`; // SERVFAIL etc: try the next provider
        continue;
      }
      // Answer can also contain CNAMEs on the way; keep only the type we asked for.
      const data = (body.Answer ?? []).filter((a) => a.type === TYPE[type]).map((a) => a.data);
      return data.length ? { status: "found", value: data } : { status: "none" };
    } catch (err) {
      lastError = err instanceof Error && err.name === "TimeoutError" ? "TIMEOUT" : "NETWORK";
    }
  }
  return { status: "error", code: lastError };
}

/**
 * TXT data comes back either as one or more quoted chunks
 * ("v=spf1 include:a" " -all") or, from some providers, unquoted. Long
 * records are split into 255-byte chunks that must be joined with nothing
 * in between.
 */
export function parseTxtData(data: string): string {
  const trimmed = data.trim();
  if (!trimmed.startsWith('"')) return trimmed;
  const chunks = [...trimmed.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\(.)/g, "$1"));
  return chunks.join("");
}

export function createDnsClient(): DnsClient {
  return {
    async txt(name) {
      const r = await query(name, "TXT");
      return r.status === "found" ? { status: "found", value: r.value.map(parseTxtData) } : r;
    },
    async mx(name) {
      const r = await query(name, "MX");
      if (r.status !== "found") return r;
      const records = r.value
        .map((d) => {
          const [priority, exchange] = d.trim().split(/\s+/);
          return { priority: Number(priority), exchange: (exchange ?? "").replace(/\.$/, "") };
        })
        // "0 ." is a null MX (RFC 7505): the domain explicitly accepts no mail.
        .filter((r) => r.exchange !== "");
      return records.length
        ? { status: "found", value: records.sort((a, b) => a.priority - b.priority) }
        : { status: "none" };
    },
  };
}
