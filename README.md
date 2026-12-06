# Mimar documentation

The guides for [Mimar](https://github.com/mimarjs/framework), a batteries-included web framework for Node.js written in TypeScript. They are rendered on the documentation site and copied into each release of the `mimar` npm package, so `node_modules/mimarjs/docs` always matches the installed version and `npx mimar docs <topic>` prints it.

## Branches

`main` documents the version being built. When a minor version is released, a branch is cut for it (`0.1.x`, `0.2.x`, …) and its fixes go there. The framework's release workflow copies the branch that matches the version it publishes.

## Writing a guide

- One Markdown file per topic, named for it (`routing.md`, `validation.md`), and listed in [documentation.md](documentation.md), the index.
- Start with one paragraph on what the feature is for, then the smallest complete example, then task-oriented sections ("Validating a form", "Showing errors"), then a reference table.
- Write for someone who has never used Laravel. Where Mimar differs from Laravel PHP, add a short "Coming from Laravel" note.
- Plain language. Avoid "simply", "just" and "easy".
- Say what the feature does not do.

## Code samples are type-checked

Every fenced `ts` block must type-check against the framework, imports included. The framework repository checks them with `pnpm check` (`tools/check-docs.ts`), against a small fixture application where `#app/*` imports resolve. A block that is deliberately partial carries a marker on the line before it:

````md
<!-- snippet -->
```ts
route.get('/posts', posts.index)
```
````

To check locally, clone this repository next to the framework (`mimarjs/framework` and `mimarjs/docs` side by side) and run `pnpm check` in the framework, or point it here with `MIMAR_DOCS_PATH`.

## License

MIT. See [LICENSE](LICENSE).
