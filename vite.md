# Asset bundling

Vite builds what the browser loads: TypeScript, CSS, images. In development its server serves them with hot module replacement; for production, `vite build` writes fingerprinted files to `public/build`. `vite()` writes the tags that load them, from whichever of the two is current.

Vite is configured with Laravel's own `laravel-vite-plugin`, unchanged, plus the small `mimar()` plugin:

```ts
import laravel from 'laravel-vite-plugin'
import mimar from 'mimarjs/vite'
import { defineConfig } from 'vite'

export default defineConfig({
    plugins: [laravel({ input: ['resources/css/app.css', 'resources/js/app.ts'] }), mimar()],
})
```

That file is `vite.config.ts` in the project root. `input` lists the entry points: the files a page loads directly. Add the scripts to `package.json`:

```json
{
    "scripts": {
        "dev": "vite",
        "build": "vite build"
    }
}
```

## Loading assets in a page

Call `vite()` with the entry points, in the page's `<head>`:

```ts
import { type Html, html } from 'mimarjs/view'
import { vite } from 'mimarjs/vite'

export function layout(title: string, body: Html): Html {
    return html`<!doctype html>
<html lang="en">
    <head>
        <meta charset="utf-8">
        <title>${title}</title>
        ${vite('resources/css/app.css', 'resources/js/app.ts')}
    </head>
    <body>${body}</body>
</html>`
}
```

While `npm run dev` runs, the tags point at the development server, after Vite's client:

```html
<script type="module" src="http://localhost:5173/@vite/client"></script>
<link rel="stylesheet" href="http://localhost:5173/resources/css/app.css">
<script type="module" src="http://localhost:5173/resources/js/app.ts"></script>
```

After `npm run build`, they come from the build manifest:

```html
<link rel="stylesheet" href="/build/assets/app-BXk3Cs8h.css">
<link rel="stylesheet" href="/build/assets/greet-InxKrC58.css">
<link rel="modulepreload" href="/build/assets/greet-D1ZpK0aQ.js">
<script type="module" src="/build/assets/app-C2fJ1mQe.js"></script>
```

Stylesheets come first, an imported module's before its importer's, so the importer's rules win. Then a `modulepreload` link for each module the entries import, so the browser fetches them all at once instead of one level at a time. A module two entries share is listed once. A module loaded later with `import()` is not preloaded.

The development server writes its URL to `public/hot` while it runs and deletes the file when it stops. While that file exists, `vite()` uses the server. If Vite is killed and leaves the file behind, delete it (`mimar dev` does, when it is the one that ends Vite). In debug mode (`APP_DEBUG=true`) the hot file and the manifest are checked on every page, so starting Vite or building again takes effect at once. Otherwise each is read once.

## Running it in development

