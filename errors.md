# Error handling

Handlers throw; the framework turns what they throw into a response, in one place.

```ts
import { abort, abortUnless } from 'mimar'
import { type HttpRequest, json } from 'mimar/http'

export class CardDeclined extends Error {
    status = 402
}

export function show(request: HttpRequest<{ post: string }>) {
    const id = request.paramInt('post')
    abortUnless(id < 1000, 404)
    if (id === 13) abort(403, 'This post is private.')
    if (id === 14) throw new CardDeclined('The card was declined.')
    return json({ id })
}
```

## How an error becomes a response

1. If it has a `render(request)` method, its response is used.
2. Else, if `exceptions.render(ErrorClass, fn)` matches it, that response is used.
3. Else, if it has a `status` from 400 to 599, that status is rendered: JSON for API clients and `api` routes, an HTML page for browsers, plain text otherwise.
4. Else it is a 500.

Errors with a status of 500 or more, and errors without one, are **reported**: logged with the request's context and passed to your report hooks, once. 4xx errors are not reported. Outside debug mode a 500's message is replaced by "Server Error".

## Customising

<!-- snippet -->
```ts
.withExceptions((exceptions) => {
    exceptions.dontReport(CardDeclined)
    exceptions.report((error, information) => errorTracker.capture(error, information))
    exceptions.render(CardDeclined, () => json({ message: 'Your card was declined.' }, 402))
})
```

Record an error without failing the request with `report(error)` from `mimar`.

## Coming from Laravel

The same four method names as `withExceptions` in Laravel 11. Application errors need no base class: any error with a `status` renders as that status.
