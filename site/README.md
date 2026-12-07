# The documentation site

The website for the guides in this repository: a welcome page at `/` and each guide beside it, at `/routing`, `/installation` and so on, with the list of guides at `/documentation`. It is a static Next.js site, published to GitHub Pages by `.github/workflows/site.yml` on every push to `main`. Pages serves it below the repository's name, so on https://mimarjs.github.io/docs/ the guides are at `/docs/routing`. [Fumadocs](https://fumadocs.dev) turns the Markdown into pages and builds the search index and the tables of contents; the layout is the site's own.

The guides stay plain Markdown at the repository's root, because the same files are copied into the `mimarjs` package. Before each build, `scripts/content.ts` writes the site's copy into `.content/`: the title as front matter, links between guides as site paths (`/routing`), images in `public/` as site paths too, and a folder per sidebar section. A guide shows such an image by its published address (`https://mimarjs.github.io/docs/social/performance.png`), which works on GitHub and in the package as well; an image missing from `public/` stops the build. The sections and their order are in [`sections.ts`](sections.ts); a guide that is in no section stops the build.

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
| `app/(guides)/`               | The guides: the layout with the sidebar, and the page with the table of contents |
| `components/site-header.tsx`  | The header of every page                                                         |
| `components/docs-nav.tsx`     | The bar under the header, the sidebar and the menu on small screens              |
| `components/search.tsx`       | The search box, the dialog and ⌘K                                                |
| `components/theme-toggle.tsx` | The theme button                                                                 |
| `components/toc.tsx`          | "On this page"                                                                   |
| `public/social/`              | Cards for shared links to a guide, set by the guide page; the guide may show one |
| `components/mdx.tsx`          | How the guides' Markdown is drawn: headings, links, images, code blocks, tables  |

## The mark

Mimar's mark is a square cut into an M: a V from its top corners at 45 degrees, and a slit down the middle. It is drawn on a 24-unit grid, the square 20 units wide and the slit 3, in the brick accent (`#c8401b`, and `#ff6b42` on dark backgrounds). `MimarMark` in [`components/icons.tsx`](components/icons.tsx) draws it in the header and the footer.

| File                               | What                                                                                                                                         |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/icon.svg`                     | The favicon: the mark on a 16-unit grid, so every edge falls on a whole pixel at 16 and 32 pixels; the lighter brick when the system is dark |
| `app/apple-icon.png`               | The mark, white on a brick square, at 180px, for home screens                                                                                |
| `public/brand/mimar-mark.svg`      | The mark in brick, for light backgrounds                                                                                                     |
| `public/brand/mimar-mark-dark.svg` | The mark in the lighter brick, for dark backgrounds                                                                                          |
| `public/brand/mimar-icon.svg`      | The mark, white on a brick square, for avatars and app icons                                                                                 |
| `public/brand/mimar-icon-512.png`  | The square at 512px, for the GitHub organization and the npm packages                                                                        |
