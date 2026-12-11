# Upgrade guide

What changes between Mimar releases, and what to change in your application for each.

> Mimar is in alpha: every release is 0.0.x, and any of them may change an API. Read the section of every release you pass, oldest first.

## Upgrading an application

An application names one version of Mimar in its `package.json`. To move to another, install it, then let the checks show what the new version expects:

```bash
npm install mimarjs@0.0.1-alpha.3
npx mimar types
npm run check
npm test
```

`npx mimar types` rewrites the route types for the browser code (`app/generated/routes`), which can change when routing does. `npm run check` type-checks the whole application, so a changed API shows up as a type error where you use it.

The installed version brings its own guides: `npx mimar docs upgrade` prints this guide as it was for that version, and `node_modules/mimarjs/docs` holds them all.

## What an upgrade does not change

The files the base application or a [starter kit](starter-kits.md) gave you (`bootstrap/`, `config/`, `routes/`, the handlers, the pages, the migrations and the tests) are your code from the day the application is created. A release never edits them. When a release changes them in a way your application should follow, its section below says what to copy, and the history on GitHub shows the change: [mimarjs/mimar](https://github.com/mimarjs/mimar) for the base application, [mimarjs/react-starter-kit](https://github.com/mimarjs/react-starter-kit), [mimarjs/vue-starter-kit](https://github.com/mimarjs/vue-starter-kit) and [mimarjs/svelte-starter-kit](https://github.com/mimarjs/svelte-starter-kit) for the kits. An application made before the kits, with `create-mimar` 0.0.1-alpha.2 or earlier, started from what is now the React kit.

## How each release is described

Each release has a section with its changes, and each change says how likely it is to affect you:

- **High:** most applications must change something.
- **Medium:** applications that use the feature must change something.
- **Low:** a rare case, or a change that only shows up in a test.

The framework's changelog lists every change, including fixes that need nothing from you.

## 0.0.1-alpha.1

The first release. There is nothing to upgrade from: create an application with `npx create-mimar@latest` (see [installation](installation.md)).

## 0.0.1-alpha.2

This release adds [mail](mail.md) through SMTP, Resend and Amazon SES, [notifications](notifications.md), [file storage](storage.md), the [HTTP client](http-client.md), [feature flags](feature-flags.md), [broadcasting](broadcasting.md) with [its WebSocket server](websockets.md), [workflows](workflows.md), [tracing](tracing.md), [health checks](health.md) and the [deployment](deployment.md) commands. None of them needs anything from an application until it uses them. It also makes requests and database reads [faster](performance.md) and fixes what a [security](security.md) review found, and those fixes are most of the changes below.

Deploy it to every server at once. Values this release encrypts cannot be read by 0.0.1-alpha.1, so servers on both versions, or a rollback, sign people out again.

### Everyone is signed out once

**Impact: High.** Session cookies from 0.0.1-alpha.1 do not name their cookie, and the users table now keeps only a hash of the remember-me token, so after the upgrade every visitor is a guest, remember-me cookies stop working, and a form that was open gets one 419. Nothing to change; choose a quiet hour. Signing in with "remember me" now also ends remember-me on the user's other devices.

### Sessions are kept in the database by default

**Impact: High** for an application without a `sessions` table. The default `SESSION_DRIVER` is `database`, as in Laravel, where it was `cookie`, and `serve` refuses to start while routes use sessions and the table is missing. An application made from the starter already has `SESSION_DRIVER=database` and the table. Otherwise make it in a migration, and run the migrations before `serve`:

```ts
import { defineMigration } from 'mimarjs/schema'
import { session } from 'mimarjs/session'

export default defineMigration(async () => {
    await session.createTable()
})
```

Or set `SESSION_DRIVER=cookie` to keep the old default.

### Every environment serves only its own host

**Impact: Medium.** `trustHosts()` was in the default middleware in `production` only; it now runs in every environment except `local` and `testing`, and serves only `APP_URL`'s host and its subdomains. A request for another host is refused. Set `APP_URL` to the public address in each environment, staging included; an `APP_URL` whose host cannot be matched stops startup (`E_INVALID_APP_URL`). The canonical link and `og:url` of `head()` are built on `APP_URL` too. A list of your own, `trustHosts(['example.com'])`, no longer accepts subdomains: add `'*.example.com'`.

### An error class of your own is a 500

**Impact: Medium.** Only the framework's errors, errors that extend `HttpError`, and errors with a `render()` method answer with their status and message. Any other error is reported and answers 500 with the generic message, even when it has a `status` property, since the errors of HTTP clients and SDKs carry a status meant for you, not the visitor. Make your own error class extend `HttpError`, or give it a `render()` method ([Errors](errors.md)).

### Templates refuse more places for a value

**Impact: Medium** for templates with scripts or SVG. `html` throws `E_UNSAFE_INTERPOLATION` for a value in a tag name or `srcdoc`, between quotes in a script, inside a JavaScript string, template literal, comment or regular expression in `<script>`, and inside an SVG or MathML `<script>` or `<style>`. Put the value in the code and join it there, `"Hello, " + ${name}`, or in a `data-` attribute ([Views](views.md)). Values written into a script now also escape `'`, backtick, `$` and `/`, so a test that compares a page's raw HTML sees `\/` in script JSON.

### `image()` refuses SVG

**Impact: Medium** for uploads of SVG files. `v.file().image()` and `isImage()` take raster images only, because an SVG can carry script. `image({ svg: true })` takes SVG too; serve such files from a disk, which sends them sandboxed.

### `cors()` with credentials needs a list of origins

**Impact: Medium** for APIs called with cookies from other sites. `cors({ credentials: true })` with any origin now throws `E_CORS_CREDENTIALS_FOR_ANY_ORIGIN` when the middleware is made: name the origins, `cors({ origins: ['https://app.example.com'], credentials: true })` ([Middleware](middleware.md#cors)).

### Large uploads through a stream or a mount need limits

**Impact: Medium** for routes that read `request.stream()` or are mounted with `route.mount()`. Their bodies now keep to the route's body limit and timeout, like every other body. A route that takes large uploads this way sets both: `.limits({ body: '2gb' }).timeout('10 minutes')`.

### Smaller changes

**Impact: Low.**

- `prepare(response, secure)` takes whether the request is secure as its second argument; code that calls `prepare()` passes it. A response cookie a browser would refuse, such as one whose path does not start with `/`, now renders an error page, and a `SESSION_COOKIE`, `SESSION_PATH` or `SESSION_DOMAIN` a browser would refuse stops startup.
- A dotfile in `public/` is no longer served, except under `.well-known/`: give it a route of its own.
- `app.fetch()` never believes `X-Forwarded-*` headers. Pass the peer address to `app.http.fetch(request, address)` to use `TRUSTED_PROXIES`.
- With `TRUSTED_PROXIES=*`, the client address is the last `X-Forwarded-For` entry.
- A form posted from another site or a sibling subdomain (`Sec-Fetch-Site: cross-site` or `same-site`) must send its CSRF token in the `X-CSRF-TOKEN` or `X-XSRF-TOKEN` header; its `_token` field is no longer read ([CSRF](csrf.md)).
- An encrypted value or a URL signature that was stored or copied with something added (whitespace, padding, another character) no longer verifies.
- `url.to()` refuses a URL of another site, or with a scheme other than http and https (`E_EXTERNAL_URL`).
- A JSON or form body declared in a charset other than UTF-8 is answered 415.
- A job stored as more than 16 MB is refused at dispatch with `JobTooLargeError`: pass ids, not data.
- `mimar down --secret` needs at least 16 characters, and `--withSecret` is now `--with-secret`, like every other option of more than one word.
- A timestamp read from the database is parsed the first time it is used. It is still a `Temporal.Instant`, but `assert.deepStrictEqual(row.createdAt, instant)` fails: compare with `row.createdAt.equals(instant)`. `Intl.DateTimeFormat#format()` refuses one: use `toLocaleString()`.
- `application.discovered` lists `{ kind, name, source }` records instead of strings.

### From the starter

The starter changed in this release. Copy what your application needs from [mimarjs/mimar](https://github.com/mimarjs/mimar):

- **Feature flags and notifications:** the migrations that make the `features` table (`feature.createTable()`) and the `notifications` table (`notifications.createTable()`). With a database, feature flags are kept in the `database` store, so an application that defines features needs the table.
- **`.env.example`:** the mail settings (`MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `RESEND_API_KEY`, `MAIL_FAILOVER`), `FILESYSTEM_DISK` and the `AWS_*` keys.
- **`tests/setup.ts`:** `preventStrayRequests: true`, so a test that calls another service without faking it fails instead of reaching the network.
- **Deployment:** the `Dockerfile`, `.dockerignore` and `compose.yaml` ([Deployment](deployment.md)).
- **Agent instructions:** `AGENTS.md` and the skills in `.agents/skills/`, which now cover mail, notifications, files, the HTTP client, feature flags and workflows.

## 0.0.1-alpha.3

This release adds [social login](socialite.md) through every provider Laravel Socialite lists, [password confirmation](authentication.md#confirming-the-password) and [two-factor authentication](authentication.md#two-factor-authentication), what a [package](packages.md) needs from its service provider (and `npm create mimar-package` to start one), [rules by name](validation.md#rules-by-name), [messages in other languages](validation.md#messages-in-other-languages) and [password defaults](validation.md#password-defaults), and the [config folder](configuration.md#the-config-folder) with `mimar config:show` and `mimar config:publish`. None of them needs anything from an application until it uses them.

`create-mimar` now asks which [starter kit](starter-kits.md) to use: the base application, the default, or the React, Vue or Svelte kit, each with [options](starter-kits.md#options) for teams, two-factor authentication and social login.

It also fixes response bodies that came back empty when a garbage collection ran before they were read: the results of `http.pool()`, files read from an S3 disk, and a mounted handler's response through `app.fetch()`.

### Smaller changes

**Impact: Low.**

- When two providers render the same error class with `exceptions.render()`, the later one now wins where the earlier one did, so the application's provider, listed last, replaces a package's renderer.
- `mimar about` and the duplicate-name message say which provider added a definition with `app.add()`, such as `app.add() in the "billing" provider`. A test that compares that source sees the provider's name.
- The framework has a `services` section now, the OAuth clients of social login, read with `config().services`. Your own section in `config/services.ts`, `export const services`, read with `config(services)`, is unchanged.
- `install:api` looks at the user model when it runs. An application that adds the two-factor columns after running it keeps a `POST /api/tokens` that takes the password alone: add the check that [Tokens and two-factor authentication](authentication.md#tokens-and-two-factor-authentication) shows.

### From the React starter kit

An application made with `create-mimar` 0.0.1-alpha.2 or earlier started from what is now the React kit. The kit changed in this release. Copy what your application needs from [mimarjs/react-starter-kit](https://github.com/mimarjs/react-starter-kit):

- **Config files:** the kit has Laravel's ten files in `config/` ([The config folder](configuration.md#the-config-folder)). They are optional, since a section without a file keeps the framework's values. `npx mimar config:publish session` writes one; `--all` writes every section and keeps the files you have, `config/services.ts` included. For the social login clients, copy the kit's `defineConfig('services', …)` into your `config/services.ts`, above your own section.
- **Health test:** `tests/feature/health.test.ts`, which checks that `/up` answers.
- **Options:** teams, two-factor authentication and social login are in the kit's repository, each in its own files and in the lines between comments such as `// @teams` and `// @end` in shared files. Add one by copying them ([Options](starter-kits.md#options)).
- **Agent instructions:** `AGENTS.md` and the skills in `.agents/skills/`, which now cover the config files, `config:show`, rules by name, messages in other languages and password defaults.

## Coming from Laravel

Laravel's upgrade guide covers one major version at a time, with an estimate of how long the upgrade takes. Mimar's covers every release, because during the alphas any release may break an API; the impact labels play the part of Laravel's "likelihood of impact".
