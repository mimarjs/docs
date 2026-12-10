# Session

The session keeps values for one visitor between requests: who is signed in, a cart, the status message after a redirect. Routes in `routes/web.ts` have one; `api` routes do not.

```ts
import { type HttpRequest, json, redirect } from 'mimarjs/http'
import { flash, session } from 'mimarjs/session'

export function show(_request: HttpRequest) {
    const visits = session.get('visits', 0) + 1
    session.put('visits', visits)
    return json({ visits, status: flash.get<string>('status') ?? null })
}

export function reset(_request: HttpRequest) {
    session.forget('visits')
    return redirect('/').with('status', 'The counter was reset.')
}
```

Values are JSON: strings, numbers, booleans, arrays and plain objects. Keep a record's id in the session, not the record; an `Instant` as its `toString()`. A value that is not JSON fails at `put()`, naming the key.

## Reading and writing

| Call | Does |
| --- | --- |
| `session.get(key, fallback?)`, `session.has(key)`, `session.all()` | Read |
| `session.put(key, value)`, `session.put({ ... })` | Write |
| `session.pull(key)` | Read and remove |
| `session.forget(...keys)`, `session.flush()` | Remove |
| `session.regenerate()` | A new session id and CSRF token, keeping the values. Call it when someone signs in. |
| `session.invalidate()` | Removes every value, with a new id and token. Call it when someone signs out. |
| `session.token()`, `session.regenerateToken()` | The CSRF token ([CSRF protection](csrf.md)) |
| `session.id()`, `session.previousUrl()` | The session's id; the last page viewed, used by `back()` |

`session.regenerate()` on sign-in matters: it stops an attacker who planted a session id in a victim's browser (session fixation) from sharing the session once the victim signs in. An id the server never issued is never adopted.

## Flash data

A flashed value lives for this request and the next one: the message shown once after a redirect.

<!-- snippet -->
```ts
return redirect(route(posts.index)).with('status', 'Post published.')   // or flash.put('status', '…')
flash.get('status')                                                     // on the next request
flash.keep('status')                                                    // keep it one request more
```

Validation uses the same mechanism: `.withErrors({...})` and `.withInput()` on a response flash errors and the submitted input, read by `errors` and `old()` in [Views](views.md).

## Drivers

| `SESSION_DRIVER` | Keeps sessions |
| --- | --- |
| `database` (default) | In a database table, one row per session. Sessions survive a restart and are shared by every server that uses the database. |
| `cookie` | In the cookie itself, encrypted. Needs no storage, so it suits several servers, but a cookie holds at most 4096 bytes: a larger session fails with a message saying so. Nothing is kept on the server, so signing out cannot end a copy of the cookie: it keeps working until it expires, and each request renews it. |
| `file` | In `storage/framework/sessions`, one file per session. Sessions survive a restart. |
| `memory` | In the process, for tests. |
| `redis` | In [Redis](redis.md), one entry per session, which Redis removes when it expires. Shared by every server that uses that Redis. |

Signing out ends a session of the `database`, `file` or `redis` driver wherever its cookie was copied. When sign-out must end a session everywhere, use one of them, not `cookie`.

The `database`, `file` and `redis` drivers merge each request's changes into what is stored, so two requests of one visitor that change different keys both keep their change. A package adds a driver with `app.session().extend('dynamo', (config) => store)` from its service provider, and can check it with `testSessionDriver` from `mimarjs/testing/conformance`.

### The database driver

Set `SESSION_DRIVER=database`, and make the table in a [migration](migrations.md):

```ts
import { defineMigration } from 'mimarjs/schema'
import { session } from 'mimarjs/session'

export default defineMigration(async () => {
    await session.createTable()
})
```

`session.createTable()` makes the table named by `SESSION_TABLE` (`sessions`) on `SESSION_CONNECTION`, or on the migration's connection when that is unset. Its columns:

| Column | Holds |
| --- | --- |
| `id` | The session id, the primary key |
| `user_id` | The signed-in user's id when it is a whole number, written on each save; null for a guest. With it an application can list a user's sessions, or delete their rows to sign the user out everywhere. Nullable and indexed |
| `ip_address`, `user_agent` | The client's address and the first 1000 characters of its `User-Agent`, from the last request |
| `payload` | The session's values, as JSON |
| `last_activity` | When the session was last used, in Unix seconds; indexed |

Without the table, a request that uses the session fails with `E_NO_SESSION_TABLE`, and when a route uses the session (every route in `routes/web.ts` does), `serve` refuses to start, under `mimar dev` too. Both name the table and say to call `session.createTable()` in a migration. When the database cannot be reached as the server starts, the server starts anyway, and the requests and the [health route](health.md) report the database.

