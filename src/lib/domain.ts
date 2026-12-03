import { domainToASCII } from "node:url";

export type DomainResult =
  | { ok: true; domain: string }
  | { ok: false; reason: string };

// One DNS label: 1-63 chars, letters/digits/hyphens, no leading or trailing hyphen.
const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;

/**
 * Turns whatever the user typed ("https://www.Example.com.tr/contact",
 * "örnek.com", "example.com.") into a bare ASCII domain, or explains why not.
 * Everything that reaches DNS goes through here first.
 */
export function normalizeDomain(input: string): DomainResult {
  let value = input.trim().toLowerCase();
  if (!value) return { ok: false, reason: "Enter a domain name." };
  if (value.length > 300) return { ok: false, reason: "That is too long to be a domain." };

  // People paste URLs and email addresses. Keep only the host part.
  value = value.replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
  value = value.split(/[/?#]/)[0];
  if (value.includes("@")) value = value.split("@").pop() ?? "";
  value = value.replace(/:\d+$/, "").replace(/\.$/, "");

  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(value) || value.includes(":")) {
    return { ok: false, reason: "IP addresses don't have SPF or DMARC records. Enter a domain." };
  }

  // Turkish and other IDN domains (örnek.com) become punycode (xn--rnek-4qa.com).
  const ascii = domainToASCII(value);
  if (!ascii) return { ok: false, reason: "That doesn't look like a valid domain." };
  if (ascii.length > 253) return { ok: false, reason: "Domains can be at most 253 characters." };

  const labels = ascii.split(".");
  if (labels.length < 2) return { ok: false, reason: "Include the extension, for example example.com." };
  if (!labels.every((l) => LABEL.test(l))) {
    return { ok: false, reason: "That doesn't look like a valid domain." };
  }
  if (/^\d+$/.test(labels[labels.length - 1])) {
    return { ok: false, reason: "That doesn't look like a valid domain." };
  }
  if (["localhost", "local", "internal", "test", "invalid"].includes(labels[labels.length - 1])) {
    return { ok: false, reason: "Only public domains can be checked." };
  }

  return { ok: true, domain: ascii };
}
