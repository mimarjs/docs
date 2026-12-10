# Responses

A handler returns a response, made with one of the response helpers. Every response is immutable: each modifier returns a new one.

```ts
import { created, type HttpRequest, json, noContent, redirect, text } from 'mimarjs/http'

export function index(_request: HttpRequest) {
    return json({ data: [] }).header('cache-control', 'no-store')
}

export function store(_request: HttpRequest) {
    return created({ data: { id: 1 } }, '/posts/1')
}

export function destroy(_request: HttpRequest) {
    return noContent()
}

export function legacy(_request: HttpRequest) {
    return redirect('/posts', 301)
}

export function ping(_request: HttpRequest) {
    return text('pong')
}
```

## Helpers

| Helper | Response |
| --- | --- |
| `json(data, status?)` | JSON, through the wire rules below |
| `created(data?, location?)` | 201 |
| `noContent()` | 204 |
| `text(body, status?)`, `html(body, status?)` | Text or HTML |
| `redirect(to, status?)` | A redirect on this site: 302, or 303 after a POST, PUT, PATCH or DELETE; `status` is 301, 302, 303, 307 or 308 |
| `redirect.away(url)` | A redirect to another site, on purpose |
| `back(fallback?)` | A redirect to the page the visitor came from (the `Referer` on this site, else the last page in the session, else `fallback`, `/` by default) |
| `view(render, ...args)` | The HTML a [view](views.md) returns |
| `stream(async (write) => …)` | Written piece by piece, waiting for slow clients |
| `streamJson(items)` | Newline-delimited JSON from an async iterable |
| `events(items)` | Server-sent events; ends when the client leaves |
| `file(path)`, `download(path, name?)` | A file inline or as a download |

