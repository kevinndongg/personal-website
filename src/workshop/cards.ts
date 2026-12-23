/**
 * What the workshop needs to know about a project that the rest of the site does not: its place in the map's order, and the header of
 * its card, where the project's plain fields do not suit it. (The text and pictures come from src/content/projects, like everywhere.)
 */
export interface Card {
  order: number;
  cardLogo?: boolean; // false: no logo on the card
  cardBrand?: string; // beside the logo: when set it is the card's big heading, and the title below goes (or becomes cardTitle)
  cardTitle?: string; // with cardBrand: a smaller line in the title's place
  cardNote?: string; // a line under the logo
  expandable?: boolean; // the card gets a button that expands it to nearly the whole window
}

export const cards: Record<string, Card> = {
  "auton-lab-vision": { order: 1, cardBrand: "DARPA Triage Challenge", cardTitle: "" },
  "cmu-racing": { order: 2, expandable: true },
  "temple-allen-internship": { order: 3, cardLogo: false },
  ftc: { order: 4, expandable: true, cardBrand: "FIRST Tech Challenge", cardNote: "Blu Cru, #6417" },
  "uav-obstacle-detection": { order: 5 },
};
