# Packages

A package brings an application something it would otherwise write itself: a billing portal, a search engine, a cache store for another service. It is an ordinary npm package that depends on `mimarjs` and exports a [service provider](providers.md), the same kind of object as the application's own `AppServiceProvider`. Packages have no API of their own.

## Installing a package

It takes two steps. Install it:

```bash
npm install mimar-billing
```

Then list its provider in `bootstrap/app.ts`, before your own:

<!-- setup
import type { Provider } from 'mimarjs'
declare const AppServiceProvider: Provider
-->
```ts
import { Application } from 'mimarjs'
import { BillingServiceProvider } from 'mimar-billing'

export const app = Application.configure({ basePath: `${import.meta.dirname}/..` })
    // …
    .withProviders([BillingServiceProvider, AppServiceProvider])
    .create()
```

Providers are never discovered from `node_modules`. The list in `bootstrap/app.ts` is everything that runs at startup.

## Creating a package

Start a package with `create-mimar-package`:

```bash
npm create mimar-package@latest mimar-billing
```

`npx create-mimar-package@latest mimar-billing` does the same, and so do `pnpm create mimar-package`, `yarn create mimar-package` and `bun create mimar-package`. The folder is the package's name on npm. A scoped name such as `@acme/mimar-billing` makes the folder `mimar-billing`.

Every package gets a provider, its options function, a configuration section and a service. The command asks which of these to add:

| Part | What it writes |
| --- | --- |
| `http` | A page with a view the application can replace, a webhook outside the web group, middleware on the web group, an error rendered as a 401, head defaults |
| `database` | A migration and a model |
| `definitions` | A job, an event and a listener, a command, a schedule, a workflow, a feature flag, a seeder, a tick |
| `driver` | A cache store, tested with the conformance suite |
| `assets` | Frontend files, served at `/vendor/billing/` |
| `pages` | An Inertia page, and the install command that copies it into the application |
| `health` | A check on the application's health route |

For `mimar-billing` it writes `BillingServiceProvider` and `billing(options)` in `src/provider.ts`. It also writes `billingConfig`, read from `BILLING_KEY` and `BILLING_GREETING`, and a `Billing` service. Each part comes with its tests, run against a fixture application in `tests/fixture/`. The provider's name is the package's name without its scope and `mimar-` prefix, here `billing`. `--provider` chooses another. The command then installs the dependencies and makes a Git repository with a first commit.

For scripts and CI, flags answer the questions: `--with http,database` (or `all`, or `none`), `--provider`, `--pm pnpm`, `--no-install`, `--no-git`, and `--no-interaction` to ask nothing. With `npm create`, flags go after `--`: `npm create mimar-package@latest mimar-billing -- --with all`. `npx create-mimar-package@latest --help` lists them all.

In the package:

```bash
npm test        # the tests, against the fixture application
npm run build   # src/ compiled to dist/, with declarations
npm pack        # mimar-billing-0.1.0.tgz, as npm publish would make it
```

To try the package in an application, install that tarball: `npm install ../mimar-billing/mimar-billing-0.1.0.tgz`. Do not install the folder itself. npm links a folder, and the application would load the package's own copy of `mimarjs` beside its own.

## Writing a package

A package's provider registers what it brings, as the application's provider does:

```ts
import { config, defineConfig, defineProvider } from 'mimarjs'
import { defineCommand } from 'mimarjs/console'
import { type HttpRequest, json } from 'mimarjs/http'
import { defineSchedule } from 'mimarjs/schedule'

export const billingConfig = defineConfig((env) => ({
    key: env.string('BILLING_KEY', ''),
    currency: env.enum('BILLING_CURRENCY', ['usd', 'eur'], 'usd'),
}))

export class BillingClient {
    readonly key: string

    constructor(key: string) {
        this.key = key
    }
}

export async function portal(_request: HttpRequest) {
    return json({ currency: config(billingConfig).currency })
}

export const syncInvoices = defineCommand({
    name: 'billing:sync',
    description: 'Fetch the invoices the gateway has made.',
    run: ({ io }) => io.line('Synced.'),
})

export const billingSchedule = defineSchedule((schedule) => {
    schedule.command(syncInvoices).daily()
})

export const BillingServiceProvider = defineProvider({
    name: 'billing',

    config(settings) {
        settings.add(billingConfig)
    },

    register(app) {
        app.singleton(BillingClient, () => new BillingClient(config(billingConfig).key))
        app.routing().web((route) => {
            route.get('/billing/portal', portal)
        })
        app.migrations().add(new URL('../database/migrations', import.meta.url))
        app.add(syncInvoices, billingSchedule)
    },

    boot(app) {
        if (app.config.app.environment === 'production' && app.resolve(BillingClient).key === '') {
            throw new Error('BILLING_KEY is missing.')
        }
    },
})
```

