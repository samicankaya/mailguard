import type { Grade } from "./report";

/** Shared by the report page and the OG image, so both show the same colour. */
export const gradeColor: Record<Grade, string> = {
  A: "#15803d",
  B: "#4d7c0f",
  C: "#b45309",
  D: "#c2410c",
  F: "#b91c1c",
};
