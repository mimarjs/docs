# Requests

A handler receives an `HttpRequest`. Its type parameter is the route's parameters, so `request.param('post')` is checked against the path.

```ts
import { type HttpRequest, json } from 'mimarjs/http'

export function show(request: HttpRequest<{ post: string }>) {
    return json({
        post: request.paramInt('post'),
        path: request.path,
        wantsJson: request.wantsJson(),
        token: request.bearerToken() !== null,
        ip: request.ip,
        id: request.id,
    })
}
```

## What a request offers

| Member | Gives |
| --- | --- |
| `method`, `url`, `headers` | The request as the client sent it; scheme and host come from trusted proxies when `TRUSTED_PROXIES` is set |
| `path` | The path the router matched: repeated slashes are collapsed and percent-encoded letters, digits and `-._~` are decoded, so `//admin//users` and `/%61dmin/users` both read `/admin/users`; after routing, static segments are spelled as the route writes them and a POST's trailing slash is gone ([Routing](routing.md#paths)). `url` keeps the path as sent |
| `params`, `param(name)`, `paramInt(name)` | Route parameters; `paramInt` answers 404 for a value that is not an integer |
| `id` | A request id: `X-Request-Id` from a trusted proxy, or a new one |
| `ip` | The client's address, through trusted proxies |
| `signal` | Aborted when the client leaves, the route times out or the request ends |
| `header(name)`, `cookie(name)`, `bearerToken()` | Single values |
| `isJson()`, `wantsJson()`, `expectsJson()`, `accepts(...types)` | Content negotiation |
| `isSecure()`, `hasValidSignature()` | Facts about the URL |
| `routeIs(...handlers)` | Whether this request was routed to one of these handlers |
| `onFinish(callback)` | Runs after the response is sent |

## Reading the body

Form, JSON and multipart input is read through [validation](validation.md): `await request.validate(StorePost)` returns the typed values, and `await request.query({ page: v.number() })` reads the query string. For webhooks and proxies there are raw accessors, each limited by the route's body size and timeout (`stream()` fails with the 413 once the body passes the limit):

<!-- snippet -->
```ts
const payload = await request.json<{ event: string }>()   // parsed, unvalidated; objects have no prototype
const text = await request.text()
const bytes = await request.bytes()
const stream = request.stream()
```

A body that is too large, malformed JSON, or JSON that is nested too deeply is answered (413 or 400) before your handler runs. Reading stops the moment a body passes its limit, and the answer goes out at once. An error answer sent while the client is still sending its body closes the connection after it: what the client sends meanwhile is dropped for a second at most, so that it can read the answer, and the rest is never read. A request sent on that connection after the answer is never handled. A body that has arrived in full keeps the connection open, even when it is refused, and the requests after it on the connection are answered as usual.

A body is read by its media type, the part of `Content-Type` before `;`: JSON for `application/json` and types ending in `+json`, a form for `application/x-www-form-urlencoded` and `multipart/form-data`. Anything else is not parsed. JSON and forms are read as UTF-8: a body whose `Content-Type` declares another charset (`application/json; charset=utf-16`) is answered 415. The objects a body is parsed into have no prototype, so `constructor` and `prototype` are field names like any other; a `__proto__` key, in JSON or in a field name, is answered 400, because code that copies the values into an ordinary object could take it for the object's prototype. An index in a field name may leave holes (`tags[5]` alone); all the lists of a form together hold at most `fields` items (1,000 by default), holes included, past which the answer is 413.

Cookies are decrypted before the handler sees them: `request.cookie('theme')` gives the value the application set, or `undefined` if the visitor changed it ([Session](session.md#cookies)). Browsers send forms only as GET or POST, so a POST with a `_method` field or query parameter of `PUT`, `PATCH` or `DELETE` is routed as that method, and `request.method` says so. To find the field, a form's body is read before routing, within the largest `body` limit of the routes at that path; once the route is known, its own limit holds.

## Coming from Laravel

There is no `$request->input()` or `$request->all()`: input reaches your code validated. `$request->user()` is `auth.user()`, with the auth layer.
