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

<!-- snippet -->
```ts
route.post('/greetings', greetings.store).middleware(requireApiKey('secret'))
route.group({ middleware: [requireApiKey('secret')] }, (route) => { … })
route.get('/open', open.show).without(requireApiKey)
```

## The stacks

Every request passes the `global` stack, then its group's stack (`web` or `api`), then its route's middleware. Adjust the stacks in `bootstrap/app.ts`:

<!-- snippet -->
```ts
.withMiddleware((middleware) => {
    middleware.web.append(trackVisits)
    middleware.global.replace(cors, cors({ origins: ['https://app.example.com'] }))
    middleware.api.prepend(requireApiKey('secret'))
})
```

Stacks offer `append`, `prepend`, `remove`, `replace`, `before(target, …)` and `after(target, …)`. A target is the factory itself (`cors`), whatever options it was made with.

## Built-in middleware

| Middleware | Where | Does |
| --- | --- | --- |
| `securityHeaders()` | global | `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`; HSTS on https |
| `trustHosts(hosts)` | global, except in `local` and `testing` | 400 for a host that is not `APP_URL`'s or one of its subdomains ([Hosts](#hosts)) |
| `cors(options)` | global | Cross-origin requests to `/api/*` from any origin, preflight included ([CORS](#cors)) |
| `maintenance()` | global | 503 while `npx mimar down` is in effect ([Error handling](errors.md#maintenance-mode)) |
| `spoofMethod()` | global | Routes a form POST with `_method` as PUT, PATCH or DELETE |
| `encryptCookies()` | web | Decrypts incoming cookies and encrypts outgoing ones |
| `startSession()` | web | Loads the session and saves it after the response ([Session](session.md)) |
| `csrf(options)` | web | Refuses forms sent from other sites ([CSRF protection](csrf.md)) |
| `throttle(limit)` | route | 429 past the limit ([Rate limiting](rate-limiting.md)) |
| `validateSignature()` | route | 403 unless the URL was signed with `signedRoute` |
| `authenticate()`, `guest()`, `verified()` | route | Signed-in users only, guests only, verified users only ([Authentication](authentication.md#protecting-routes)) |
| `authVia(resolve)` | route | Signs in the user a request's token names, for that request ([Authentication](authentication.md#api-tokens)) |

The [health route](health.md) (`routing.health('/up')`) is answered before any middleware. It, and the answers made before the global stack runs (501 for an unknown method, 400 for a malformed request line or `Host`), carry the headers `securityHeaders()` sets by default, without HSTS: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` and `X-Frame-Options: SAMEORIGIN`.

## Hosts

`trustHosts(hosts)` answers 400 to a request for a host not in its list. `example.com` is that host only; `*.example.com` is any of its subdomains, not `example.com` itself. The global stack has `trustHosts([host, '*.' + host])` for `APP_URL`'s host in every environment except `local` and `testing`, so links built from the request's host can only name your site. An `APP_URL` that is not a URL with a host (`shop.example.com`), or whose host cannot be matched, such as one ending in a dot (`https://shop.example.com.`), stops the application at boot with `E_INVALID_APP_URL`. To serve one host and no subdomains, replace it:

<!-- snippet -->
```ts
middleware.global.replace(trustHosts, trustHosts(['shop.example.com']))
```

## CORS

`cors()` takes `paths` (default `/api/*`), `origins` (default `*`, any), `methods`, `headers`, `exposedHeaders`, `credentials` and `maxAge`. With `credentials: true`, name the origins: `cors({ origins: ['https://app.example.com'], credentials: true })`. Credentials with `*`, given or by default, throw when the middleware is made, because any site could then read responses made with the visitor's cookies.

With a list of origins, every answer on those paths carries `Vary: Origin`, refused origins and requests without an `Origin` included, added to any `Vary` the response already has. A shared cache then keeps the answer for each origin apart.

## Coming from Laravel

There are no string aliases such as `'throttle:60,1'`: middleware is a function with typed options, and `.without(factory)` replaces `withoutMiddleware`.