A session expires `SESSION_LIFETIME` after `last_activity`. The lifetime is applied when a session is read, not stored with it, so shortening `SESSION_LIFETIME` also shortens the sessions already in the table. Expired rows are deleted on about one request in fifty.

Each save runs in a transaction that locks the session's row (on SQLite, the transaction's write lock), reads what is stored, and writes this request's changes on top. So two requests of one visitor served by different processes or servers wait for each other instead of overwriting each other's values.

### The redis driver

Install the client with `npm install redis` and set `SESSION_DRIVER=redis`. Sessions go on the `default` [Redis connection](redis.md#connections), or on the one `SESSION_CONNECTION` names, under keys made of the cookie's name and the session id: `my-shop-session:<id>`. Each entry holds the session's values as JSON and expires `SESSION_LIFETIME` after the last request, so Redis removes idle sessions itself.

A save takes a lock on the session in Redis, reads what is stored, and writes this request's changes on top, so requests of one visitor on different servers wait for each other. A save that waits more than 10 seconds for the lock fails.

An unknown `SESSION_CONNECTION`, or the driver without the `redis` package, stops the application at startup.

## Settings

| Variable | Default | Meaning |
| --- | --- | --- |
| `SESSION_DRIVER` | `database` | See above |
| `SESSION_LIFETIME` | `120 minutes` | How long an idle session lives. A session in use does not expire: as in Laravel, there is no limit on its total age |
| `SESSION_EXPIRE_ON_CLOSE` | `false` | End the session when the browser closes |
| `SESSION_COOKIE` | `<app-name>-session` | The cookie's name |
| `SESSION_DOMAIN`, `SESSION_PATH` | none, `/` | The cookie's scope. The path starts with `/` |
| `SESSION_SECURE_COOKIE` | true when `APP_URL` is https | Send the cookie over https only |
| `SESSION_SAME_SITE` | `lax` | `lax`, `strict` or `none` (which needs a secure cookie; the application refuses to start otherwise) |
| `SESSION_CONNECTION` | the default connection | The `database` driver's database connection, or the `redis` driver's Redis connection |
| `SESSION_TABLE` | `sessions` | The `database` driver's table |

A cookie name, path or domain that a browser would misread or refuse stops the application at startup, naming the variable.

## Cookies

Every cookie the application sets is encrypted and signed with `APP_KEY`. A cookie changed in the browser, or copied from another cookie, reads as absent. The session cookie is sealed with the name it is set under, too: under any other name it starts a new session.

<!-- snippet -->
```ts
return redirect('/').cookie('theme', 'dark', { maxAge: 60 * 60 * 24 * 365 })     // seconds
request.cookie('theme')                                   // 'dark'
return json({}).withoutCookie('theme')
```

Cookies are `HttpOnly`, `SameSite=Lax`, `Path=/`, and `Secure` on https, unless the options say otherwise. `{ raw: true }` sets a cookie as it is, for one that a script or another service must read.

A cookie a browser would misread or refuse is an error, `E_INVALID_COOKIE`, found before the response is sent and shown as an error page like any other: a `path` that does not start with `/`; a `path` or `domain` with `;`, a control character or a non-ASCII character; a `maxAge` that is not a whole number of seconds; `sameSite: 'none'` on a cookie that is not secure; a `__Secure-` cookie that is not secure; and a `__Host-` cookie that is not secure, has a domain, or has a path other than `/`.

On https, give the session cookie the `__Host-` prefix: `SESSION_COOKIE=__Host-my-shop-session`. Browsers then refuse that cookie from a sibling subdomain, which could otherwise plant a session cookie of its own and sign the visitor in to an account it controls. The prefix needs `SESSION_SECURE_COOKIE=true`, no `SESSION_DOMAIN`, and `SESSION_PATH=/`; the application refuses to start otherwise.

## Testing

<!-- snippet -->
```ts
const response = await app.withSession({ visits: 2 }).get('/')
response.assertJson({ visits: 3 }).assertSessionHas('visits', 3)
;(await app.post('/reset')).assertRedirect('/').assertFlash('status').assertSessionMissing('visits')
```

`app.session()` reads the test client's current session; `withCookie(name, value)` sends an encrypted cookie, `withUnencryptedCookie` a raw one; `assertCookie`, `assertCookieMissing` and `assertCookieExpired` check what a response set.

Tests keep sessions in memory: `createTestApp()` and `defineTests()` set `SESSION_DRIVER=memory`, as Laravel's `phpunit.xml` sets `array`. To test with another driver, name it in the tests' `env`.

## Coming from Laravel

The same drivers, variable names and methods (`put`, `pull`, `forget`, `flash`, `regenerate`, `invalidate`), through `session` and `flash` instead of `$request->session()`. The default driver is `database`, as in Laravel, and a new application's first migration makes its table; `session.createTable()` in a migration makes the table that Laravel's sessions migration makes.
