// What the people of every scene are drawn in, so that they look like one crowd from scene to scene: the skin and hair they may have,
// the clothes, and the work trousers they share. (Their eyes are `eyes` in models.ts.) What says who somebody is stays with their own model:
// a medic's helmet, a worker's hard hat, a racing team's caps.

export const SKINS = ["#e8b890", "#c98f68", "#8d5a3b", "#f0c8a0"] as const;

export const HAIR = { black: "#16161d", dark: "#3a2a1c", brown: "#6a4a2a", fair: "#d8b060" } as const;

export const CLOTHES = {
  red: "#d8322c",
  blue: "#2f74e0",
  yellow: "#f6d02a",
  green: "#2fa84f",
  purple: "#8a4fd0",
  orange: "#e8873c",
  white: "#f4f4f4",
  dark: "#2a2d38",
} as const;

export const TROUSERS = "#2a3a6a";