`npm run dev` runs [`mimar dev`](installation.md#developing), which starts the server and Vite together. A change to browser code under `resources/js` or `resources/css` is Vite's: the page updates in place. A change to the server's own files (routes, handlers, views, config, `.env`) restarts the server, and the `mimar()` plugin reloads the page once the restarted server answers again.

`mimar dev` also keeps the browser's [typed links](inertia.md#links-in-the-browser) current. When Vite runs on its own (`npx vite`), the plugin does that instead. It runs `mimar types` (as `node main.ts types`) when Vite starts, and again when a handler, a route file or `bootstrap/` changes. The command rewrites `.mimar/routes.ts` only when the routes changed. If it fails, Vite shows a warning with the error, and the old file stays. `vite build` runs it too, before it bundles anything, so a fresh clone (where `.mimar/` does not exist) builds; there a failure stops the build with the command's error. Laravel's `refresh: true` option reloads at once, usually before the server is back, so leave it off.

`mimar()` waits on the health route, `/up` by default (`routing.health('/up')`). Any answer counts, a 404 included, so an application without a health route works too. Its options:

| Option | Default | Meaning |
| --- | --- | --- |
| `watch` | `app/**`, `bootstrap/**`, `config/**`, `database/**`, `lang/**`, `routes/**`, `resources/views/**`, `main.ts`, `.env` | The server's files, as globs from the project root. Only code, JSON and `.env` files count |
| `health` | `/up` | The path to poll |
| `url` | `SERVER_HOST` and `SERVER_PORT`, as the server reads them | The server's address |
| `stopWindow` | `1000` | Milliseconds to wait for the old server to stop. A change that restarts nothing reloads after it |
| `startTimeout` | `30000` | Milliseconds to wait for the new server before reloading anyway, with a warning |
| `types` | `app/http/handlers/**`, `routes/**`, `bootstrap/**` | The files whose change runs `mimar types` again; `false` stops the plugin running it, in development and before a build. Under `mimar dev`, which runs it itself, the development server does not |
| `ssr` | `resources/js/ssr.tsx` (or `.ts`, `.jsx`, `.js`) | The entry the development server renders pages with, for [server-side rendering](inertia.md#server-side-rendering); `false` turns the endpoint off |

## Images and other files

`vite.asset(path)` is the URL of a file Vite processed:

<!-- setup
import { html } from 'mimarjs/view'
import { vite } from 'mimarjs/vite'
export const page = /* sample */
-->
```ts
html`<img src="${vite.asset('resources/images/logo.svg')}" alt="Acme">`
```

Vite processes a file only when something imports it. For images that only server-rendered pages use, import them all from an entry point:

<!-- setup
/// <reference types="vite/client" />
-->
```ts
// resources/js/app.ts
import.meta.glob(['../images/**'])
```

## React

With `@vitejs/plugin-react`, the page needs React Fast Refresh's preamble before the tags. `viteReactRefresh()` writes it while the development server runs, and nothing otherwise:

<!-- setup
import { html } from 'mimarjs/view'
import { vite, viteReactRefresh } from 'mimarjs/vite'
export const head = /* sample */
-->
```ts
html`<head>
    ${viteReactRefresh()}
    ${vite('resources/js/app.tsx')}
</head>`
```

Add `react()` after `mimar()` in `vite.config.ts`.

## Content Security Policy

A policy that allows only scripts carrying a nonce needs the same nonce on Vite's tags. `vite.useCspNonce()` makes one for the request, and every tag `vite()` renders afterwards in that request carries it. Make it in a middleware, before the page renders, and send it in the header:

```ts
import type { Middleware } from 'mimarjs/http'
import { vite } from 'mimarjs/vite'

export const contentSecurityPolicy: Middleware = async (request, next) => {
    const nonce = vite.useCspNonce()
    const response = await next(request)
    return response.header('content-security-policy', `script-src 'nonce-${nonce}' 'strict-dynamic'`)
}
```

`'strict-dynamic'` lets the modules those scripts import load too. Add the middleware to the `web` stack in `bootstrap/app.ts` with `middleware.web.append(contentSecurityPolicy)`. `vite.useCspNonce(value)` uses a nonce you made, and `vite.cspNonce()` reads the request's nonce for an inline script of your own: `` html`<script ${{ nonce: vite.cspNonce() }}>…</script>` ``.

When the manifest carries Subresource Integrity hashes (the `vite-plugin-manifest-sri` plugin adds them), the tags get `integrity` attributes without anything to turn on.

## In tests

A test that renders a page calling `vite()` needs a build, or `app.withoutVite()`, which makes `vite()` render nothing and `vite.asset()` return an empty string:

<!-- setup
import type { TestFunction } from 'mimarjs/testing'
declare const test: TestFunction
-->
```ts
test('the home page renders', async (app) => {
    const response = await app.withoutVite().get('/')
    response.assertOk()
})
```

`withoutVite: true` in `defineTests()` does the same in every test, as a new application's `tests/setup.ts` does:

<!-- setup
import type { Application } from 'mimarjs'
declare const app: Application
import { defineTests } from 'mimarjs/testing'
-->
```ts
export const test = defineTests(app, { withoutVite: true })
```

Without either, the page fails with `ViteManifestNotFoundError`. A CI job that runs `npm run build` before the tests needs neither.

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `ASSET_URL` | unset | A prefix for built files' URLs, such as a CDN: `https://cdn.example.com` gives `https://cdn.example.com/build/assets/app-C2fJ1mQe.js` |
| `VITE_HOT_FILE` | `public/hot` | Where the development server writes its URL, from the project root. Set the plugin's `hotFile` option to match |
| `VITE_BUILD_DIRECTORY` | `build` | The build's folder inside `public/`. Set the plugin's `buildDirectory` option to match |

The manifest is read from `public/build/manifest.json`, where `laravel-vite-plugin` writes it, or `public/build/.vite/manifest.json`, where Vite alone does.

## Reference

| Helper | Gives |
| --- | --- |
| `vite(...entries)` | The tags that load the entry points and what they import |
| `vite.asset(path)` | The URL of a file Vite processed |
| `vite.useCspNonce(nonce?)` | The request's nonce, made on first use; every tag gets it |
| `vite.cspNonce()` | The request's nonce, or `null` when none was made |
| `vite.isRunningHot()` | Whether the development server is running |
| `vite.manifestHash()` | A hash of the build manifest, which changes with every build; `null` while running hot. Inertia uses it as the asset version |
| `viteReactRefresh()` | React Fast Refresh's preamble while running hot |
| `mimar(options?)` | The Vite plugin (the default export of `mimarjs/vite`) |

The plugin's defaults are exported, to build on them in your own `vite.config.ts`:

| Name | What it does |
| --- | --- |
| `serverFiles` | The default of the plugin's `watch` option: the globs of the server's files, a change to one of which restarts the server |
| `routeFiles` | The default of its `types` option: the globs of the files that decide the routes |
| `ssrEntries` | The files its `ssr` option looks for, in order: `resources/js/ssr.tsx`, `ssr.ts`, `ssr.jsx`, `ssr.js` |
| `isServerFile(path, patterns?)` | Whether `path` (from the project root, with `/` separators) matches one of the patterns (`serverFiles` by default) and is code, JSON or `.env`. A database or a log under the same folders is not |

| Type | Describes |
| --- | --- |
| `MimarViteOptions` | The options of `mimar()`, listed [above](#running-it-in-development) |
| `ViteOptions` | The settings behind `vite()`: the public path, the hot file, the build directory, the asset URL prefix and whether to check them on every render. The framework builds it from the `VITE_*` and `ASSET_URL` variables; an application rarely needs it |

An entry point missing from the manifest throws `ViteEntryNotFoundError`, which says to add it to `input` and build again. A missing manifest throws `ViteManifestNotFoundError`, which says to run `npm run build` or `npm run dev`.

## What it does not do

- **The server does not start Vite.** `mimar dev` runs Vite beside it; `mimar serve` alone does not.
- **No prefetching of dynamic imports**, and no hooks to add attributes to each tag.
- **One build directory per application**, set by `VITE_BUILD_DIRECTORY`.
- **It does not compute integrity hashes.** It uses the ones the manifest carries.

## Coming from Laravel

`@vite(['resources/css/app.css', 'resources/js/app.js'])` is `vite('resources/css/app.css', 'resources/js/app.js')`, and `@viteReactRefresh` is `viteReactRefresh()`. `Vite::asset()`, `Vite::useCspNonce()`, `Vite::cspNonce()`, `Vite::isRunningHot()` and `Vite::manifestHash()` are the same methods on `vite`, and `$this->withoutVite()` is `app.withoutVite()`. The Vite config is Laravel's, with `mimar()` in place of `refresh: true`. Stylesheets are linked directly, with no extra `<link rel="preload">` for them.