`redirect()` resolves its target the way a browser does (a `\` is a `/`; tabs, line breaks and leading spaces are dropped) and refuses one that lands on another site. It sends the resolved path, so `redirect('/a b')` sends `/a%20b`; a target on your host with another scheme is sent whole. `back()` passes over a `Referer` that would leave the site and uses the remembered page, then the fallback.

Modifiers (a status outside 100 to 599 is `E_INVALID_STATUS`, and a header with a line break is `E_INVALID_HEADER`): `.status(code)`, `.header(name, value)`, `.withHeaders({...})`, `.withoutHeader(name)`, and for redirects `.withQuery({...})` and `.withFragment(name)` (on any other response, `E_NOT_A_REDIRECT`).

On routes with a session (`routes/web.ts`): `.cookie(name, value, options?)` and `.withoutCookie(name)` ([Session](session.md#cookies)); `.with(key, value)` flashes a value for the next request; `.withErrors({ field: 'message' })` and `.withInput()` send a form back with its errors and what was typed. Returning one of these from a route without a session is an error that says how to give it one.

## Sending events

`events()` takes an async iterable of `ServerEvent`s, each with `data` and optionally `event` (the name a browser listens for), `id` and `retry` (milliseconds before a browser reconnects). It ends when the iterable does or when the client leaves:

```ts
import { setTimeout as sleep } from 'node:timers/promises'
import { events, type HttpRequest, type ServerEvent } from 'mimarjs/http'

export function clock(request: HttpRequest) {
    async function* ticks(): AsyncGenerator<ServerEvent> {
        while (!request.signal.aborted) {
            yield { event: 'tick', data: { time: new Date().toISOString() } }
            await sleep(1000, undefined, { signal: request.signal }).catch(() => undefined)
        }
    }
    return events(ticks())
}
```

## Cookies

A response sets a cookie with `.cookie(name, value, options?)`. The options, `CookieOptions`, are `maxAge` (seconds), `path`, `domain`, `secure`, `httpOnly`, `sameSite` and `raw`; [Session](session.md#cookies) has the defaults and the cookies a browser would refuse. The response keeps them as `ResponseCookie`s (a `name`, a `value` and its `options`) in `response.cookies`. `serializeCookie(cookie, secure)` writes one as a `Set-Cookie` header, and throws `E_INVALID_COOKIE` for a cookie that a browser would misread.

`encryptCookies()` seals each cookie's value, and the cookie's name with it, so a value cannot be moved to another cookie. `encryptCookie(encrypter, name, value)` and `decryptCookie(encrypter, name, payload)` do that by hand, for code that reads a cookie before the middleware runs; `decryptCookie` gives `null` for a value that was changed, moved or made with another key.

## What JSON sends

`json()` converts values the same way everywhere:

| Value | Sent as |
| --- | --- |
| `Temporal.Instant` | ISO 8601: `"2026-12-04T10:15:30Z"` |
| `Temporal.PlainDate` | `"2026-12-04"` |
| `bigint` | a string |
| `Uint8Array` | a base64 string |
| `Float32Array`, as a vector column holds | an array of numbers |
| `undefined` properties, functions | left out |
| objects with `toJSON()` | what `toJSON()` returns |
| a `Password` | refused: the request fails and the error names where the password was |

A class decides its own wire form with a method under the `toWireSymbol` key, which is what models do to leave out hidden columns. Implement `WireSerializable` for it:

```ts
import { json, toWireSymbol, type WireSerializable } from 'mimarjs/http'

class Money implements WireSerializable {
    readonly cents: number
    readonly currency: string

    constructor(cents: number, currency: string) {
        this.cents = cents
        this.currency = currency
    }

    [toWireSymbol]() {
        return { amount: this.cents / 100, currency: this.currency }
    }
}

export const price = () => json({ total: new Money(1999, 'USD') })   // { "total": { "amount": 19.99, "currency": "USD" } }
```

`toWire(value)` is the conversion itself, for code that needs the value `json()` would send without making a response.

## Errors as responses

Throw instead of returning: `abort(404)`, `abort(403, 'Only the author can do that.')`, or an error of your own that extends `HttpError`. Any other error is a 500. API clients get JSON (`{ "message": "…" }`), browsers an HTML page, other clients plain text. A server error's message is replaced by "Server Error" unless `APP_DEBUG=true`, and it is reported. See [Error handling](errors.md).

## The response object

`HttpResponse` is the class behind every helper, and `new HttpResponse(status, body, headers?)` makes one by hand. It has `statusCode`, `headers` (lower-case names), `body` (a `ResponseBody`: `empty`, `text`, `bytes`, `json`, `stream`, `file` or `web`), `cookies` and `session`, the `SessionIntent`s of `with()`, `withErrors()` and `withInput()` that the session middleware applies. Its modifiers, above, each return a new response.

Two conversions help at the edges. `fromWebResponse(response)` wraps a web-standard `Response`, which is how a [mounted handler](routing.md#registering-routes)'s answer joins the rest of the stack; `toWebResponse(response, head, signal)` goes the other way, for `app.fetch` and the test client. `contentTypeOf(path)` is the `Content-Type` `file()` sends for a file name.

## Rendering errors

The kernel turns an error into a response in the way [Error handling](errors.md) describes. The pieces are exported for code that renders errors itself, such as a package with its own entry point: `statusOf(error)` is the status an error renders as (the one it declares, else 500), `renderOwn(error, request)` is the response an error makes through its own `render(request)` method, or `null`, and `renderError(error, request, options)` chooses JSON, an HTML page or text for the client, with `RenderOptions`: `debug`, `json` and an optional `page` function that gives the HTML page for a status.

## Reference

From `mimarjs/http`:

| Name | What it does |
| --- | --- |
| `HttpResponse` | The response class; see [The response object](#the-response-object) |
| `fromWebResponse(response)`, `toWebResponse(response, head, signal)` | Wrap a web `Response` as an `HttpResponse`, and the reverse |
| `contentTypeOf(path)` | The content type of a file name |
| `toWire(value)`, `toWireSymbol` | The conversion `json()` applies, and the key a class decides its own wire form under; see [What JSON sends](#what-json-sends) |
| `serializeCookie(cookie, secure)` | A cookie as a `Set-Cookie` header |
| `encryptCookie(encrypter, name, value)`, `decryptCookie(encrypter, name, payload)` | Seal and open a cookie's value, as `encryptCookies()` does |
| `statusOf(error)`, `renderOwn(error, request)`, `renderError(error, request, options)` | The pieces of [Rendering errors](#rendering-errors) |

| Type | Describes |
| --- | --- |
| `ResponseBody` | What a response holds: `empty`, `text`, `bytes`, `json`, `stream`, `file` or `web` |
| `ServerEvent` | One event of `events()`: `data`, `event`, `id` and `retry` |
| `SessionIntent` | What a response asks the session to remember for the next request: a flashed value, errors or input |
| `CookieOptions`, `ResponseCookie` | The options of `.cookie()`, and a cookie as a response keeps it |
| `WireSerializable` | An object with a `[toWireSymbol]()` method |
| `RenderOptions` | What `renderError()` takes: `debug`, `json` and `page` |

## Coming from Laravel

`response()->json()` is `json()`, `redirect()->route('x')` is `redirectRoute(handler)`. `redirect()` refuses other sites, as an open redirect is a vulnerability; `redirect.away()` is Laravel's `redirect()->away()`.
