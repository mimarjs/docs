# Service providers

A service provider is where an application, or a [package](packages.md), registers what it brings: container bindings, routes, middleware, commands, drivers and startup checks. The application's own provider is `app/providers/app-service-provider.ts`.

```ts
import { defineProvider } from 'mimarjs'

export const AppServiceProvider = defineProvider({
    name: 'app',

    register(app) {
        // Bind services and register routes, commands and drivers. Nothing can be resolved yet.
        app.routing().health('/health')
    },

    async boot(app) {
        // Every provider has registered. Resolve services and check what must be true at startup.
        if (app.config.app.environment === 'production' && app.config.app.debug) {
            throw new Error('Debug mode is on in production.')
        }
    },
})
```

List providers in `bootstrap/app.ts`, packages first and your own last: `.withProviders([BillingServiceProvider, AppServiceProvider])`.

## The three hooks

They run phase by phase across all providers: every `config`, then every `register`, then every `boot`.

| Hook | Receives | Use |
| --- | --- | --- |
| `config(config, env)` | the configuration while it can still change | A package's defaults; add a package section with `config.add(section)` |
| `register(app)` | the registrar | Bind services; add routes, middleware, commands, log channels. Configuration is final; nothing can be resolved |
| `boot(app)` | the application | Resolve services and run startup checks. May be async; an error stops startup and names the provider |

## What the registrar offers

The `app` a provider's `register` receives is a `Registrar`:

| Call | Adds |
| --- | --- |
| `app.singleton`, `app.bind`, `app.instance` | services |
| `app.config` | the configuration, to decide what to register |
| `app.routing()`, `app.middleware()`, `app.exceptions()` | the objects `withRouting`, `withMiddleware` and `withExceptions` receive |
| `app.add(...definitions)` | commands, jobs, events, listeners, workflows, features, seeders, factories, ticks and schedules kept outside the convention folders |
| `app.cache().extend(name, factory)`, and the same on `session()`, `queue()`, `mail()`, `storage()`, `broadcast()`, `workflow()`, `feature()`, `notification()`, `log()` and `db()` | a driver ([Packages](packages.md#drivers)) |
| `app.migrations().add(directory)` | migrations that run with the application's, ordered by file name |
| `app.head().defaults(data)` | the [head tags](views.md#head-tags) every page starts from |
| `app.validation()` | [validation rules by name](validation.md#rules-by-name), [messages in other languages](validation.md#messages-in-other-languages) and the [password defaults](validation.md#password-defaults) |
| `app.routing().assets(directory)` | built frontend files, served at `/vendor/<provider name>/` ([Packages](packages.md#frontend-files)) |
| `app.routing().health(path, checks)` | [health checks](health.md#checks) for the health route |
| `app.about(section, values)` | a section of `mimar about` ([below](#a-section-of-about)) |
| `app.optimizes({ optimize, clear, key })` | commands that `mimar optimize` and `mimar optimize:clear` run ([below](#optimizing)) |

A later registration of the same key replaces the earlier one, so the application's provider, listed last, can replace a package's binding, driver, command or error renderer. Two jobs, events or other definitions of one name stop startup instead ([Packages](packages.md#order-and-precedence)).

## A section of about

`npx mimar about` [describes the application](configuration.md#seeing-the-application). A package adds what someone debugging it needs to know:

```ts
import { defineProvider } from 'mimarjs'

export const BillingServiceProvider = defineProvider({
    name: 'billing',
    register(app) {
        app.about('Billing', () => ({ Gateway: app.config.app.environment === 'production' ? 'stripe' : 'sandbox', Version: '1.2.0' }))
    },
})
```

The function runs when the command does; a plain object works too. In `--json`, the section is `billing` and its values `gateway` and `version`. A section named `Environment` or `Drivers` adds to that section. One named like one of the lists about shows (`Providers`, `Services`, `Config`, `Discovered`, `Routes`, `Commands`, `Problems`) stops startup with a message. A function that throws is listed among the problems, and the rest is shown.

## Optimizing

[`npx mimar optimize`](deployment.md#optimization) runs on every release, and `npx mimar optimize:clear` undoes it. A package that caches something of its own for production adds its commands to both:

```ts
import { defineProvider } from 'mimarjs'

export const IconsServiceProvider = defineProvider({
    name: 'icons',
    register(app) {
        app.optimizes({ optimize: 'icons:cache', clear: 'icons:clear' })
    },
})
```

They run after the framework's own tasks, in the order the providers are listed. The task is named after the provider (`icons`), or after `key` when given, so `--except=icons` skips it; a later call with the same key replaces the earlier one. Either command may be left out. A command that fails is shown with its output, the other tasks still run, and `optimize` exits with 1.

## Coming from Laravel

The same two phases as `register()` and `boot()`, written as an object instead of a class. Providers are never discovered: the list in `bootstrap/app.ts` is the whole startup sequence. `app.optimizes()` is Laravel's `$this->optimizes()`.
