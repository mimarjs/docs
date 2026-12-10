# Directory structure

A Mimar application keeps Laravel's layout. Each kind of file has one place, so you, your colleagues and your coding agents always know where to look.

| Path | What goes there |
| --- | --- |
| `main.ts` | The entry point: the server, the console and the tests all start here |
| `bootstrap/app.ts` | The application's setup: routes, middleware, error handling, service providers |
| `config/` | A file per configuration section, Laravel's ten to start with: each sets its settings from their variables and defaults ([Configuration](configuration.md#the-config-folder)) |
| `app/http/handlers/` | HTTP handlers, one file per resource |
| `app/http/middleware/` | The application's middleware |
| `app/http/inputs/` | [Validation](validation.md) inputs shared by several handlers; an input used by one stays in its handler file |
| `app/providers/` | Service providers: container bindings and startup code |
| `app/console/commands/` | Console commands, found automatically |
| `app/console/schedule.ts` | The [scheduled tasks](scheduling.md) |
| `app/models/` | [Models](models.md), one per file, found automatically |
| `app/jobs/` | [Queued jobs](queues.md), found automatically |
| `app/events/`, `app/listeners/` | [Events and their listeners](events.md), found automatically |
| `routes/` | Route files: `web.ts`, `api.ts`, `channels.ts` |
| `database/` | [Migrations](migrations.md) in `database/migrations/`, [factories](factories.md) in `database/factories/`, [seeders](seeding.md) in `database/seeders/` |
| `resources/` | Frontend code, styles, and [views](views.md) in `resources/views/` (error pages in `resources/views/errors/`) |
| `lang/` | Translations, one `<locale>.json` per language |
| `.mimar/` | Generated files, kept out of git: `routes.ts`, the browser's [typed links](inertia.md#links-in-the-browser) |
| `public/` | Files served as they are, except dotfiles ([Routing](routing.md#registering-routes)) |
| `storage/` | Logs, uploads, sessions (`storage/framework/sessions`), caches: what the application writes |
| `tests/` | The test suite and its setup |

## A new application

The base application, which `npx create-mimar@latest` gives by default, holds these files:

```text
my-app/
├── main.ts
├── bootstrap/app.ts                         routes, middleware, providers, and users signing in with the session
├── app/
│   ├── http/handlers/welcome.ts             renders the Welcome page on /
│   ├── http/middleware/handle-inertia-requests.ts
│   ├── models/user.ts
│   └── providers/app-service-provider.ts
├── config/                                  app.ts, auth.ts, cache.ts, database.ts, log.ts, mail.ts, queue.ts,
│                                            services.ts, session.ts, storage.ts
├── database/
│   ├── factories/user.ts
│   ├── migrations/                          users and sessions, feature flags, notifications
│   └── seeders/database.ts
├── resources/
│   ├── css/app.css
│   ├── js/app.tsx, ssr.tsx, pages.ts        Inertia's entry points in the browser and on the server
│   ├── js/components/logo.tsx
│   ├── js/pages/Welcome.tsx, Error.tsx
│   └── views/app.ts                         the HTML document around the pages
├── routes/web.ts
├── storage/
├── tests/setup.ts, tests/feature/           the welcome page, the error page and /up
├── AGENTS.md, CLAUDE.md, .agents/skills/    instructions for coding agents
├── Dockerfile, compose.yaml
└── package.json, vite.config.ts, tsconfig.json, biome.json, .env.example
```

The [React starter kit](starter-kits.md#the-react-starter-kit) adds the handlers in `app/http/handlers/auth/` and `settings/`, `dashboard.ts`, `app/http/inputs/email.ts`, the pages in `resources/js/pages/Auth/` and `Settings/` and `Dashboard.tsx`, `resources/js/layouts/`, more components, and a test for each flow.

The [Vue and Svelte kits](starter-kits.md#the-vue-and-svelte-starter-kits) add the same server files, and the same pages, layouts and components as `.vue` or `.svelte` files (`resources/js/pages/Auth/Login.vue`, `resources/js/components/TextField.svelte`). Their entry points are `resources/js/app.ts` and `ssr.ts`, and `pages.ts` finds the pages by that extension.

## Importing your own files

The framework is imported by subpath (`mimarjs/http`, `mimarjs/routing`). Your own files are imported the same way, from `app/`: the application's `package.json` is named `app` and maps its folders, so Node and TypeScript resolve `app/…` to the application itself.

| You write | You get |
| --- | --- |
| `import { User } from 'app/models/user'` | `app/models/user.ts` |
| `import * as posts from 'app/http/handlers/posts'` | `app/http/handlers/posts.ts` |
| `import web from 'app/routes/web'` | `routes/web.ts` |
| `import { services } from 'app/config/services'` | `config/services.ts` |
| `import { app } from 'app/bootstrap/app'` | `bootstrap/app.ts` |
| `import { routes } from 'app/generated/routes'` | `.mimar/routes.ts`, written by `mimar types` |

Imports between files in the same folder may be relative; they then carry their `.ts` ending (`./user.ts`), because Node needs it.

## Coming from Laravel

`app/Http/Controllers` is `app/http/handlers`: a handler is a function, not a class method. `config/app.php` and its nine siblings are `config/app.ts` and the others, with `filesystems.php` named `storage.ts` and `logging.php` named `log.ts`. Each sets its settings from their variables and defaults, as Laravel's do (see [Configuration](configuration.md#the-config-folder)).
