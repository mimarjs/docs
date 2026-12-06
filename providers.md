# Service providers

A service provider is where an application, or a package, registers what it brings: container bindings, routes, middleware, commands, log channels and startup checks. The application's own provider is `app/providers/app-service-provider.ts`.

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

| Call | Adds |
| --- | --- |
| `app.singleton`, `app.bind`, `app.instance` | services |
| `app.config` | the configuration, to decide what to register |
| `app.routing()`, `app.middleware()`, `app.exceptions()` | the objects `withRouting`, `withMiddleware` and `withExceptions` receive |
| `app.add(...definitions)` | commands and ticks kept outside the convention folders |
| `app.log().extend(name, factory)` | a log channel |

A later registration of the same key replaces the earlier one, so the application's provider, listed last, can replace a package's binding.

## Coming from Laravel

The same two phases as `register()` and `boot()`, written as an object instead of a class. Providers are never discovered: the list in `bootstrap/app.ts` is the whole startup sequence.
