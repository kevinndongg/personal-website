import { withBase } from "./url";

export const contactLinks = [
  { label: "Email", href: "mailto:kevin.dong.haonan@gmail.com" },
  { label: "LinkedIn", href: "https://linkedin.com/in/kevindong30" },
  { label: "GitHub", href: "https://github.com/kevinndongg" },
];

/** For the pages that are not the workshop (which stays as it was): the resume in place of GitHub. To update it, replace the file in public/. */
export const siteLinks = [
  ...contactLinks.filter((l) => l.label !== "GitHub"),
  { label: "Resume", href: withBase("kevin-dong-resume.pdf") },
];
