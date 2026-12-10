# Mimar documentation

The guides for [Mimar](https://github.com/mimarjs/framework), a batteries-included web framework for Node.js written in TypeScript. They are rendered on the documentation site and copied into each release of the `mimarjs` npm package, so `node_modules/mimarjs/docs` always matches the installed version and `npx mimar docs <topic>` prints it.

## Branches

`main` documents the version being built. When a minor version is released, a branch is cut for it (`0.1.x`, `0.2.x`, …) and its fixes go there. The framework's release workflow copies the branch that matches the version it publishes.

## Writing a guide

- One Markdown file per topic, named for it (`routing.md`, `validation.md`), and listed in [documentation.md](documentation.md), the index.
- Start with one paragraph on what the feature is for, then the smallest complete example, then task-oriented sections ("Validating a form", "Showing errors"), then a reference table.
- Write for someone who has never used Laravel. Where Mimar differs from Laravel PHP, add a short "Coming from Laravel" note.
- Plain language. Avoid "simply", "just" and "easy".
- Say what the feature does not do.

## Code samples are type-checked

Every fenced `ts` and `tsx` block must type-check against the framework, and every `json` block must parse. No block is skipped. The framework repository checks them with `pnpm check` (`tools/check-docs.ts`), against a small fixture application where `app/*` imports resolve. Server code is checked as Node runs it; a `tsx` block, or one that uses the Inertia or Echo client, is checked as Vite bundles it, with the DOM's types.

A block that shows part of a file gets the rest from a setup comment right before it. Readers never see it: GitHub and the site hide HTML comments, and the package's copy of the guides leaves them out. The setup's code goes above the sample:

````md
<!-- setup
import type { Router } from 'mimarjs/routing'
import * as posts from 'app/http/handlers/posts'
declare const route: Router
-->
```ts
route.get('/posts', posts.index)
```
````

A line `/* sample */` in the setup puts the sample there instead, for a fragment that sits inside something: a method of an object, a statement in a function, an element in JSX. The opening line is exactly `<!-- setup` and the closing line exactly `-->`.

The same `pnpm check` runs `tools/check-api-docs.ts`, which fails when a public export of the package appears in no guide: each guide that owns a module lists its exports in a `## Reference` section.

To check locally, clone this repository next to the framework (`mimarjs/framework` and `mimarjs/docs` side by side) and run `pnpm check` in the framework, or point it here with `MIMAR_DOCS_PATH`. `node tools/check-docs.ts routing.md` checks one guide.

## Links are checked

`pnpm check` in `site/` checks that every link to another guide, and every anchor, leads somewhere, that each guide is listed in [documentation.md](documentation.md), and that each is in a section of `site/sections.ts`. `pnpm links` runs the link check alone.

## The site

`site/` builds the documentation site: `pnpm dev` to work on it, `pnpm build` for the static site. It has search, and serves the guides to agents as `llms.txt` (the list, with each guide's line from documentation.md), `llms-full.txt` (every guide in one file) and each guide's Markdown under `llms.mdx/`.

## License

MIT. See [LICENSE](LICENSE).
