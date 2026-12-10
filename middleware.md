# Middleware

Middleware runs around a handler: code before `await next(request)` runs before it, code after sees the finished response. A middleware is a function; one that takes options is made with `defineMiddleware`.

```ts
import { abort } from 'mimarjs'
import { defineMiddleware } from 'mimarjs/http'

export const requireApiKey = defineMiddleware(
    (expected: string) => async (request, next) => {
        if (request.header('x-api-key') !== expected) abort(401, 'A valid X-Api-Key header is required.')
        const response = await next(request)
        return response.header('x-checked', 'api-key')
    },
    'requireApiKey',
)
```

Attach it to a route or a group:

<!-- setup
import type { Handler } from 'mimarjs/http'
import type { Router } from 'mimarjs/routing'
import * as posts from 'app/http/handlers/posts'
import { requireApiKey } from 'app/http/middleware/require-api-key'
declare const route: Router
declare const greetings: { store: Handler }
declare const open: { show: Handler }
-->
```ts
route.post('/greetings', greetings.store).middleware(requireApiKey('secret'))
route.group({ middleware: [requireApiKey('secret')] }, (route) => {
    route.get('/posts', posts.index)
})
route.get('/open', open.show).without(requireApiKey)
```

`defineMiddleware(make, label?)` returns a `MiddlewareFactory`: calling it with options gives the middleware, and it tags what it makes, so `.without(requireApiKey)`, the stack methods below and `npx mimar route:list` can tell the middleware from its options. A plain `(request, next) => …` function is a middleware too, but only that very function can be named in `.without()` or `replace()`. The `label` is the name `route:list` shows; without one, the name of the function you gave it, or `middleware`.

## The stacks

Every request passes the `global` stack, then its group's stack (`web` or `api`), then its route's middleware. Adjust the stacks in `bootstrap/app.ts`:

<!-- setup
import { cors, type Middleware, type MiddlewareConfig } from 'mimarjs/http'
import { requireApiKey } from 'app/http/middleware/require-api-key'
declare const trackVisits: Middleware
declare const builder: { withMiddleware(configure: (middleware: MiddlewareConfig) => void): unknown }
builder
/* sample */
-->
```ts
.withMiddleware((middleware) => {
    middleware.web.append(trackVisits)
    middleware.global.replace(cors, cors({ origins: ['https://app.example.com'] }))
    middleware.api.prepend(requireApiKey('secret'))
})
```

`middleware` is a `MiddlewareConfig` with three `MiddlewareStack`s: `global`, `web` and `api`. A service provider reaches the same object as `app.middleware()`. Stacks offer `append`, `prepend`, `remove`, `replace`, `before(target, …)` and `after(target, …)`, which each return the stack, and `has(target)` and `list()` to look. A target is the factory itself (`cors`), whatever options it was made with, or a middleware function. A target that is not in the stack fails at boot with `E_MIDDLEWARE_NOT_IN_STACK`, naming what the stack holds.

`isMiddleware(middleware, target)` is the match the stacks and `.without()` use, `factoryOf(middleware)` gives the factory a middleware was made by (or `undefined`), and `middlewareName(middleware)` the name `route:list` shows. They are for a package that reads or reorders stacks.

## Built-in middleware

