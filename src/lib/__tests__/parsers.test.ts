import { describe, expect, it } from "vitest";
import { normalizeDomain } from "../domain";
import { countSpfLookups, isSpfRecord, parseSpf } from "../spf";
import { isDmarcRecord, parseDmarc } from "../dmarc";
import { parseTxtData } from "../dns";
import { fakeDns } from "./fake-dns";

describe("normalizeDomain", () => {
  it.each([
    ["Example.COM", "example.com"],
    ["https://www.example.com.tr/iletisim?x=1", "www.example.com.tr"],
    ["info@example.com", "example.com"],
    ["example.com.", "example.com"],
    ["  example.com:8080 ", "example.com"],
    ["örnek.com", "xn--rnek-4qa.com"],
  ])("%s -> %s", (input, expected) => {
    expect(normalizeDomain(input)).toEqual({ ok: true, domain: expected });
  });

  it.each(["", "localhost", "example", "192.168.1.1", "-bad-.com", "exa mple.com", "a.123", "foo.local"])(
    "rejects %j",
    (input) => {
      expect(normalizeDomain(input).ok).toBe(false);
    },
  );
});

describe("parseSpf", () => {
  it("reads qualifiers, the final all and redirect", () => {
    const spf = parseSpf("v=spf1 ip4:1.2.3.4 include:_spf.google.com ~all");
    expect(spf.all).toBe("~");
    expect(spf.terms.map((t) => t.name)).toEqual(["ip4", "include", "all"]);
    expect(parseSpf("v=spf1 redirect=_spf.example.net").redirect).toBe("_spf.example.net");
    expect(parseSpf("v=spf1 +all").all).toBe("+");
  });

  it("collects terms it doesn't understand instead of ignoring them", () => {
    expect(parseSpf("v=spf1 inclde:typo.com -all").unknown).toEqual(["inclde:typo.com"]);
  });

  it("only treats v=spf1 records as SPF", () => {
    expect(isSpfRecord("v=spf1 -all")).toBe(true);
    expect(isSpfRecord("google-site-verification=abc")).toBe(false);
    expect(isSpfRecord("v=spf10 -all")).toBe(false);
  });
});

describe("countSpfLookups", () => {
  it("follows includes recursively, like a receiver does", async () => {
    const dns = fakeDns({
      txt: {
        "a.example": ["v=spf1 include:b.example mx -all"],
        "b.example": ["v=spf1 a include:c.example ~all"],
        "c.example": ["v=spf1 ip4:10.0.0.1 -all"],
      },
    });
    const root = parseSpf("v=spf1 include:a.example -all");
    // include:a (1) + include:b (2) + mx (3) + a (4) + include:c (5)
    expect((await countSpfLookups(root, dns)).count).toBe(5);
  });

  it("stops on include loops instead of recursing forever", async () => {
    const dns = fakeDns({
      txt: {
        "a.example": ["v=spf1 include:b.example -all"],
        "b.example": ["v=spf1 include:a.example -all"],
      },
    });
    const result = await countSpfLookups(parseSpf("v=spf1 include:a.example -all"), dns, new Set(["root.example"]));
    expect(result.problems.some((p) => p.includes("loop"))).toBe(true);
  });

  it("reports an include that has no SPF record", async () => {
    const dns = fakeDns({ txt: {} });
    const result = await countSpfLookups(parseSpf("v=spf1 include:gone.example -all"), dns);
    expect(result.count).toBe(1);
    expect(result.problems[0]).toContain("gone.example");
  });
});

describe("parseDmarc", () => {
  it("parses a normal record", () => {
    const d = parseDmarc("v=DMARC1; p=quarantine; rua=mailto:dmarc@example.com; pct=50");
    expect(d).toMatchObject({ valid: true, policy: "quarantine", pct: 50, rua: ["mailto:dmarc@example.com"] });
  });

  it("flags rua addresses without mailto:", () => {
    const d = parseDmarc("v=DMARC1; p=reject; rua=dmarc@example.com");
    expect(d.valid && d.badRua).toEqual(["dmarc@example.com"]);
  });

  it.each([
    ["p=reject; v=DMARC1", "start with v=DMARC1"],
    ["v=DMARC1; rua=mailto:a@b.com", "p= tag is missing"],
    ["v=DMARC1; p=block", "not none, quarantine or reject"],
    ["v=DMARC1; p=none; pct=150", "0 to 100"],
  ])("rejects %j", (record, message) => {
    const d = parseDmarc(record);
    expect(d.valid).toBe(false);
    if (!d.valid) expect(d.error).toContain(message);
  });

  it("recognises DMARC records", () => {
    expect(isDmarcRecord("v=DMARC1; p=none")).toBe(true);
    expect(isDmarcRecord("v=spf1 -all")).toBe(false);
  });
});

describe("parseTxtData (DoH answers)", () => {
  it("joins quoted 255-byte chunks with nothing in between", () => {
    expect(parseTxtData('"v=spf1 include:_spf.google.com" " -all"')).toBe("v=spf1 include:_spf.google.com -all");
  });
  it("accepts unquoted data (Google's format)", () => {
    expect(parseTxtData("v=DMARC1; p=reject")).toBe("v=DMARC1; p=reject");
  });
  it("unescapes quotes inside a chunk", () => {
    expect(parseTxtData('"say \\"hi\\""')).toBe('say "hi"');
  });
});
