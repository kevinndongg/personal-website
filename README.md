# personal-website

Website to show my projects!

The home page is one long scroll: a welcome, a screen for each project with its live 3D scene beside it, photos, and education and skills. "Tell me more" opens the project's own page.

- `src/content/projects/`: one file per project. `headline`, `hook` and `stat` are its home page screen, `order` its place, and the text below is its full page.
- `src/game/stage.ts`: the single 3D canvas behind the page. `tile.ts` builds a project's scene, `welcome.ts` the vehicles round the welcome, `omcamera.ts` the camera beside the photos, and `world.ts` says which scene goes with which project (a new one gets a construction site).
- `src/workshop/`: the original home page, a 3D workshop to explore, kept as it was at `/workshop`. It has its own copy of the scenes, so changes to `src/game` do not reach it; the project text and photos are shared.

## 🚀 Project Structure

Inside of your Astro project, you'll see the following folders and files:

```text
/
├── public/
├── src/
│   └── pages/
│       └── index.astro
└── package.json
```

Astro looks for `.astro` or `.md` files in the `src/pages/` directory. Each page is exposed as a route based on its file name.

There's nothing special about `src/components/`, but that's where we like to put any Astro/React/Vue/Svelte/Preact components.

Any static assets, like images, can be placed in the `public/` directory.

## 🧞 Commands

All commands are run from the root of the project, from a terminal:

| Command                   | Action                                           |
| :------------------------ | :----------------------------------------------- |
| `npm install`             | Installs dependencies                            |
| `npm run dev`             | Starts local dev server at `localhost:4321`      |
| `npm run build`           | Build your production site to `./dist/`          |
| `npm run preview`         | Preview your build locally, before deploying     |
| `npm run astro ...`       | Run CLI commands like `astro add`, `astro check` |
| `npm run astro -- --help` | Get help using the Astro CLI                     |

## 👀 Want to learn more?

Feel free to check [our documentation](https://docs.astro.build) or jump into our [Discord server](https://astro.build/chat).
