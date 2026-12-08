# Configuration

Every framework setting has a default and an environment variable, and the defaults run with no infrastructure at all. You set what differs in `.env`. Settings the environment cannot express, and your own settings, go in the `config/` folder.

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

## Your own settings

A file in `config/` exports a section built from the environment:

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

## Changing a framework section

A file named after a framework section changes it in code:

```ts
import { defineConfig } from 'mimarjs'

export default defineConfig('server', (server, env) => {
    server.trustedProxies = [...server.trustedProxies, ...env.list('LOAD_BALANCERS')]
})
```

The section name is checked by the compiler. The framework's own settings are read with `config()`: `config().app.name`, `config().server.port`.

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

There is one small `config/` folder instead of ten files that mostly read `env()`. `config('app.name')` with a string is `config().app.name`, checked by the compiler.
