# Configuration

Every framework setting has a default and an environment variable, and the defaults run with no infrastructure at all. You set what differs in `.env`. The `config/` folder has a file for each of Laravel's familiar sections, which lists that section's settings and is where you change what the environment cannot express. Your own settings go there too.

## The environment

`.env` sits in the application root and is not committed; `.env.example` is. Variables set in the real process environment win over `.env`. A variable set to the empty string there counts as unset, and hides the `.env` value too: `docker run -e APP_KEY=` gives the default, not the file's value.

A value can use another variable: `${NAME}` is replaced, once, by that variable from the process environment when it is set there, else by its value on an earlier line of the file, else by nothing. This happens in every value, quoted or not, single quotes included; write `\${` for a literal `${`, as a generated password may need (`DB_PASSWORD='p@ss\${word}'`). A value between double quotes may hold `\n` for a line break. A quote that is not closed on its line would swallow the lines after it, so the application refuses to start and names the variable. A byte-order mark at the start of the file is ignored.

| Variable | Default | Meaning |
| --- | --- | --- |
| `APP_NAME` | `Mimar` | Used in messages and page titles |
| `APP_ENV` | `production` | `local`, `testing`, `staging`, `production`, or your own name |
| `APP_KEY` | (required) | `base64:` plus 32 random bytes; `npx mimar key:generate` writes one |
| `APP_PREVIOUS_KEYS` | empty | Old keys, still accepted for decrypting and verifying |
| `APP_DEBUG` | `false` | Detailed error pages; refused in production unless `APP_DEBUG_FORCE=true` |
| `APP_URL` | `http://localhost:8000` | The base for URLs made outside a request; except in `local` and `testing`, the only host served, with its subdomains |
| `ASSET_URL` | unset | A prefix for built assets' URLs, such as a CDN; see [Asset bundling](vite.md) |
| `VITE_HOT_FILE`, `VITE_BUILD_DIRECTORY` | `public/hot`, `build` | Where Vite's development server writes its URL, and the build's folder in `public/` |
| `INERTIA_ENCRYPT_HISTORY` | `false` | Encrypt every Inertia page's history entry; see [Inertia](inertia.md#history) |
| `INERTIA_SSR` | `false` | Render first visits on the server; see [Inertia](inertia.md#server-side-rendering) |
| `INERTIA_SSR_WORKERS` | one less than the cores, from 1 to 4 | Worker threads that render pages |
| `INERTIA_SSR_TIMEOUT` | `2s` | How long a render may take before the browser renders the page instead |
| `INERTIA_SSR_BUNDLE` | `bootstrap/ssr/ssr.js` | The server bundle; by default the first of `ssr.js`, `ssr.mjs`, `app.js` and `app.mjs` in `bootstrap/ssr/` |
| `APP_TIMEZONE` | `UTC` | The zone for `today()`; storage is always UTC |
| `SERVER_HOST`, `SERVER_PORT` | `127.0.0.1`, `8000` | Where `serve` listens |
| `SERVER_SHUTDOWN_TIMEOUT` | `20s` | How long requests in flight get to finish on SIGTERM |
| `SERVER_WORKERS` | `1` | How many processes `serve` runs on the port; `auto` is one per CPU core ([Deployment](deployment.md#several-processes-on-one-machine)) |
| `TRUSTED_PROXIES` | empty | Addresses or ranges whose `X-Forwarded-*` headers are believed; `*` trusts all |
| `LOG_CHANNEL`, `LOG_LEVEL`, `LOG_FORMAT` | `stderr`, `info`, `json` | See [Logging](logging.md) |
| `HASH_COST` | `standard` | Password hashing cost: `low` (tests only), `standard`, `high` |
| `CACHE_STORE`, `CACHE_PREFIX` | `memory`, `<app-name>-cache-` | See [Cache](cache.md) |
| `QUEUE_CONNECTION`, `QUEUE_RETRY_AFTER` | `database` with a database, else `sync`; `90s` | See [Queues](queues.md) |
| `REDIS_QUEUE`, `REDIS_QUEUE_CONNECTION`, `REDIS_QUEUE_BLOCK_FOR` | `default`, `default`, unset | The `redis` queue driver; see [Queues](queues.md#redis) |
| `SQS_PREFIX`, `SQS_QUEUE`, `SQS_SUFFIX`, `SQS_WAIT` | unset, `default`, unset, `20s` | The `sqs` queue driver; see [Queues](queues.md#sqs) |
| `WORKFLOW_STORE`, `DB_WORKFLOW_CONNECTION` | `database` with a database outside tests, else `memory`; the default connection | See [Workflows](workflows.md#stores-and-configuration) |
| `AWS_DEFAULT_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_SESSION_TOKEN` | `us-east-1`, unset | The AWS region and keys |
| `REDIS_URL`, `REDIS_HOST`, `REDIS_PORT` | unset, `127.0.0.1`, `6379` | See [Redis](redis.md) |

A value the framework cannot use (`SERVER_PORT=abc`) does not stop at the first read: it is recorded, and the application refuses to start with every such problem listed.

## The config folder

A new application has Laravel's ten files in `config/`, under Mimar's names for the sections:

| File | Holds | Laravel's file |
| --- | --- | --- |
| `app.ts` | The name, environment, key, URL, time zone and locale | `app.php` |
| `auth.ts` | How long "remember me", password reset links and verification links last | `auth.php` |
| `cache.ts` | The cache store and its key prefix | `cache.php` |
| `database.ts` | The database connections | `database.php` |
| `storage.ts` | The disks files are kept on | `filesystems.php` |
| `log.ts` | Where log records go, from which level, and what they hide | `logging.php` |
| `mail.ts` | The mailers and the sender | `mail.php` |
| `queue.ts` | The queue connections, and where failed jobs and batches are recorded | `queue.php` |
| `services.ts` | The OAuth clients of [social login](socialite.md), and your own settings for other services | `services.php` |
| `session.ts` | Where sessions are kept, how long they last, and their cookie | `session.php` |

Each file opens with a table of its section's settings: the variable each is read from, and its default. Under it is one function, which changes the section, and holds only an example, commented out:

```ts
import { defineConfig } from 'mimarjs'

// The database connections, and the one used when none is named. Each setting is read from the variable beside it.
// When the variable is not set, the framework's default applies, so a new default in a later Mimar reaches this
// application too. This file changes nothing until you edit the function below: set a value there in code, or add
// what no variable can express.
//
// `npx mimar config:show database` prints the values in use, and `npx mimar docs database` is the guide.
//
// Setting                               Variable              Default
// ------------------------------------  --------------------  -------
// default                               —                     default
// connections.default.driver            DB_CONNECTION         sqlite, or DATABASE_URL's scheme
// connections.default.url               DATABASE_URL          unset
// …
// connections.default.ssl               DB_SSL                prefer for a remote host, disable for this machine
export default defineConfig('database', (database, env) => {
    // A second connection, used with db.connection('analytics'):
    // database.connections.analytics = { url: env.required('ANALYTICS_DATABASE_URL') }
})
```

So the files change nothing until you edit them, and the defaults stay the framework's. Laravel copies its defaults into your application on the day you create it, and they stay there after an upgrade; a Mimar application gets the new default of a later version, unless it set a value of its own in `.env` or in its function.

## Changing a framework section

Most settings are a line in `.env`. Edit a section's function for what a variable cannot express, such as a second database connection or a mailer of your own, or to give a setting this application's own default:

```ts
import { defineConfig } from 'mimarjs'

export default defineConfig('server', (server, env) => {
    server.trustedProxies = [...server.trustedProxies, ...env.list('LOAD_BALANCERS')]
    server.shutdownTimeout = env.duration('SERVER_SHUTDOWN_TIMEOUT', '60s')
})
```

The function receives the section as the environment built it, and changes it in place; `SERVER_SHUTDOWN_TIMEOUT` still wins over the default of 60 seconds above, because the function reads it. The section name is checked by the compiler, and so is every value. The framework's settings are read with `config()`: `config().app.name`, `config().server.port`.

Every export of every file in `config/` is read at startup, so the file names are a convention: a change to the `server` section works from any file. `npx mimar about` lists the files that define or change settings.

### Publishing a section

The ten files are the sections most applications change. The others have a file only when you ask for one: `npx mimar config:publish <section>` writes `config/<section>.ts`, with the same table and an example, and changing nothing until you edit it.

```bash
npx mimar config:publish server
npx mimar config:publish --all
```

| Section | Holds | Guide |
| --- | --- | --- |
| `broadcasting` | The connections events are broadcast through | [Broadcasting](broadcasting.md) |
| `feature` | Where feature flag values are kept | [Feature flags](feature-flags.md) |
| `hash` | How much work hashing a password takes | [Hashing](hashing.md) |
| `inertia` | History encryption and server-side rendering | [Inertia](inertia.md) |
| `redis` | The Redis connections | [Redis](redis.md) |
| `reverb` | The WebSocket server and the application it serves | [WebSockets](websockets.md) |
| `server` | Where `serve` listens, its processes, the trusted proxies | [Deployment](deployment.md) |
| `tracing` | Where spans are exported, and how they are sampled | [Tracing](tracing.md) |
| `vite` | Where Vite's development server writes its URL, and the build's folder | [Asset bundling](vite.md) |
| `workflow` | Where durable workflow runs are kept | [Workflows](workflows.md) |

`config:publish` never replaces a file: it stops with an error when the file exists, and `--all` keeps the ones that exist and writes the rest. `--force` replaces a file, and what you changed in it is lost. A file published by a later version lists that version's settings: to see what a new version added to a section, publish it again with `--force` and compare the file in git.

## Your own settings

A file in `config/` exports a section built from the environment. The application's settings for other services go in `config/services.ts`, beside the framework's `services` change:

```ts
import { defineConfig } from 'mimarjs'

export const services = defineConfig((env) => ({
    stripe: {
        key: env.required('STRIPE_KEY'),
        timeout: env.duration('STRIPE_TIMEOUT', '10s'),
    },
}))
```

Read it anywhere in the application by reference. The result is typed and frozen:

<!-- snippet -->
```ts
import { config } from 'mimarjs'
import { services } from 'app/config/services'

const key = config(services).stripe.key
```

`env` reads typed values: `string`, `number`, `boolean`, `enum`, `duration`, `bytes`, `list`, `url`, `required`, `has`. An empty value counts as unset.

The framework's `services` section is another one: `config().services.github` is GitHub's OAuth client, and `config(services)` is yours.

## Seeing the values

`npx mimar config:show <section>` prints a section's values as `config()` reads them, each with the variable it comes from:

```
  database                              Value                     Variable
  ────────────────────────────────────  ────────────────────────  ────────────────────
  default                               default
  connections.default.driver            sqlite                    DB_CONNECTION
  connections.default.url               undefined                 DATABASE_URL
  connections.default.host              undefined                 DB_HOST
  …
  connections.default.poolTimeout       10 seconds                DB_POOL_TIMEOUT
```

The section may be a framework section or one of your own, named as the file in `config/` exports it (`config:show services` shows both the framework's `services` and yours). Secrets are hidden: `APP_KEY`, passwords, keys, tokens, client secrets and other values named like secrets show as `[hidden]`, header values too, and a URL shows `****` in place of its password (or of a user name standing alone, as a DSN's key does) and of secret query values: `postgres://shop:****@db.internal:5432/shop`. A secret that is not set shows as `undefined`, `null` or `''`, so you can see it is missing.

`--json` writes a list with one entry per source of the section, which is what tools and coding agents should read:

```json
[
    {
        "section": "database",
        "source": "framework",
        "values": { "default": "default", "connections": { "default": { "driver": "sqlite", "poolTimeout": "PT10S" } } },
        "variables": { "connections.default.driver": ["DB_CONNECTION"], "connections.default.url": ["DATABASE_URL"] }
    }
]
```

An entry for your own section has the file as its `source` and no `variables`. A duration is written in ISO 8601 (`PT10S`). An unknown section is an error that lists the sections there are. `config:show` runs even when the environment is incomplete, so it can show what is missing.

## Seeing the application

`npx mimar about` shows what the application is made of:

```
  Environment
  ────────────────  ─────────────────────
  Application name  Shop
  Mimar             0.0.1-alpha.1
  Node              v26.14.0
  TypeScript        7.0.2
  Environment       local
  Debug             yes
  URL               http://localhost:8000
  Maintenance       no
  Time zone         UTC
  Locale            en
  Tracing           no

  Drivers
  ────────────  ────────
  Broadcasting  null
  Cache         database
  Database      sqlite
  …
```

| Section | Shows |
| --- | --- |
| Environment | The versions of Mimar, Node and TypeScript; the environment, debug mode, URL, time zone and locale; whether the application is [down for maintenance](errors.md#maintenance-mode) and whether it is [traced](tracing.md) |
| Cache | Whether [discovery is cached](deployment.md#optimization) by `mimar optimize` |
| Drivers | The driver of each subsystem: broadcasting, cache, database, features, logs, mail, queue, session, storage, workflows |
| Providers | The service providers, in order |
| Services | Each container binding, its lifetime, the provider that made it, and whether it was built |
| Config | The files in `config/` that define or change settings |
| Discovered | The models, jobs, events, listeners, commands, workflows, features, migrations, mail, notifications, scheduled tasks, ticks, factories and seeders found, with their files |
| Routes, Commands | How many there are |
| Problems | What would stop the application from starting |

Packages add sections of their own ([Service providers](providers.md#a-section-of-about)). `--only=environment,drivers` shows only those sections, and `--json` writes the whole as JSON, which is what tools and coding agents should read. `about` runs even when the environment is incomplete, so it can show what is missing.

## Precedence

Lowest first: defaults from the environment → each service provider's `config` hook (package defaults) → your `config/` files. Then everything is checked and frozen. Application code never reads `process.env`.

## Coming from Laravel

`config/` has Laravel's ten files, with two renamed: `filesystems.php` is `storage.ts` and `logging.php` is `log.ts`. They list each setting's variable and default, as Laravel's comments do, but they do not hold the values: the framework does, and reads every value from the environment. So a file holds only what you change, and a new default reaches your application with the upgrade that brings it. The sections a new application leaves out, as Laravel leaves out `broadcasting.php` and `hashing.php`, come from `npx mimar config:publish <section>`, as from `php artisan config:publish`, and `npx mimar config:show database` is `php artisan config:show database`.

`config('app.name')` with a string is `config().app.name`, checked by the compiler. `config('services.stripe.key')` is `config(services).stripe.key`, for a section of your own.
