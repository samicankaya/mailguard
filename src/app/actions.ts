"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { updateTag } from "next/cache";
import { normalizeDomain } from "@/lib/domain";
import { domainTag } from "@/lib/check";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export type FormState = { error: string | null; value: string };

/** Home page form. Validates on the server; the client never decides what a valid domain is. */
export async function checkAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const value = String(formData.get("domain") ?? "");
  const result = normalizeDomain(value);
  if (!result.ok) return { error: result.reason, value };
  redirect(`/check/${result.domain}`);
}

/**
 * "Check again" button. Server Actions are public POST endpoints that anyone
 * can call with any argument, so the domain is validated again here and the
 * action is rate limited. Expiring the tag forces fresh DNS lookups for this
 * one domain; updateTag (not revalidateTag) because the user who clicked
 * should see the new result immediately, not a stale copy.
 */
export async function recheckAction(rawDomain: string): Promise<{ error: string | null }> {
  const result = normalizeDomain(rawDomain);
  if (!result.ok) return { error: result.reason };

  const ip = clientIp((await headers()).get("x-forwarded-for"));
  const limit = rateLimit(`recheck:${ip}`, 5, 60_000);
  if (!limit.ok) return { error: `Too many re-checks. Try again in ${limit.retryAfterSec}s.` };

  updateTag(domainTag(result.domain));
  return { error: null };
}
