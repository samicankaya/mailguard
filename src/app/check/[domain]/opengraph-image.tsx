import { ImageResponse } from "next/og";
import { normalizeDomain } from "@/lib/domain";
import { checkDomain } from "@/lib/check";
import { gradeColor } from "@/lib/grade-colors";

export const alt = "Email security grade";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/**
 * Share card per domain, so a link pasted into WhatsApp or Slack shows the
 * grade. It reuses the cached checkDomain() result instead of doing its own
 * DNS lookups.
 */
export default async function Image({ params }: { params: Promise<{ domain: string }> }) {
  const { domain: raw } = await params;
  const result = normalizeDomain(decodeURIComponent(raw));
  const report = result.ok ? await checkDomain(result.domain) : null;
  const grade = report?.grade ?? null;
  const critical = report?.findings.filter((f) => f.severity === "critical").length ?? 0;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          gap: 60,
          padding: 80,
          background: "#16181d",
          color: "#ececec",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            width: 260,
            height: 260,
            borderRadius: 32,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 170,
            fontWeight: 700,
            color: "white",
            background: grade ? gradeColor[grade] : "#3f3f46",
          }}
        >
          {grade ?? "?"}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18, maxWidth: 720 }}>
          <div style={{ fontSize: 30, color: "#9a9ea8" }}>Email security check</div>
          <div style={{ fontSize: 64, fontWeight: 700, wordBreak: "break-all" }}>
            {result.ok ? result.domain : "invalid domain"}
          </div>
          <div style={{ fontSize: 32, color: "#9a9ea8" }}>
            {report === null || !report.exists
              ? "Domain not found"
              : critical > 0
                ? `${critical} critical issue${critical > 1 ? "s" : ""} · SPF · DMARC · MX`
                : "No critical issues · SPF · DMARC · MX"}
          </div>
        </div>
      </div>
    ),
    size,
  );
}
