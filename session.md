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
| `cookie` (default) | In the cookie itself, encrypted. Needs no storage, so it suits several servers, but a cookie holds at most 4096 bytes: a larger session fails with a message saying so. |
| `database` | In a database table, one row per session. Sessions survive a restart and are shared by every server that uses the database. |
| `file` | In `storage/framework/sessions`, one file per session. Sessions survive a restart. |
| `memory` | In the process, for tests. |
| `redis` | In [Redis](redis.md), one entry per session, which Redis removes when it expires. Shared by every server that uses that Redis. |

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
| `user_id` | A nullable, indexed key of the signed-in user (not filled yet) |
| `ip_address`, `user_agent` | The client's address and the first 1000 characters of its `User-Agent`, from the last request |
| `payload` | The session's values, as JSON |
| `last_activity` | When the session was last used, in Unix seconds; indexed |

A session expires `SESSION_LIFETIME` after `last_activity`. The lifetime is applied when a session is read, not stored with it, so shortening `SESSION_LIFETIME` also shortens the sessions already in the table. Expired rows are deleted on about one request in fifty.

Each save runs in a transaction that locks the session's row (on SQLite, the transaction's write lock), reads what is stored, and writes this request's changes on top. So two requests of one visitor served by different processes or servers wait for each other instead of overwriting each other's values.

### The redis driver

Install the client with `npm install redis` and set `SESSION_DRIVER=redis`. Sessions go on the `default` [Redis connection](redis.md#connections), or on the one `SESSION_CONNECTION` names, under keys made of the cookie's name and the session id: `my-shop-session:<id>`. Each entry holds the session's values as JSON and expires `SESSION_LIFETIME` after the last request, so Redis removes idle sessions itself.

A save takes a lock on the session in Redis, reads what is stored, and writes this request's changes on top, so requests of one visitor on different servers wait for each other. A save that waits more than 10 seconds for the lock fails.

An unknown `SESSION_CONNECTION`, or the driver without the `redis` package, stops the application at startup.

## Settings

| Variable | Default | Meaning |
| --- | --- | --- |
| `SESSION_DRIVER` | `cookie` | See above |
| `SESSION_LIFETIME` | `120 minutes` | How long an idle session lives |
| `SESSION_EXPIRE_ON_CLOSE` | `false` | End the session when the browser closes |
| `SESSION_COOKIE` | `<app-name>-session` | The cookie's name |
| `SESSION_DOMAIN`, `SESSION_PATH` | none, `/` | The cookie's scope |
| `SESSION_SECURE_COOKIE` | true when `APP_URL` is https | Send the cookie over https only |
| `SESSION_SAME_SITE` | `lax` | `lax`, `strict` or `none` (which needs a secure cookie; the application refuses to start otherwise) |
| `SESSION_CONNECTION` | the default connection | The `database` driver's database connection, or the `redis` driver's Redis connection |
| `SESSION_TABLE` | `sessions` | The `database` driver's table |

## Cookies

Every cookie the application sets is encrypted and signed with `APP_KEY`. A cookie changed in the browser, or copied from another cookie, reads as absent.

<!-- snippet -->
```ts
return redirect('/').cookie('theme', 'dark', { maxAge: 60 * 60 * 24 * 365 })     // seconds
request.cookie('theme')                                   // 'dark'
return json({}).withoutCookie('theme')
```

Cookies are `HttpOnly`, `SameSite=Lax`, `Path=/`, and `Secure` on https, unless the options say otherwise. `{ raw: true }` sets a cookie as it is, for one that a script or another service must read.

## Testing

<!-- snippet -->
```ts
const response = await app.withSession({ visits: 2 }).get('/')
response.assertJson({ visits: 3 }).assertSessionHas('visits', 3)
;(await app.post('/reset')).assertRedirect('/').assertFlash('status').assertSessionMissing('visits')
```

`app.session()` reads the test client's current session; `withCookie(name, value)` sends an encrypted cookie, `withUnencryptedCookie` a raw one; `assertCookie`, `assertCookieMissing` and `assertCookieExpired` check what a response set.

## Coming from Laravel

The same drivers, variable names and methods (`put`, `pull`, `forget`, `flash`, `regenerate`, `invalidate`), through `session` and `flash` instead of `$request->session()`. The default driver is `cookie` rather than `database`, so a new application needs no table for its sessions. `session.createTable()` in a migration makes the table that Laravel's sessions migration makes.
