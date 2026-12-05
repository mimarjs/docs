# The documentation site

The website for the guides in this repository, built with [Fumadocs](https://fumadocs.dev) on Next.js as a static site and published to GitHub Pages by `.github/workflows/site.yml` on every push to `main`.

The guides stay plain Markdown at the repository's root, because the same files are copied into the `mimar` package. Before each build, `scripts/content.ts` writes the site's copy into `.content/`: the title as front matter, links between guides as site paths, and a folder per sidebar section. The sections and their order are in [`sections.ts`](sections.ts); a guide that is in no section stops the build.

## Working on it

```bash
pnpm install
pnpm dev      # http://localhost:3000
pnpm check    # the sections, Biome and TypeScript
pnpm build    # the static site, in .build/
```

The look follows Laravel's documentation: the colors, fonts and spacing are in [`app/global.css`](app/global.css).
