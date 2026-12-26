import { defineCollection, z } from "astro:content";
import { glob } from "astro/loaders";

const projects = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/projects" }),
  schema: ({ image }) => {
    // what the project page shows below the text, in order: halves pair up two to a row, a full one takes a row to itself
    // (`section` is the heading of the text a picture goes under; without it, it goes under the opening. `after` puts it after that many
    // of the paragraphs there, instead of after them all)
    const placing = {
      size: z.enum(["half", "full"]).default("full"),
      caption: z.string().optional(),
      section: z.string().optional(),
      after: z.number().int().positive().optional(),
    };
    const media = z.discriminatedUnion("type", [
      z.object({ type: z.literal("image"), src: image(), alt: z.string(), ...placing }),
      // `src` and `poster` are paths under public/ (made by scripts/encode-media.mjs); width and height reserve the space
      z.object({
        type: z.literal("video"),
        src: z.string(),
        poster: z.string(),
        width: z.number(),
        height: z.number(),
        alt: z.string(),
        gif: z.boolean().optional(), // a short one, that just goes round: no controls on it
        ...placing,
      }),
      // a YouTube video that loads only on click; `poster` is a path under public/, `start` is in seconds
      z.object({
        type: z.literal("youtube"),
        id: z.string(),
        title: z.string(),
        poster: z.string(),
        start: z.number().optional(),
        ...placing,
      }),
    ]);
    // how much something changed: a pair of bars for each measure, on a scale of its own (`unit` goes right after the number). Placed
    // as the media are, but apart from them: the workshop shows those too, and does not know this one
    const compare = z.object({
      type: z.literal("compare").default("compare"),
      labels: z.tuple([z.string(), z.string()]).default(["Before", "After"]), // what the two bars are
      measures: z.array(z.object({ name: z.string(), before: z.number(), after: z.number(), unit: z.string().default("") })),
      ...placing,
    });

    return z.object({
      title: z.string(),
      summary: z.string(),
      image: image().optional(),
      alt: z.string().optional(),
      role: z.string().optional(),
      dateRange: z.string().optional(),
      organization: z.string().optional(),
      advisor: z.string().optional(),
      // the project's screen on the home page: a headline, a sentence or two, and one result
      headline: z.string(),
      hook: z.string(),
      stat: z.object({ value: z.string(), label: z.string() }).optional(),
      lap: z.boolean().optional(), // its scene has a car that can be sent round a lap: gives it a button
      cover: image().optional(), // a still, shown where the live scene cannot be
      location: z.string().optional(),
      period: z.string().optional(),
      techStack: z.array(z.string()).optional(),
      links: z
        .object({
          repo: z.string().url().optional(),
          demo: z.string().url().optional(),
          paper: z.string().url().optional(),
        })
        .optional(),
      order: z.number(),
      media: z.array(media).optional(),
      compare: z.array(compare).optional(),
    });
  },
});

const photos = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/photos" }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      image: image(),
      alt: z.string(),
      caption: z.string().optional(),
      location: z.string().optional(),
      dateTaken: z.string().optional(),
      tags: z.array(z.string()).optional(),
      featured: z.boolean().optional(),
    }),
});

export const collections = { projects, photos };
