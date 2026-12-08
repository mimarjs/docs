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
| `redirect(to, status?)` | A redirect on this site: 302, or 303 after a POST, PUT, PATCH or DELETE |
| `redirect.away(url)` | A redirect to another site, on purpose |
| `back(fallback?)` | A redirect to the page the visitor came from (the `Referer` on this site, else the last page in the session, else `fallback`, `/` by default) |
| `view(render, ...args)` | The HTML a [view](views.md) returns |
| `stream(async (write) => …)` | Written piece by piece, waiting for slow clients |
| `streamJson(items)` | Newline-delimited JSON from an async iterable |
| `events(items)` | Server-sent events; ends when the client leaves |
| `file(path)`, `download(path, name?)` | A file inline or as a download |

`redirect()` resolves its target the way a browser does (a `\` is a `/`; tabs, line breaks and leading spaces are dropped) and refuses one that lands on another site. It sends the resolved path, so `redirect('/a b')` sends `/a%20b`; a target on your host with another scheme is sent whole. `back()` passes over a `Referer` that would leave the site and uses the remembered page, then the fallback.

Modifiers: `.status(code)`, `.header(name, value)`, `.withHeaders({...})`, `.withoutHeader(name)`, and for redirects `.withQuery({...})` and `.withFragment(name)`.

On routes with a session (`routes/web.ts`): `.cookie(name, value, options?)` and `.withoutCookie(name)` ([Session](session.md#cookies)); `.with(key, value)` flashes a value for the next request; `.withErrors({ field: 'message' })` and `.withInput()` send a form back with its errors and what was typed. Returning one of these from a route without a session is an error that says how to give it one.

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

## Errors as responses

Throw instead of returning: `abort(404)`, `abort(403, 'Only the author can do that.')`, or an error of your own that extends `HttpError`. Any other error is a 500. API clients get JSON (`{ "message": "…" }`), browsers an HTML page, other clients plain text. A server error's message is replaced by "Server Error" unless `APP_DEBUG=true`, and it is reported. See [Error handling](errors.md).

## Coming from Laravel

`response()->json()` is `json()`, `redirect()->route('x')` is `redirectRoute(handler)`. `redirect()` refuses other sites, as an open redirect is a vulnerability; `redirect.away()` is Laravel's `redirect()->away()`.
