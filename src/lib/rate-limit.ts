/**
 * Fixed-window rate limiter kept in memory.
 *
 * Honest limitation: on serverless each instance has its own memory, so this
 * limits per instance, not globally. It still stops the cheap abuse case
 * (one client hammering "check again" in a loop) at zero cost. For a hard
 * global limit, swap the Map for a shared store such as Redis or Upstash.
 * The function signature stays the same.
 */
const windows = new Map<string, { start: number; count: number }>();

export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()) {
  const w = windows.get(key);
  if (!w || now - w.start >= windowMs) {
    windows.set(key, { start: now, count: 1 });
    // Keep the map from growing forever on a long-lived instance.
    if (windows.size > 5000) {
      for (const [k, v] of windows) if (now - v.start >= windowMs) windows.delete(k);
    }
    return { ok: true, retryAfterSec: 0 };
  }
  if (w.count >= limit) {
    return { ok: false, retryAfterSec: Math.ceil((w.start + windowMs - now) / 1000) };
  }
  w.count++;
  return { ok: true, retryAfterSec: 0 };
}

/** First address in x-forwarded-for is the client; Vercel sets this header. */
export function clientIp(forwardedFor: string | null): string {
  return forwardedFor?.split(",")[0]?.trim() || "unknown";
}
