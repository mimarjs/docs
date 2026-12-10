# CSRF protection

Another site can make a visitor's browser send a form to yours, with your cookies attached. The `csrf()` middleware in the `web` stack refuses such requests, so a signed-in visitor cannot be made to post, pay or delete without knowing it.

```ts
import { type HttpRequest, html } from 'mimarjs/http'
import { csrfField, html as markup } from 'mimarjs/view'

export function edit(_request: HttpRequest) {
    return html(markup`<form method="post" action="/profile">
    ${csrfField()}
    <input name="name">
    <button>Save</button>
</form>`)
}
```

## The check

A request passes when one of these holds:

1. It is a `GET`, `HEAD` or `OPTIONS` request, which must never change anything.
2. The browser marks it `Sec-Fetch-Site: same-origin`, which every current browser does for your own pages and which no page can forge.
3. It carries the session's token: the `_token` form field (`csrfField()`), the `X-CSRF-TOKEN` header, or the `X-XSRF-TOKEN` header.

A request the browser marks `Sec-Fetch-Site: cross-site` or `same-site` must carry the token in the `X-CSRF-TOKEN` or `X-XSRF-TOKEN` header; its body is not read. The `_token` field counts for requests without that header and for `Sec-Fetch-Site: none`.

Anything else fails with a `TokenMismatchError`, status 419 and code `E_TOKEN_MISMATCH`: "CSRF token mismatch." for JSON clients, a "Page Expired" page for browsers. Put your own page in `resources/views/errors/419.ts` ([Error handling](errors.md)).

For JavaScript clients the middleware sets an `XSRF-TOKEN` cookie that scripts can read. Axios and similar clients send it back as `X-XSRF-TOKEN` by themselves; otherwise send `session.token()` as `X-CSRF-TOKEN`.

The check protects an origin, not an application: two applications served from one origin (under two paths of one host) pass each other's `same-origin` requests, so give each its own host. A `GET` that changes something is never checked; make it a `POST`.

`session.regenerate()` on sign-in gives the session a new token, so a token seen before sign-in stops working.

## Options

<!-- setup
import { csrf, type MiddlewareConfig } from 'mimarjs/http'
declare const builder: { withMiddleware(configure: (middleware: MiddlewareConfig) => void): unknown }
builder
/* sample */
-->
```ts
.withMiddleware((middleware) => {
    middleware.web.replace(csrf, csrf({ except: ['/webhooks/*'] }))
})
```

| Option | Does |
| --- | --- |
| `except` | Paths that skip the check, with `*` wildcards: webhooks from services that sign their requests instead |
| `originOnly: true` | Accept only `Sec-Fetch-Site: same-origin`, never a token: for routes no script should call |

These are the `CsrfOptions`. `csrf()` compares the token with the session's, so it belongs after `startSession()`, as in the `web` group; in a stack without a session it throws `E_CSRF_WITHOUT_SESSION` on the first request.

`api` routes have no session and no CSRF check; they authenticate each request with a token instead.

## Testing

Test requests pass the check, as same-origin requests do. To test the check itself, `app.withCsrf()` makes requests that must carry the token: `await app.csrfToken()` gives it.

## Reference

From `mimarjs/http`:

| Name | What it does |
| --- | --- |
| `csrf(options?)` | The middleware, with the [options](#options) above |
| `TokenMismatchError` | The error `csrf()` throws, 419; catch or render it with the [error handling](errors.md) of your application |

| Type | Describes |
| --- | --- |
| `CsrfOptions` | What `csrf()` takes: `except` and `originOnly` |

## Coming from Laravel

The same token, field, headers, `XSRF-TOKEN` cookie and 419 status. The `Sec-Fetch-Site` check comes first, as in Laravel Rust, so most requests from your own pages pass without reading a token.
