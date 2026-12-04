# Session

The session keeps values for one visitor between requests: who is signed in, a cart, the status message after a redirect. Routes in `routes/web.ts` have one; `api` routes do not.

```ts
import { type HttpRequest, json, redirect } from 'mimar/http'
import { flash, session } from 'mimar/session'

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
| `file` | In `storage/framework/sessions`, one file per session. Sessions survive a restart. |
| `memory` | In the process, for tests. |

The `file` driver merges each request's changes into what is stored, so two requests of one visitor that change different keys both keep their change. A package adds a driver with `app.session().extend('redis', (config) => store)` from its service provider, and can check it with `testSessionDriver` from `mimar/testing/conformance`.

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

The same drivers, variable names and methods (`put`, `pull`, `forget`, `flash`, `regenerate`, `invalidate`), through `session` and `flash` instead of `$request->session()`. The default driver is `cookie` rather than `database`, until the database arrives.
