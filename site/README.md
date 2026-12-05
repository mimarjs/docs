# The documentation site

The website for the guides in this repository: a welcome page at `/` and the guides under `/docs`. It is a static Next.js site, published to GitHub Pages by `.github/workflows/site.yml` on every push to `main`. [Fumadocs](https://fumadocs.dev) turns the Markdown into pages and builds the search index and the tables of contents; the layout is the site's own.

The guides stay plain Markdown at the repository's root, because the same files are copied into the `mimar` package. Before each build, `scripts/content.ts` writes the site's copy into `.content/`: the title as front matter, links between guides as `/docs/…` paths, and a folder per sidebar section. The sections and their order are in [`sections.ts`](sections.ts); a guide that is in no section stops the build.

## Working on it

```bash
pnpm install
pnpm dev      # http://localhost:3000
pnpm check    # the sections, Biome and TypeScript
pnpm build    # the static site, in .build/
```

## The look

The layout follows Laravel's documentation, measured from laravel.com/docs: the header and the bar under it, the sidebar with its search box, the guide column 46rem wide, "On this page" on the right, the search dialog and the theme button that moves from the system's theme to light to dark. The colors, the type and the guide's text styles are in [`app/global.css`](app/global.css); Mimar's brick accent stands where Laravel has its red.

Laravel sets its text in Timeless Sans, a commercial face. The site uses Instrument Sans, the open face nearest to it, and IBM Plex Mono for code and labels, as Laravel does. Code is highlighted with the `min-light` and `material-theme-palenight` themes, the colors of Laravel's code blocks.

| Where                         | What                                                                             |
| ----------------------------- | -------------------------------------------------------------------------------- |
| `app/page.tsx`                | The welcome page                                                                 |
| `app/docs/`                   | The guides: the layout with the sidebar, and the page with the table of contents |
| `components/site-header.tsx`  | The header of every page                                                         |
| `components/docs-nav.tsx`     | The bar under the header, the sidebar and the menu on small screens              |
| `components/search.tsx`       | The search box, the dialog and ⌘K                                                |
| `components/theme-toggle.tsx` | The theme button                                                                 |
| `components/toc.tsx`          | "On this page"                                                                   |
| `components/mdx.tsx`          | How the guides' Markdown is drawn: headings, links, code blocks, tables          |
