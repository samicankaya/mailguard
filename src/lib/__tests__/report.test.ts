import { describe, expect, it } from "vitest";
import { buildReport } from "../report";
import { fakeDns } from "./fake-dns";

const now = new Date("2026-12-04T00:00:00Z");
const titles = (r: Awaited<ReturnType<typeof buildReport>>) => r.findings.map((f) => `${f.severity}: ${f.title}`);

describe("buildReport", () => {
  it("gives a well-configured domain an A", async () => {
    const dns = fakeDns({
      mx: { "good.example": ["aspmx.l.google.com"] },
      txt: {
        "good.example": ["v=spf1 include:_spf.google.com -all"],
        "_spf.google.com": ["v=spf1 ip4:35.190.247.0/24 -all"],
        "_dmarc.good.example": ["v=DMARC1; p=reject; rua=mailto:d@good.example"],
      },
    });
    const r = await buildReport("good.example", dns, now);
    expect(r.grade).toBe("A");
    expect(r.mx.provider).toBe("Google Workspace");
    expect(r.spf.lookups).toBe(1);
    expect(r.incomplete).toBe(false);
  });

  it("fails a domain with no SPF and no DMARC", async () => {
    const dns = fakeDns({ mx: { "bare.example": ["mail.bare.example"] }, txt: {} });
    const r = await buildReport("bare.example", dns, now);
    expect(r.grade).toBe("F");
    expect(titles(r)).toContain("critical: No SPF record");
    expect(titles(r)).toContain("critical: No DMARC record");
  });

  it("drops a domain with good SPF but no DMARC to a D", async () => {
    const dns = fakeDns({ mx: { "half.example": ["mx.half.example"] }, txt: { "half.example": ["v=spf1 mx -all"] } });
    expect((await buildReport("half.example", dns, now)).grade).toBe("D");
  });

  it("treats two DMARC records as no DMARC at all (RFC 7489)", async () => {
    const dns = fakeDns({
      mx: { "two.example": ["mx.two.example"] },
      txt: {
        "two.example": ["v=spf1 mx ~all"],
        "_dmarc.two.example": ["v=DMARC1; p=quarantine", "v=DMARC1; p=quarantine; pct=100"],
      },
    });
    const r = await buildReport("two.example", dns, now);
    expect(titles(r)).toContain("critical: 2 DMARC records published");
    expect(r.dmarc.policy).toBeNull();
  });

  it("flags SPF that needs more than 10 lookups", async () => {
    const includes = Array.from({ length: 11 }, (_, i) => `include:i${i}.example`).join(" ");
    const txt: Record<string, string[]> = { "big.example": [`v=spf1 ${includes} -all`] };
    for (let i = 0; i < 11; i++) txt[`i${i}.example`] = ["v=spf1 ip4:10.0.0.1 -all"];
    txt["_dmarc.big.example"] = ["v=DMARC1; p=reject; rua=mailto:a@big.example"];
    const r = await buildReport("big.example", fakeDns({ mx: { "big.example": ["mx.big.example"] }, txt }), now);
    expect(r.spf.lookups).toBe(11);
    expect(titles(r).some((t) => t.startsWith("critical: SPF needs 11"))).toBe(true);
  });

  it("does not report 'missing' when the lookup itself failed", async () => {
    const dns = fakeDns({
      mx: { "flaky.example": ["mx.flaky.example"] },
      txt: { "flaky.example": ["v=spf1 mx -all"], "_dmarc.flaky.example": "error" },
    });
    const r = await buildReport("flaky.example", dns, now);
    expect(r.incomplete).toBe(true);
    expect(r.grade).toBeNull();
    expect(titles(r)).not.toContain("critical: No DMARC record");
    expect(titles(r)).toContain("info: Couldn't look up the DMARC record");
  });

  it("gives no grade when every lookup failed", async () => {
    const dns = fakeDns({ mx: { "down.example": "error" }, txt: { "down.example": "error", "_dmarc.down.example": "error" } });
    const r = await buildReport("down.example", dns, now);
    expect(r.exists).toBe(true);
    expect(r.grade).toBeNull();
  });

  it("recognises a domain that doesn't exist", async () => {
    const dns = fakeDns({ mx: { "nope.example": "nxdomain" }, txt: { "nope.example": "nxdomain" } });
    const r = await buildReport("nope.example", dns, now);
    expect(r.exists).toBe(false);
    expect(r.grade).toBeNull();
  });

  it("warns about p=none and +all", async () => {
    const dns = fakeDns({
      mx: { "weak.example": ["mx.weak.example"] },
      txt: { "weak.example": ["v=spf1 +all"], "_dmarc.weak.example": ["v=DMARC1; p=none"] },
    });
    const r = await buildReport("weak.example", dns, now);
    expect(titles(r)).toContain("critical: SPF ends in +all");
    expect(titles(r)).toContain("warning: DMARC is in monitoring mode (p=none)");
  });
});
