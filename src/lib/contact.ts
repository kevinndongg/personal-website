import { withBase } from "./url";

export const contactLinks = [
  { label: "Email", href: "mailto:kevin.dong.haonan@gmail.com" },
  { label: "LinkedIn", href: "https://linkedin.com/in/kevindong30" },
  { label: "GitHub", href: "https://github.com/kevinndongg" },
];

/** The same with the resume, for the pages that are not the workshop (which stays as it was). To update it, replace the file in public/. */
export const siteLinks = [...contactLinks, { label: "Resume", href: withBase("kevin-dong-resume.pdf") }];
