# Error handling

Handlers throw; the framework turns what they throw into a response, in one place.

```ts
import { abort, abortIf, abortUnless, HttpError } from 'mimarjs'
import { type HttpRequest, json } from 'mimarjs/http'

export class CardDeclined extends HttpError {
    constructor() {
        super(402, 'The card was declined.')
    }
}

export function show(request: HttpRequest<{ post: string }>) {
    const id = request.paramInt('post')
    abortUnless(id < 1000, 404)
    abortIf(id === 0, 400, 'Posts start at 1.')
    if (id === 13) abort(403, 'This post is private.')
    if (id === 14) throw new CardDeclined()
    return json({ id })
}
```

`abortIf(condition, status, message?)` stops with `status` when the condition is true, and `abortUnless(condition, status, message?)` when it is not. Both narrow the type, as an `assert` does: after `abortUnless(post, 404)` the code below knows `post` is there.

## How an error becomes a response

1. If it has a `render(request)` method, its response is used.
2. Else, if `exceptions.render(ErrorClass, fn)` matches it, that response is used.
3. Else, if it is one of the framework's errors with a status from 400 to 599, that status is rendered: JSON for API clients and `api` routes, an HTML page for browsers (yours, if you made one: see below), plain text otherwise. The framework's errors are `HttpError` (what `abort()` throws) and every `MimarError` made with a `status`, your own subclasses included.
4. Else it is a 500.

A `status` on any other error is not used. Errors of HTTP clients and SDKs carry the status another service answered, with a message written for you, not for the visitor: thrown from a handler, such an error is a 500 with the generic message, and it is reported. To give an error of your own a status, extend `HttpError`, as `CardDeclined` does above, or give it a `render(request)` method.

Errors are **reported**: logged with the request's context and passed to your report hooks, once. A 4xx of the framework's errors, or of an error with its own `render()`, is not reported.

With `APP_DEBUG=false`, which production must use, a server error never shows its message or its stack: the page, the JSON and the text all say "Server Error". A 4xx keeps its message, which you wrote for the visitor (`abort(403, 'Only the author can do that.')`).

The framework's own errors use their Laravel statuses: 419 for a failed [CSRF check](csrf.md), 422 for [validation](validation.md), 429 for a [rate limit](rate-limiting.md) (with `Retry-After`), 503 in maintenance mode.

## Error pages

Put a view in `resources/views/errors/` to replace the built-in page for a status: `404.ts`, `419.ts`, `503.ts`, or `4xx.ts` and `5xx.ts` for a whole range. Each default-exports a function of the error:

```ts
import { type ErrorPage, html } from 'mimarjs/view'

export default (error: ErrorPage) => html`<!doctype html>
<title>${error.status} ${error.title}</title>
<h1>Lost? (${error.status})</h1>
<p>${error.message}</p>
<p><a href="/">Back to the home page</a></p>`
```

`error.status`, `error.title` ("Not Found") and `error.message` (the error's message for a 4xx, "Server Error" for a 5xx) are given. The pages are found when the application starts.

## The debug page

With `APP_DEBUG=true` (local development only), a server error in a browser shows the debug page instead: the error and its causes, each stack frame with the source lines around it, the request with its secrets redacted (`Authorization`, `Cookie`, …), and the context values set during the request. JSON clients get the message and the exception's name.

## Maintenance mode

`npx mimar down` answers every request with 503 and your `503.ts` page until `npx mimar up`. The health route keeps answering, so a load balancer keeps the instance.

| Option | Does |
| --- | --- |
| `--retry=60` | Sends `Retry-After: 60` |
| `--secret=let-me-in-3f9a2c71` | Visiting `/let-me-in-3f9a2c71` sets a cookie that lets that browser use the site while it is down. The secret needs at least 16 characters: letters, digits, `-` and `_` |
| `--with-secret` | Generates the secret and prints the link |

A shorter secret, an empty one included, is refused and the application stays up: anyone could find it by trying paths. The bypass cookie is valid for the current time down only: after `up` and a new `down`, visit the secret link again.

The flag is a file in `storage/framework/`, so every process on the server sees it. A running server reads it at most once a second, so it notices `down` and `up` within a second.

## Customising

<!-- setup
import { Application, HttpError } from 'mimarjs'
import { json } from 'mimarjs/http'
class CardDeclined extends HttpError {}
declare const errorTracker: { capture(error: unknown, information: unknown): void }
void Application.configure({ basePath: '/' })
/* sample */
.create()
-->
```ts
.withExceptions((exceptions) => {
    exceptions.dontReport(CardDeclined)
    exceptions.report((error, information) => errorTracker.capture(error, information))
    exceptions.render(CardDeclined, () => json({ message: 'Your card was declined.' }, 402))
    exceptions.dontFlash('card_number')
})
```

`dontFlash` names form fields that are never flashed back to a form that failed validation, on top of password fields, which never are.

Record an error without failing the request with `report(error)` from `mimarjs`.

## Reference

From `mimarjs`:

| Name | What it does |
| --- | --- |
| `abort(status, message?, headers?)` | Stops with an HTTP error status (400 to 599) |
| `abortIf(condition, status, message?)` | Aborts when the condition is truthy |
| `abortUnless(condition, status, message?)` | Aborts unless the condition is truthy |
| `HttpError` | An error answered with its status; extend it for errors of your own |
| `MimarError` | The base of the framework's errors: a `code`, an optional `status`, `context` and `cause` |
| `StartupError` | Thrown when the application cannot start. Holds every problem found, not only the first, in `problems` |
| `report(error, context?)` | Records an error without failing the request |

| Type | Describes |
| --- | --- |
| `StartupProblem` | One problem in `StartupError.problems`: `code`, `message`, and optionally the `file` and a `fix` |

## Coming from Laravel

The same four method names as `withExceptions` in Laravel 11. An error of your own renders with its status when it extends `HttpError`, Laravel's `HttpException`, or has a `render()` method; a `status` property alone is not enough.