The application uses what the package exports: `resolve(BillingClient)` anywhere, `route(portal)` for a link, `config(billingConfig)` for its settings.

## What a provider can contribute

| Contribution | How | Notes |
| --- | --- | --- |
| A configuration section | `config.add(section)` in `config`, with a section made by `defineConfig` | Read with `config(section)`. A default for a framework section is set on `config` directly, and the application's `config/` files still win |
| Services | `app.singleton`, `app.bind`, `app.instance` | The package exports the key. A service with `close()` is closed on shutdown |
| Routes | `app.routing().web(file)`, `.api(file)`, `.routes(file)` | Export the handlers, so the application can link to them with `route(handler)` |
| Middleware | `app.middleware()` | Export the middleware so the application can put it on its own routes |
| Migrations | `app.migrations().add(directory)` | They run with the application's, ordered by file name. A published package ships them compiled to `.js` |
| Models | exported from the package | |
| Jobs, events, listeners, commands, workflows, features, seeders, factories, ticks, schedules | `app.add(...definitions)` | Start every name with the package's (`billing.charge`, `billing:sync`) |
| Drivers | `extend(name, factory)` on `app.cache()`, `session()`, `queue()`, `mail()`, `storage()`, `broadcast()`, `workflow()`, `feature()`, `notification()`, `log()`, `db()`; social login providers on `app.socialite()` | Check each with its [conformance suite](#drivers); a social login provider is tested against its provider's answers ([Social login](socialite.md#adding-a-provider)) |
| Error rendering | `app.exceptions()` | Render the package's errors with the right status |
| Head defaults | `app.head().defaults(data)` | |
| Validation rules, messages in other languages, password defaults | `app.validation().rule(name, rule)`, `.messages(locale, messages)`, `.passwords(() => rule)` | Declare a rule's name in `CustomRules` so the application's inputs can use it: [Validation](validation.md#rules-by-name) |
| Views and mail | exported functions | The application passes its own through the provider's [options](#options) |
| Frontend files | `app.routing().assets(directory)` | Served at `/vendor/<name>/`, [below](#frontend-files) |
| Inertia pages | an install command the application runs once | [Below](#pages-the-application-copies) |
| Health checks | `app.routing().health(path, checks)` | Added to the application's [health route](health.md) |
| Tracing | `app.tracing().processor(processor)`, `.withoutExporter()` | Hands the application's spans to the package's processor, such as an OpenTelemetry bridge |
| A section of `mimar about`, optimize commands | `app.about()`, `app.optimizes()` | [Service providers](providers.md#a-section-of-about) |

A provider cannot choose the session guard or replace the HTTP kernel.

## Order and precedence

Each phase runs for every provider in the listed order: every `config`, then every `register`, then the application's `withRouting`, `withMiddleware` and `withExceptions`, then every `boot`. The application's `config/` files run after every provider's `config`.

What is registered later wins, so with the application's provider listed last, the application has the last word:

| What | When two register it |
| --- | --- |
| A binding, a driver | The later one replaces the earlier |
| A command | The later one replaces the earlier, and the schedule runs the replacement |
| An error renderer for one class | The later one replaces the earlier |
| A job, event, listener, workflow, feature, seeder, factory or tick of one name | Startup stops, and the message names both providers |
| A route of one method and path | Startup stops, as for any route conflict |
| Two providers of one name | Startup stops |

An error thrown by `register` or `boot` stops startup, and the message names the provider. `npx mimar about` lists a package's definitions as `app.add() in the "billing" provider`.

## Options

A package that lets the application choose something exports a function that returns its provider:

```ts
import { defineProvider, type Provider } from 'mimarjs'
import { view } from 'mimarjs/http'
import { type Html, html } from 'mimarjs/view'

export type InvoiceView = (invoice: { number: string }) => Html

const invoiceView: InvoiceView = (invoice) => html`<h1>Invoice ${invoice.number}</h1>`

export interface BillingOptions {
    /** The view invoices are rendered with. */
    invoiceView?: InvoiceView
}

export function billing(options: BillingOptions = {}): Provider {
    const render = options.invoiceView ?? invoiceView
    return defineProvider({
        name: 'billing',
        register(app) {
            app.routing().web((route) => {
                route.get('/billing/invoice', () => view(render, { number: 'INV-1' }))
            })
        },
    })
}

export const BillingServiceProvider = billing()
```

The application lists `billing({ invoiceView: myInvoice })`. Options are for choices made in code. Secrets and values that change between environments stay in the environment, read by the package's configuration section.

## Frontend files

A package with built CSS, JavaScript or images serves them from its provider:

<!-- setup
import type { Registrar } from 'mimarjs'
declare const app: Registrar
-->
```ts
app.routing().assets(new URL('../dist', import.meta.url))
```

The files are served at `/vendor/<provider name>/`, so `dist/portal.css` is `/vendor/billing/portal.css`. The application needs no build step for them. Link to one with `vendorAsset`:

<!-- setup
import { html } from 'mimarjs/view'
-->
```ts
import { vendorAsset } from 'mimarjs/routing'

html`<link rel="stylesheet" href="${vendorAsset('billing', 'portal.css')}" />`
```

The link carries a hash of the file's content: `/vendor/billing/portal.css?id=3f2a9c1e8b7d6a54`. A request with that hash is cached by browsers for a year. Without it, the file is cached for an hour. Links point at `ASSET_URL` when it is set. With `APP_DEBUG` on, the file is hashed again for every link, so a rebuilt file gets a new link.

To change one of a package's files, the application puts its own at the same path under `public/vendor/billing/`. It is served, and linked, in place of the package's.

Files and folders whose names start with a dot are not served, and neither is any path that leads out of the folder. Startup stops when the folder does not exist, when `assets()` is called outside a provider (the application's own files go in `public/`), or when the provider's name cannot be part of a URL. `vendorAsset` throws for a name that serves no files and for a file that is not there, so a typo is found on the first page that uses it.

## Pages the application copies

Inertia pages are part of the application's interface, which the application changes and builds itself. A package ships their sources, and a command copies them into the application once:

```ts
import { defineInstallCommand } from 'mimarjs'

export const installBilling = defineInstallCommand({
    name: 'billing:install',
    description: 'Copy the billing pages into resources/js/pages/billing.',
    files: [{ from: new URL('../pages', import.meta.url), to: 'resources/js/pages/billing' }],
    next: 'Link to the portal with route(portal).',
})
```

The provider adds it with `app.add(installBilling)`, and the application runs it:

```bash
npx mimar billing:install
```

Each `from` is a file or a folder of the package, and `to` is a path in the application. The command lists each file it writes, then prints `next`. If any file is already there, it writes nothing and names them; `--force` replaces them. Files whose names start with a dot are not copied. From then on the pages belong to the application: upgrading the package does not change them.

## Drivers

A package that adds a driver registers it with `extend` on the registry, then checks it with the same tests the framework's own drivers pass. The suites are in `mimarjs/testing/conformance`:

| Registry | Suite |
| --- | --- |
| `app.cache()` | `testCacheStore(name, factory, options)` ([Cache](cache.md)); `options` is `CacheConformanceOptions` |
| `app.session()` | `testSessionDriver(name, factory, options)` ([Session](session.md)); `options` is `SessionConformanceOptions` |
| `app.queue()` | `testQueueDriver(name, factory, options)` ([Queues](queues.md)); `options` is `QueueConformanceOptions` |
| `app.mail()` | `testMailTransport(name, setup, options)` ([Mail](mail.md)); `options` is `MailConformanceOptions` |
| `app.storage()` | `testDiskDriver(name, factory, options)` ([File storage](storage.md)); `options` is `DiskConformanceOptions` |
| `app.feature()` | `testFeatureStore(name, factory, options)` ([Feature flags](feature-flags.md)); `options` is `FeatureConformanceOptions` |
| `app.workflow()` | `testWorkflowStore(name, factory, options)` ([Workflows](workflows.md)); `options` is `WorkflowConformanceOptions` |
| `app.broadcast()` | `testBroadcastDriver(name, setup)` ([Broadcasting](broadcasting.md#your-own-driver)) |
| `app.db()` | `testDatabaseDriver(name, { connection, driver })`, and seven more suites for [database drivers](#database-drivers) |

A cache store, for example:

```ts
import { testCacheStore } from 'mimarjs/testing/conformance'
import { dynamoCacheStore } from '../src/index.ts'

testCacheStore('dynamo', dynamoCacheStore, { shared: true })
```

A cache store, a queue driver, a session driver and the others take a factory the suite calls itself. A suite that needs more says so in its options: `scope` runs each test inside a unit of work of an application, for a driver that needs one (`{ scope: (work) => app.scope(work) }`); `realTime: true` on `QueueConformanceOptions` and `clock: 'server'` on `CacheConformanceOptions` tell the suite that the service keeps its own time, so it waits for delays instead of moving the clock; `shared: false` says a store is kept in memory, so two stores do not see each other's entries.

### Drivers that read back

A mail transport and a broadcast driver send what a service receives, so their suites ask for a **harness**: the driver, and a function that reads back what the service got. The suite sends through the driver, then compares:

<!-- setup
import type { BroadcastDriver } from 'mimarjs/broadcast'
import type { MailTransport } from 'mimarjs/mail'
import type { DeliveredMail, ReceivedBroadcast } from 'mimarjs/testing/conformance'
declare const acmeTransport: MailTransport
declare const acmeBroadcastDriver: BroadcastDriver
declare function readTestInbox(): Promise<readonly DeliveredMail[]>
declare function readTestChannels(): Promise<readonly ReceivedBroadcast[]>
-->
```ts
import { testBroadcastDriver, testMailTransport } from 'mimarjs/testing/conformance'

testMailTransport('acme', () => ({
    transport: acmeTransport,
    delivered: readTestInbox,       // every message the service accepted, oldest first
}))

testBroadcastDriver('acme', () => ({
    driver: acmeBroadcastDriver,
    received: readTestChannels,     // every broadcast the service received, one entry per channel
}))
```

`MailTransportHarness` and `BroadcastDriverHarness` are what the functions return. Both may also have `run` (where a send works, such as inside an application's scope, for a transport that uses the HTTP client) and `close` (releases what the harness holds, after each test). A mail harness adds nothing else; a broadcast harness adds `accepts` for a driver that signs subscriptions. `delivered()` gives `DeliveredMail` objects, and `received()` gives `ReceivedBroadcast` ones. For a mail transport, `MailConformanceOptions` takes `failing`, a harness whose service refuses every message, to check that `send` rejects. `conformanceMessage(overrides)` makes the message the suite sends, with every field a test does not set left plain: use it in your own tests of the transport.

### Database drivers

A package that adds a database driver runs the suites a built-in driver passes. Each takes the database to test, as `{ connection, driver }`: `connection` is a URL or the separate fields of a test database, whose tables the suites create and drop, and `driver` is the driver's factory, which the suite uses instead of the built-in one for the connection's driver name:

<!-- setup
declare const url: string
-->
```ts
import {
    testDatabaseDriver,
    testFactories,
    testMigrator,
    testModels,
    testPagination,
    testQueryBuilder,
    testRelationships,
    testSchemaBuilder,
} from 'mimarjs/testing/conformance'
import { libsqlDriver } from '../src/index.ts'

const database = { connection: { url }, driver: libsqlDriver }

testDatabaseDriver('libsql', database)    // values survive a round trip, failures are classified, transactions behave
testQueryBuilder('libsql', database)      // the query builder's grammar
testSchemaBuilder('libsql', database)     // schema changes, read back through introspection
testMigrator('libsql', database)          // ordering, batches, locks, schema dumps
testModels('libsql', database)            // reads, writes, column types, hooks
testRelationships('libsql', database)     // loading, counting and querying through relationships
testPagination('libsql', database)        // page, simple and cursor pagination
testFactories('libsql', database)         // factories and seeders
```

`ConformanceDatabase` is the type of that argument, and `DatabaseConformanceOptions` the one `testDatabaseDriver` and `testQueryBuilder` take. Register the driver under a name of its own with `app.db().extend('libsql', () => libsqlDriver())`, [as the database guide shows](database.md#drivers).

A driver registered under a built-in name, such as `redis`, replaces the built-in one. Log channels and notification channels have no suite: a log channel writes lines, and a notification channel sends what its own service accepts.

## Testing a package

Test the package the way an application uses it: a small fixture application in the package's tests that lists its provider.

```ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Application } from 'mimarjs'
import { createTestApp } from 'mimarjs/testing'
import { BillingServiceProvider } from '../src/index.ts'

const setup = Application.configure({ basePath: `${import.meta.dirname}/fixture` }).withProviders([BillingServiceProvider])

test('the portal answers', async () => {
    const app = await createTestApp(setup.create(), { env: { BILLING_KEY: 'test' } })
    const response = await app.get('/billing/portal')
    response.assertOk()
    assert.equal(response.json<{ currency: string }>().currency, 'usd')
})
```

The fixture holds what an application would: `routes/`, `config/` files to check that they beat the package's defaults, and migrations to check that the package's interleave with them. Everything in [Testing](testing.md) works on it.

## Rules for package authors

1. Publish compiled `.js` files with `.d.ts` declarations, as ES modules only: Node does not strip types inside `node_modules`. Make `mimarjs` a peer dependency.
2. Keep no state in module variables. Keep it on a service in the container, so two applications in one process, as in tests, do not share it.
3. Read the environment only in a `defineConfig` section.
4. Use the application's clock, logger, cache and HTTP client, so the application's tests can fake them and its traces include the package's work.
5. Export the provider as `<Package>ServiceProvider` and give it a unique `name`. The name is also the folder its frontend files are served from.
6. Start the names of jobs, events, commands and the rest with the package's name.
7. Test with a fixture application, and run the conformance suite for every driver. `npm create mimar-package` sets up both.

## What it does not do

- No discovery of providers from `package.json`: an application lists each provider.
- No `vendor:publish`. Configuration is changed in a `config/` file, behaviour by registering again in the application's provider, views through options, and pages through an install command.
- No building of frontend files: a package serves files it built before publishing.
- No conformance suite for log channels or notification channels.

## Reference

From `mimarjs/testing/conformance`, the suites a driver package runs. Each call defines a group of tests on Node's test runner, so call it at the top of a test file.

| Name | What it does |
| --- | --- |
| `testCacheStore(name, factory, options?)`, `testSessionDriver(...)`, `testQueueDriver(...)`, `testDiskDriver(...)`, `testFeatureStore(...)`, `testWorkflowStore(...)` | The suite of a [driver](#drivers) in the table there |
| `testMailTransport(name, setup, options?)`, `testBroadcastDriver(name, setup)` | The suites of a mail transport and a broadcast driver, which read back what the service received |
| `testDatabaseDriver(name, options)` | The suite of a database driver: round trips of every value, failure classes, transactions |
| `testQueryBuilder(name, options)` | Every query builder feature on the database, compared with the answers the other databases give |
| `testSchemaBuilder(name, options)` | Every schema operation, read back through the builder's introspection |
| `testMigrator(name, options)` | The migrator: ordering, batches, the lock that keeps two runners apart, failed migrations and schema dumps |
| `testModels(name, options)` | Models: reads, every write, each column type, defaults, `updatedAt` and hooks |
| `testRelationships(name, options)` | Every kind of relationship, loaded, counted and queried through |
| `testPagination(name, options)` | `paginate()`, `simplePaginate()` and `cursorPaginate()` |
| `testFactories(name, options)` | Factories, states, sequences, `for()`, `has()`, `attach()` and seeders |
| `conformanceMessage(overrides?)` | The message the mail suite sends, with the fields a test does not set left plain |

| Type | Describes |
| --- | --- |
| `CacheConformanceOptions` | The options of `testCacheStore`: `clock`, `shared`, `scope`, `config` |
| `SessionConformanceOptions` | The options of `testSessionDriver`: `concurrent`, `scope`, `config` |
| `QueueConformanceOptions` | The options of `testQueueDriver`: `scope`, `config`, `database`, `redis`, `cache`, `realTime`, `unordered`, `clearRemovesReserved` |
| `DiskConformanceOptions` | The options of `testDiskDriver`: `keepsContentType`, `streamSize` |
| `FeatureConformanceOptions`, `WorkflowConformanceOptions` | The options of `testFeatureStore` and `testWorkflowStore`: `scope` |
| `MailConformanceOptions` | The options of `testMailTransport`: `failing` |
| `MailTransportHarness`, `DeliveredMail` | What the mail setup returns, and a message as it arrived |
| `BroadcastDriverHarness`, `ReceivedBroadcast` | What the broadcast setup returns, and a broadcast as the service received it |
| `DatabaseConformanceOptions`, `ConformanceDatabase` | The database to test: `connection` and, when it is not the built-in driver, `driver` |

## Coming from Laravel

A package's `ServiceProvider` is a `defineProvider` object, listed by hand where Laravel discovers it from `composer.json`. `mergeConfigFrom()` is `config.add(section)`, and `publishes()` for configuration has no counterpart: the application changes values in its `config/` files. `loadRoutesFrom()` is `app.routing().web(file)`, `loadMigrationsFrom()` is `app.migrations().add(directory)`, and `$this->commands([...])` is `app.add(...)`, which also takes jobs, events, listeners and the rest. `publishes()` for public assets becomes `app.routing().assets()`: the files are served from the package, and `vendorAsset()` is `asset('vendor/billing/…')` with a hash. `loadViewsFrom()` has no counterpart, since views are functions the package exports. Pages that Laravel starter kits copy are copied by an install command.
