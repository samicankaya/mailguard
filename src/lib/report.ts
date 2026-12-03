import type { DnsClient, Lookup } from "./dns";
import { countSpfLookups, isSpfRecord, parseSpf, SPF_LOOKUP_LIMIT, type Qualifier } from "./spf";
import { isDmarcRecord, parseDmarc, type DmarcPolicy } from "./dmarc";

export type Severity = "critical" | "warning" | "good" | "info";
export type Grade = "A" | "B" | "C" | "D" | "F";

export interface Finding {
  severity: Severity;
  area: "MX" | "SPF" | "DMARC";
  title: string;
  detail: string;
}

export interface Report {
  domain: string;
  checkedAt: string; // ISO time of the actual DNS lookups
  exists: boolean;
  grade: Grade | null; // null when the domain doesn't exist or a lookup failed
  score: number;
  incomplete: boolean; // at least one lookup failed, so the grade may be off
  mx: { hosts: string[]; provider: string | null };
  spf: { record: string | null; all: Qualifier | null; lookups: number | null };
  dmarc: { record: string | null; policy: DmarcPolicy | null };
  findings: Finding[];
}

function providerOf(hosts: string[]): string | null {
  const h = hosts.join(" ");
  if (/google(mail)?\.com|googlemail/i.test(h)) return "Google Workspace";
  if (/protection\.outlook\.com|outlook\.com/i.test(h)) return "Microsoft 365";
  if (/yandex/i.test(h)) return "Yandex 360";
  if (/zoho/i.test(h)) return "Zoho Mail";
  if (/icloud|apple/i.test(h)) return "iCloud";
  return hosts.length ? "Self-hosted / other" : null;
}

function failed(l: Lookup<unknown>): l is { status: "error"; code: string } {
  return l.status === "error";
}

export function gradeFor(score: number): Grade {
  if (score >= 90) return "A";
  if (score >= 75) return "B";
  if (score >= 60) return "C";
  if (score >= 40) return "D";
  return "F";
}

/**
 * Runs every check for one domain and turns the raw DNS answers into
 * findings. Pure apart from the injected DnsClient, so the tests feed it
 * fake DNS data and never touch the network.
 */
