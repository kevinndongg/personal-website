import type { ZoneVariant } from "./scenes";

/** Map pixels per ground tile. */
export const TILE = 16;

/** Which scene each project stands in. A project that is not listed gets a construction site until it has one of its own. */
const VARIANTS: Record<string, ZoneVariant> = {
  "cmu-racing": "garage",
  "auton-lab-vision": "dtc",
  "temple-allen-internship": "templeallen",
  ftc: "ftc",
  "uav-obstacle-detection": "uav",
};

export function variantOf(projectId: string): ZoneVariant {
  return VARIANTS[projectId] ?? "construction";
}
