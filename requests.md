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
| `isSecure()`, `hasValidSignature()` | Facts about the URL; the second is for [signed links](routing.md#signed-links) |
| `isInertia()`, `isPrefetch()` | Whether an Inertia client sent the request, and whether it is a prefetch ([Inertia](inertia.md)) |
| `route` | The route the request matched (a `ResolvedRoute`), or `null` for a 404 or the health route |
| `routeIs(...handlers)` | Whether this request was routed to one of these handlers |
| `raw` | The Node request, when there is one: not for `app.fetch` or in-process tests |
| `onFinish(callback)` | Runs after the response is sent |

## Reading the body

Form, JSON and multipart input is read through [validation](validation.md): `await request.validate(StorePost)` returns the typed values, and `await request.query({ page: v.number() })` reads the query string. For webhooks and proxies there are raw accessors, each limited by the route's body size and timeout (`stream()` fails with the 413 once the body passes the limit):

<!-- setup
import type { HttpRequest } from 'mimarjs/http'
declare const request: HttpRequest
export async function read() {
/* sample */
}
-->
```ts
const payload = await request.json<{ event: string }>()   // parsed, unvalidated; objects have no prototype
const text = await request.text()
const bytes = await request.bytes()
const stream = request.stream()
```

A body that is too large, malformed JSON, or JSON that is nested too deeply is answered (413 or 400) before your handler runs. Reading stops the moment a body passes its limit, and the answer goes out at once. An error answer sent while the client is still sending its body closes the connection after it: what the client sends meanwhile is dropped for a second at most, so that it can read the answer, and the rest is never read. A request sent on that connection after the answer is never handled. A body that has arrived in full keeps the connection open, even when it is refused, and the requests after it on the connection are answered as usual.

A body is read by its media type, the part of `Content-Type` before `;`: JSON for `application/json` and types ending in `+json`, a form for `application/x-www-form-urlencoded` and `multipart/form-data`. Anything else is not parsed. JSON and forms are read as UTF-8: a body whose `Content-Type` declares another charset (`application/json; charset=utf-16`) is answered 415. The objects a body is parsed into have no prototype, so `constructor` and `prototype` are field names like any other; a `__proto__` key, in JSON or in a field name, is answered 400, because code that copies the values into an ordinary object could take it for the object's prototype. An index in a field name may leave holes (`tags[5]` alone); all the lists of a form together hold at most `fields` items (1,000 by default), holes included, past which the answer is 413.

Cookies are decrypted before the handler sees them: `request.cookie('theme')` gives the value the application set, or `undefined` if the visitor changed it ([Session](session.md#cookies)). Browsers send forms only as GET or POST, so a POST with a `_method` field or query parameter of `PUT`, `PATCH` or `DELETE` is routed as that method, and `request.method` says so. To find the field, a form's body is read before routing, within the largest `body` limit of the routes at that path; once the route is known, its own limit holds.

## Forms with brackets

A form field named `tags[]` makes a list, `meta[title]` a key of an object, and `items[0][name]` a list of objects, as in Laravel. The request does this when it reads a form for validation; `parseForm(body, { maxFields, maxDepth })` does the same for a body you hold as text, and `buildForm(entries, options)` for name and value pairs, such as a `FormData`. Objects have no prototype, and the limits are those of the route: more fields than `maxFields` is a 413, nesting deeper than `maxDepth` a 400.

```ts
import { parseForm } from 'mimarjs/http'

parseForm('tags[]=a&tags[]=b&meta[title]=Hi', { maxFields: 1000, maxDepth: 32 })
// { tags: ['a', 'b'], meta: { title: 'Hi' } }
```

`parseJsonBody(text, depth)` is the same for JSON: objects without a prototype, a `__proto__` key refused, and nesting deeper than `depth` refused. It is what `request.json()` uses, for code that parses a body of its own.

## The request from elsewhere

Code that runs inside a request but is not given it, such as a helper or a policy, asks for it with `currentRequest(helper)`. The `helper` is the name an error message uses when there is no request, in a command or a job:

```ts
import { currentRequest } from 'mimarjs/http'

export function clientAddress() {
    return currentRequest('clientAddress()').ip
}
```

`requestSlot` is the slot of the application's scope that holds the request, which `currentRequest()` reads, and `url.current()` and `redirectRoute()` read through it. `sessionBridgeSlot` holds a `SessionBridge` while the session is started, with `previousUrl()` (the last page viewed, for `back()`) and `token()` (the CSRF token): the HTTP layer reads the session through it without depending on the session module.

## Reference

From `mimarjs/http`:

| Name | What it does |
| --- | --- |
| `HttpRequest` | The request a handler receives; the members are in [the table above](#what-a-request-offers) |
| `currentRequest(helper)` | The request of the current scope, or an error that names `helper` when there is none; see [The request from elsewhere](#the-request-from-elsewhere) |
| `requestSlot`, `sessionBridgeSlot` | The scope slots that hold the current request and its `SessionBridge`. For a package that reads or sets them; an application uses `currentRequest()` |
| `parseForm(body, options)`, `buildForm(entries, options)` | Read a form with bracket names into objects and lists; see [Forms with brackets](#forms-with-brackets) |
| `parseJsonBody(text, depth)` | Parse JSON into objects without a prototype, refusing `__proto__` and deep nesting |
| `validateWith` | The key under which an input implements `Validates`, so that `request.validate(input)` reaches the validation module. For a package that makes its own kind of input: `input()` already does this. |

| Type | Describes |
| --- | --- |
| `RequestInit` | What `new HttpRequest()` takes: `method`, `url`, `headers`, `ip`, `id`, `signal`, `body` and `raw`. For a test or a package that builds a request by hand; the kernel does it for real ones. |
| `BodySource` | A body that has not been read: an async iterable of bytes, or `null` |
| `Validates` | Something `request.validate()` accepts: an input that says who may send it |
| `SessionBridge` | What the HTTP layer needs from the session: `previousUrl()` and `token()` |

## Coming from Laravel

There is no `$request->input()` or `$request->all()`: input reaches your code validated. `$request->user()` is `auth.user()`, with the auth layer.
