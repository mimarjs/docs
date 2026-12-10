# Health checks

A load balancer, a container platform or an uptime monitor asks the application whether it is well before sending it traffic. The health route answers. On its own it answers whenever the application is running; with checks, it also asks the database, the cache, the queue and anything else the application cannot work without.

## The health route

`bootstrap/app.ts` names it:

```ts
import { Application } from 'mimarjs'
import type { Router } from 'mimarjs/routing'

const web = (route: Router) => {
    route.redirect('/home', '/')
}

export const app = Application.configure({ basePath: `${import.meta.dirname}/..` })
    .withRouting((routing) => {
        routing.web(web).health('/up')
    })
    .create()
```

It answers `200 {"status":"up"}`. The kernel answers it before any middleware, so sessions, CSRF, maintenance mode and tracing never touch it: a load balancer keeps an application that is [down for maintenance](errors.md#maintenance-mode), and its probes do not fill the trace store.

## Checks

A second argument adds checks:

```ts
import { Application } from 'mimarjs'
import { check } from 'mimarjs/health'
import type { Router } from 'mimarjs/routing'

const web = (route: Router) => {
    route.redirect('/home', '/')
}

export const app = Application.configure({ basePath: `${import.meta.dirname}/..` })
    .withRouting((routing) => {
        routing.web(web).health('/up', [
            check.database(),
            check.cache(),
            check.queue({ maxSize: 1000 }),
            check('billing', async (signal) => (await fetch('https://billing.internal/up', { signal })).ok),
        ])
    })
    .create()
```

The billing check fails when billing's own health route does not answer with a 2xx status. When a check fails, the route answers `503` with the names of those that failed:

```json
{ "status": "down", "failed": ["database"] }
```

The answer names the checks and nothing more. Why a check failed goes to the [log](logging.md), as an error with the check's name in `healthCheck`, where you can read it and a caller cannot.

| Check | Fails when |
| --- | --- |
| `check.database({ connection })` | `select 1` fails on the default connection, or on `connection` |
| `check.cache({ store })` | the default store, or `store`, does not give back a value it was just given |
| `check.queue({ connection, queue, maxSize })` | the queue cannot be read, or holds more than `maxSize` jobs |
| `check.redis({ connection })` | `PING` fails on the default Redis connection, or on `connection` |
| `check(name, fn)` | `fn` throws, rejects or returns `false` |

Each check is named for what it checks: `database`, or `database:analytics` when it names a connection; `queue:redis/emails` for a queue on a connection. `name` gives it another name.

Checks run in the application, like a request: your own can resolve services, query the database and read the configuration. They run concurrently.

A provider adds checks the same way, and the checks added for the route add up. A package's provider can check the service it brings:

```ts
import { defineProvider, resolve } from 'mimarjs'
import { check } from 'mimarjs/health'

export class Search {
    async ping(): Promise<void> {}
}

export const SearchServiceProvider = defineProvider({
    name: 'search',
    register(app) {
        app.singleton(Search, () => new Search())
        app.routing().health('/up', [check('search', () => resolve(Search).ping(), { timeout: '5s' })])
    },
})
```

## Timeouts

A check that has not finished after 2 seconds fails, so a database that stopped answering makes the route answer `503` in 2 seconds rather than leave the probe hanging. `timeout` changes it, as the search check above does.

A check of your own receives an `AbortSignal` that aborts when its time is up, as the billing check above does: pass it on to what you call, so the call stops too.

## One run a second

The checks' result is reused for one second, on the application's clock, and probes that arrive while the checks run wait for that same run. A hundred probes a second cost one round of checks a second, so a storm of probes cannot overload the database the checks ask.

## Testing

A [test](testing.md) asks the route like any other:

```ts
import { test } from 'app/tests/setup'

test('the application is healthy', async (app) => {
    const response = await app.get('/up')
    response.assertOk().assertJson({ status: 'up' })
})
```

`app.travel('1s')` moves past the second a result is reused for, so the next request runs the checks again.

## Reference

From `mimarjs/health`:

| Name | What it does |
| --- | --- |
| `check(name, run, options?)` | A check of your own: fails when `run` throws, rejects or returns `false` |
| `check.database(options?)`, `check.cache(options?)`, `check.queue(options?)`, `check.redis(options?)` | The built-in checks, in the table above |
| `HealthCheckFailedError` | Throw it from a check that found what it checks unwell. Its message goes to the log, never to the caller |

| Type | Describes |
| --- | --- |
| `HealthCheckOptions` | What every check takes: `name` (what the route lists when it fails) and `timeout` (`'2s'` by default) |
| `HealthCheck` | A check, as `routing.health()` takes it |

## Coming from Laravel

The route is Laravel's `health: '/up'` in `bootstrap/app.ts`, answering with JSON instead of a page. Laravel leaves the checks to a `DiagnosingHealth` listener that throws, or to a package; here they are the second argument, with built-in checks for the database, the cache, the queue and Redis, a timeout for each, and the one-second reuse.