export async function buildReport(domain: string, dns: DnsClient, now = new Date()): Promise<Report> {
  const findings: Finding[] = [];
  let score = 100;
  let incomplete = false;
  const add = (f: Finding, penalty = 0) => {
    findings.push(f);
    score -= penalty;
  };

  const [mx, rootTxt, dmarcTxt] = await Promise.all([
    dns.mx(domain),
    dns.txt(domain),
    dns.txt(`_dmarc.${domain}`),
  ]);

  const base = {
    domain,
    checkedAt: now.toISOString(),
    mx: { hosts: [] as string[], provider: null as string | null },
    spf: { record: null as string | null, all: null as Qualifier | null, lookups: null as number | null },
    dmarc: { record: null as string | null, policy: null as DmarcPolicy | null },
  };

  // A domain with neither MX nor TXT that returns NXDOMAIN simply isn't registered.
  if (mx.status === "nxdomain" && rootTxt.status === "nxdomain") {
    return { ...base, exists: false, grade: null, score: 0, incomplete: false, findings: [] };
  }

  // ---- MX ----
  if (mx.status === "found") {
    base.mx.hosts = mx.value.map((r) => r.exchange);
    base.mx.provider = providerOf(base.mx.hosts);
    add({
      severity: "info",
      area: "MX",
      title: `Mail is handled by ${base.mx.provider}`,
      detail: base.mx.hosts.join(", "),
    });
  } else if (failed(mx)) {
    incomplete = true;
    add({ severity: "info", area: "MX", title: "Couldn't look up MX records", detail: `DNS error ${mx.code}.` });
  } else {
    add({
      severity: "info",
      area: "MX",
      title: "This domain doesn't receive email",
      detail:
        "There are no MX records. Attackers can still send mail that claims to come from it, so a domain that never sends mail should publish \"v=spf1 -all\" and a DMARC record with p=reject.",
    });
  }

  // ---- SPF ----
  if (failed(rootTxt)) {
    incomplete = true;
    add({ severity: "info", area: "SPF", title: "Couldn't look up the SPF record", detail: `DNS error ${rootTxt.code}.` });
  } else {
    const spfRecords = rootTxt.status === "found" ? rootTxt.value.filter(isSpfRecord) : [];
    if (spfRecords.length === 0) {
      add(
        {
          severity: "critical",
          area: "SPF",
          title: "No SPF record",
          detail: "Receiving servers can't tell which servers are allowed to send mail for this domain.",
        },
        35,
      );
    } else if (spfRecords.length > 1) {
      base.spf.record = spfRecords.join("\n");
      add(
        {
          severity: "critical",
          area: "SPF",
          title: `${spfRecords.length} SPF records published`,
          detail:
            "SPF allows exactly one record. With more than one, receivers return a permanent error and treat SPF as broken. Merge them into a single record.",
        },
        35,
      );
    } else {
      const spf = parseSpf(spfRecords[0]);
      base.spf.record = spfRecords[0];
      base.spf.all = spf.all;

      if (spf.all === "+") {
        add(
          {
            severity: "critical",
            area: "SPF",
            title: "SPF ends in +all",
            detail: "+all authorizes every server on the internet to send as this domain. It is worse than having no record.",
          },
          35,
        );
      } else if (spf.all === "?" || (spf.all === null && !spf.redirect)) {
        add(
          {
            severity: "warning",
            area: "SPF",
            title: spf.all === "?" ? "SPF ends in ?all (neutral)" : "SPF has no final all",
            detail: "Mail from unlisted servers gets a neutral result, so the record offers no protection. End it with ~all or -all.",
          },
          20,
        );
      } else if (spf.all === "-" || spf.all === "~") {
        add({
          severity: "good",
          area: "SPF",
          title: `SPF record found, ends in ${spf.all}all`,
          detail: spf.all === "-" ? "Unlisted servers fail SPF." : "Unlisted servers soft-fail SPF. Fine when DMARC is enforcing.",
        });
      }

      if (spf.unknown.length) {
        add(
          {
            severity: "warning",
            area: "SPF",
            title: "SPF contains terms receivers won't understand",
            detail: spf.unknown.join(" "),
          },
          5,
        );
      }

      const lookups = await countSpfLookups(spf, dns, new Set([domain]));
      base.spf.lookups = lookups.count;
      if (lookups.count > SPF_LOOKUP_LIMIT) {
        add(
          {
            severity: "critical",
            area: "SPF",
            title: `SPF needs ${lookups.count} DNS lookups (limit is ${SPF_LOOKUP_LIMIT})`,
            detail: "Receivers stop at 10 and treat SPF as a permanent error. Remove unused includes or flatten the record.",
          },
          25,
        );
      }
      if (lookups.problems.length) {
        add(
          { severity: "warning", area: "SPF", title: "Problems inside included records", detail: lookups.problems.join(" ") },
          Math.min(10, lookups.problems.length * 5),
        );
      }
    }
  }

  // ---- DMARC ----
  if (failed(dmarcTxt)) {
    incomplete = true;
    add({ severity: "info", area: "DMARC", title: "Couldn't look up the DMARC record", detail: `DNS error ${dmarcTxt.code}.` });
  } else {
    const dmarcRecords = dmarcTxt.status === "found" ? dmarcTxt.value.filter(isDmarcRecord) : [];
    if (dmarcRecords.length === 0) {
      add(
        {
          severity: "critical",
          area: "DMARC",
          title: "No DMARC record",
          detail: "Anyone can send email that looks like it comes from this domain, and receivers have no instruction to reject it.",
        },
        45,
      );
    } else if (dmarcRecords.length > 1) {
      base.dmarc.record = dmarcRecords.join("\n");
      add(
        {
          severity: "critical",
          area: "DMARC",
          title: `${dmarcRecords.length} DMARC records published`,
          detail: "RFC 7489 says receivers must ignore DMARC when there is more than one record, so none of them apply. Keep one.",
        },
        45,
      );
    } else {
      base.dmarc.record = dmarcRecords[0];
      const d = parseDmarc(dmarcRecords[0]);
      if (!d.valid) {
        add({ severity: "critical", area: "DMARC", title: "DMARC record is invalid", detail: d.error }, 30);
      } else {
        base.dmarc.policy = d.policy;
        if (d.policy === "none") {
          add(
            {
              severity: "warning",
              area: "DMARC",
              title: "DMARC is in monitoring mode (p=none)",
              detail: "Spoofed mail is still delivered. Move to p=quarantine, then p=reject once the reports look clean.",
            },
            15,
          );
        } else {
          add({
            severity: "good",
            area: "DMARC",
            title: `DMARC enforces p=${d.policy}`,
            detail: d.policy === "reject" ? "Spoofed mail is rejected." : "Spoofed mail goes to spam.",
          });
        }
        if (d.pct < 100) {
          add(
            {
              severity: "warning",
              area: "DMARC",
              title: `Policy applies to only ${d.pct}% of mail`,
              detail: "The rest is treated as p=none. Raise pct to 100 when you're confident.",
            },
            5,
          );
        }
        if (d.rua.length === 0 && d.badRua.length === 0) {
          add(
            {
              severity: "warning",
              area: "DMARC",
              title: "No rua= report address",
              detail: "Without aggregate reports you can't see who is sending as your domain.",
            },
            5,
          );
        }
        if (d.badRua.length) {
          add(
            {
              severity: "warning",
              area: "DMARC",
              title: "Report address won't receive reports",
              detail: `${d.badRua.join(", ")} must be written as mailto:address.`,
            },
            5,
          );
        }
      }
    }
  }

  score = Math.max(0, score);
  // If a lookup failed we don't know the real state, and a grade would be a
  // guess. Version 1 graded anyway: with every lookup failing, nothing was
  // deducted and a broken check came out as "A, 100/100".
  return { ...base, exists: true, grade: incomplete ? null : gradeFor(score), score, incomplete, findings };
}
