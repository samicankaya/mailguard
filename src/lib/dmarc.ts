export type DmarcPolicy = "none" | "quarantine" | "reject";

export type ParsedDmarc =
  | {
      valid: true;
      policy: DmarcPolicy;
      subdomainPolicy: DmarcPolicy | null;
      pct: number;
      rua: string[];
      badRua: string[]; // report addresses that won't work (missing mailto: etc.)
      tags: Record<string, string>;
    }
  | { valid: false; error: string };

export function isDmarcRecord(txt: string): boolean {
  return /^v\s*=\s*DMARC1\s*(;|$)/i.test(txt.trim());
}

const POLICIES = new Set(["none", "quarantine", "reject"]);

/** RFC 7489 section 6.3. Tags are "k=v" separated by semicolons; v= must come first. */
export function parseDmarc(record: string): ParsedDmarc {
  const tags: Record<string, string> = {};
  const parts = record
    .split(";")
    .map((p) => p.trim())
    .filter(Boolean);

  for (const part of parts) {
    const eq = part.indexOf("=");
    if (eq === -1) return { valid: false, error: `"${part}" is not a key=value tag.` };
    const key = part.slice(0, eq).trim().toLowerCase();
    tags[key] = part.slice(eq + 1).trim();
  }

  if (!parts[0] || !/^v\s*=\s*DMARC1$/i.test(parts[0])) {
    return { valid: false, error: "The record must start with v=DMARC1." };
  }

  const p = tags.p?.toLowerCase();
  if (!p) return { valid: false, error: "The required p= tag is missing." };
  if (!POLICIES.has(p)) return { valid: false, error: `p=${tags.p} is not none, quarantine or reject.` };

  const sp = tags.sp?.toLowerCase();
  const subdomainPolicy = sp && POLICIES.has(sp) ? (sp as DmarcPolicy) : null;

  let pct = 100;
  if (tags.pct !== undefined) {
    const n = Number(tags.pct);
    if (!Number.isInteger(n) || n < 0 || n > 100) {
      return { valid: false, error: `pct=${tags.pct} must be a whole number from 0 to 100.` };
    }
    pct = n;
  }

  const rua: string[] = [];
  const badRua: string[] = [];
  for (const uri of (tags.rua ?? "").split(",").map((s) => s.trim()).filter(Boolean)) {
    // A size limit suffix like mailto:x@y.com!10m is allowed.
    if (/^mailto:[^@\s]+@[^@\s]+$/i.test(uri)) rua.push(uri);
    else badRua.push(uri);
  }

  return { valid: true, policy: p as DmarcPolicy, subdomainPolicy, pct, rua, badRua, tags };
}
