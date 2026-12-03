import type { DnsClient, Lookup } from "../dns";

type Zone = {
  txt?: Record<string, string[] | "nxdomain" | "error">;
  mx?: Record<string, string[] | "nxdomain" | "error">;
};

/**
 * In-memory DNS for tests. Names that aren't listed answer "none" (the name
 * exists but has no records of that type), like a real resolver's ENODATA.
 */
export function fakeDns(zone: Zone): DnsClient & { calls: string[] } {
  const calls: string[] = [];
  function answer<T>(entry: unknown, map: (v: string[]) => T): Lookup<T> {
    if (entry === undefined) return { status: "none" };
    if (entry === "nxdomain") return { status: "nxdomain" };
    if (entry === "error") return { status: "error", code: "ETIMEOUT" };
    return { status: "found", value: map(entry as string[]) };
  }
  return {
    calls,
    async txt(name) {
      calls.push(`TXT ${name}`);
      return answer(zone.txt?.[name], (v) => v);
    },
    async mx(name) {
      calls.push(`MX ${name}`);
      return answer(zone.mx?.[name], (v) => v.map((exchange, i) => ({ exchange, priority: (i + 1) * 10 })));
    },
  };
}