| Middleware | Where | Does |
| --- | --- | --- |
| `securityHeaders(options?)` | global | `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`; HSTS on https. `{ hsts: false }` leaves HSTS out, `{ frameOptions: 'DENY' }` or `false` changes the frame header |
| `trustHosts(hosts)` | global, except in `local` and `testing` | 400 for a host that is not `APP_URL`'s or one of its subdomains ([Hosts](#hosts)) |
| `cors(options)` | global | Cross-origin requests to `/api/*` from any origin, preflight included ([CORS](#cors)) |
| `maintenance(options)` | global | 503 while `npx mimar down` is in effect ([Maintenance mode](#maintenance-mode)) |
| `spoofMethod()` | global | Routes a form POST with `_method` as PUT, PATCH or DELETE |
| `encryptCookies(options?)` | web | Decrypts incoming cookies and encrypts outgoing ones; `{ except: ['theme'] }` names cookies to leave as they are |
| `startSession()` | web | Loads the session and saves it after the response ([Session](session.md)) |
| `csrf(options)` | web | Refuses forms sent from other sites ([CSRF protection](csrf.md)) |
| `throttle(limit)` | route | 429 past the limit ([Rate limiting](rate-limiting.md)) |
| `validateSignature()` | route | 403 unless the URL was signed with `signedRoute` |
| `authenticate()`, `guest()`, `verified()` | route | Signed-in users only, guests only, verified users only ([Authentication](authentication.md#protecting-routes)) |
| `authVia(resolve)` | route | Signs in the user a request's token names, for that request ([Authentication](authentication.md#api-tokens)) |

The [health route](health.md) (`routing.health('/up')`) is answered before any middleware. It, and the answers made before the global stack runs (501 for an unknown method, 400 for a malformed request line or `Host`), carry the headers `securityHeaders()` sets by default, without HSTS: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` and `X-Frame-Options: SAMEORIGIN`.

## Hosts

`trustHosts(hosts)` answers 400 to a request for a host not in its list. `example.com` is that host only; `*.example.com` is any of its subdomains, not `example.com` itself. The global stack has `trustHosts([host, '*.' + host])` for `APP_URL`'s host in every environment except `local` and `testing`, so links built from the request's host can only name your site. An `APP_URL` that is not a URL with a host (`shop.example.com`), or whose host cannot be matched, such as one ending in a dot (`https://shop.example.com.`), stops the application at boot with `E_INVALID_APP_URL`. To serve one host and no subdomains, replace it:

<!-- setup
import type { MiddlewareConfig } from 'mimarjs/http'
declare const middleware: MiddlewareConfig
-->
```ts
import { trustHosts } from 'mimarjs/http'

middleware.global.replace(trustHosts, trustHosts(['shop.example.com']))
```

## CORS

`cors()` takes `paths` (default `/api/*`), `origins` (default `*`, any), `methods`, `headers`, `exposedHeaders`, `credentials` and `maxAge`. With `credentials: true`, name the origins: `cors({ origins: ['https://app.example.com'], credentials: true })`. Credentials with `*`, given or by default, throw when the middleware is made, because any site could then read responses made with the visitor's cookies.

With a list of origins, every answer on those paths carries `Vary: Origin`, refused origins and requests without an `Origin` included, added to any `Vary` the response already has. A shared cache then keeps the answer for each origin apart.

## Maintenance mode

`npx mimar down` writes a file, and the `maintenance()` middleware in the global stack answers 503 while it exists, with the `503.ts` page of [Error handling](errors.md#maintenance-mode). The application's `MaintenanceMode` is that file: `active()` says whether the application is down, `data()` gives what `down` wrote (`time`, `secret`, and `retry` for the `Retry-After` header; a `MaintenanceState`), and `activate(state)` and `deactivate()` do what `down` and `up` do. A running server rereads the file at most once a second, so `down` in another process takes effect within a second, and `activate()` in the same process at once. `readMaintenance(file)` reads a file without the class.

To leave paths up, or to watch another file, replace the built-in middleware:

<!-- setup
import type { MiddlewareConfig } from 'mimarjs/http'
declare const middleware: MiddlewareConfig
-->
```ts
import { maintenance } from 'mimarjs/http'

middleware.global.replace(maintenance, maintenance({ file: 'storage/framework/down', except: ['/status'] }))
```

`maintenance()` takes the application's `{ mode }` or a `{ file }`, and `except` paths, with `*` wildcards, that stay up. A visitor who opens `/<secret>`, when `down` was given a secret, gets a cookie that lets that browser in for 12 hours.

## Reference

From `mimarjs/http`:

| Name | What it does |
| --- | --- |
| `defineMiddleware(make, label?)` | Makes a middleware factory; see [the top](#middleware) |
| `isMiddleware(middleware, target)`, `factoryOf(middleware)`, `middlewareName(middleware)` | Whether a middleware is a target, the factory that made it, and the name `route:list` shows; see [The stacks](#the-stacks) |
| `MiddlewareConfig` | The three stacks, `global`, `web` and `api`, that `.withMiddleware()` and `app.middleware()` give |
| `MiddlewareStack` | One stack: `append`, `prepend`, `remove`, `replace`, `before`, `after`, `has` and `list` |
| `MaintenanceMode` | The file `npx mimar down` writes, as an object; see [Maintenance mode](#maintenance-mode) |
| `readMaintenance(file)` | The `MaintenanceState` in a file, or `null` when the application is up |
| `securityHeaders`, `trustHosts`, `cors`, `maintenance`, `spoofMethod`, `encryptCookies`, `csrf`, `throttle`, `validateSignature` | The factories of the [table above](#built-in-middleware), for `.without()` and the stack methods |

| Type | Describes |
| --- | --- |
| `MiddlewareFactory` | What `defineMiddleware` returns: a function from options to a middleware, with a `label` |
| `CorsOptions` | What `cors()` takes: `paths`, `origins`, `methods`, `headers`, `exposedHeaders`, `credentials` and `maxAge`; see [CORS](#cors) |
| `MaintenanceState` | What `down` writes: `time` (epoch milliseconds), `secret` and `retry` (seconds) |

## Coming from Laravel

There are no string aliases such as `'throttle:60,1'`: middleware is a function with typed options, and `.without(factory)` replaces `withoutMiddleware`.
