# Context

Each request, console command, queued job, scheduled task and test runs as a unit of work of its own. Context values are facts about one unit of work that any code inside it can read without passing them along: the version of the mobile app that sent a request, the import a command is running. Mimar writes them into every log line of that unit of work, and they travel with the jobs it dispatches, so a job's log lines carry the values of the request that queued it. The same unit of work remembers results with `once()` and runs work after it ends with `defer()`.

A value has a typed key, made once and imported wherever it is read or written:

```ts
// app/support/context.ts
import { contextKey } from 'mimarjs'

export const appVersion = contextKey<string>('appVersion')
```

Middleware sets it for the rest of the request:

```ts
// app/http/middleware/record-app-version.ts
import { context } from 'mimarjs'
import type { Middleware } from 'mimarjs/http'
import { appVersion } from 'app/support/context'

export const recordAppVersion: Middleware = async (request, next) => {
    const version = request.header('x-app-version')
    if (version !== null) context.set(appVersion, version)
    return next(request)
}
```

Every line logged during the request, and in each job it dispatches, then has `"extra":{"appVersion":"4.2.0"}`.

## Setting and reading values

<!-- setup
import type { Post } from 'app/models/post'
declare const post: Post
-->
```ts
import { context, contextKey } from 'mimarjs'
import { appVersion } from 'app/support/context'

context.set(appVersion, '4.2.0')
context.get(appVersion) // '4.2.0', or undefined when it is not set
context.getOrFail(appVersion) // '4.2.0', or an error naming the key when it is not set
context.has(appVersion) // true
context.forget(appVersion)
context.all() // { appVersion: '4.2.0' }: the logged values, by name

// Only for the work inside the callback; afterwards the previous value is back.
const importRun = contextKey<number>('importRun')
await context.with(importRun, 42, async () => {
    await post.update({ title: post.title.trim() })
})
```

A key is one per name: `contextKey('importRun')` returns the same key wherever it is called, which is how a job finds the values its dispatcher set. Keep names short and stable, since they appear in logs and in stored jobs.

A value must be JSON data: an object, array, string, number, boolean or `null`. Anything else, a model or a `Temporal.Instant`, is refused with `E_CONTEXT_NOT_SERIALIZABLE`, since the value has to travel in a job. Store an id instead.

Outside a unit of work (at the top level of a module, or in a callback a library calls later), there is no context, and these functions throw an error that says so. See [callbacks registered outside](#callbacks-registered-outside) below.

## In logs and in jobs

Every log line written inside the unit of work carries the values under `extra`, after the same [redaction](logging.md) as the rest of the line. A job dispatched from it carries them too: its attempts run with the values restored, so its own log lines and the jobs and workflow runs it starts have them as well. The signed-in user and the locale are not context values, and do not travel this way: pass the user's id in the job's payload.

## Values that decide access

A plain value travels in the stored job as readable, unsigned JSON. Whoever can write to the queue's store could change it on the way, so a value your code decides access by, such as the id of the tenant a request acts for, is set with `setHidden`:

<!-- setup
declare const tenant: { id: number }
-->
```ts
import { context, contextKey } from 'mimarjs'

export const tenantId = contextKey<number>('tenant')

context.setHidden(tenantId, tenant.id)
context.get(tenantId) // the id, as for a plain value
```

A hidden value is never logged and is not in `context.all()`. It travels with jobs encrypted with `APP_KEY`, so it arrives as it was set. The framework itself decides nothing from a context value.

## Remembering a result for the unit of work

`once()` wraps a function so that its result is computed once per unit of work and per list of arguments. The request that asks for the current plan five times queries the database once, and the next request queries it again:

```ts
import { once } from 'mimarjs'
import { Team } from 'app/models/team'

export const teamOf = once(async (id: number) => Team.findOrFail(id))

// In a handler, a policy, a view: each call with the same id shares one query.
const team = await teamOf(7)
```

The wrapped function returns a promise. Its arguments are strings, numbers, booleans or `null`, which identify the result. Callers that arrive while it is still computing wait for the same computation. A computation that fails is forgotten, so the next call tries again. A computation that calls itself with the same arguments would wait forever, so it fails at once with `OnceCycleError` (`E_ONCE_CYCLE`).

## After the response

`defer()` runs work once the unit of work is finished: after the response has been sent, or after the command or job has finished. The visitor does not wait for it:

<!-- setup
import { log } from 'mimarjs/log'
import type { Post } from 'app/models/post'
declare const post: Post
-->
```ts
import { defer } from 'mimarjs'

defer(async () => {
    log.info('Post viewed', { postId: post.id })
})
```

Deferred work runs in order. A failure is [reported](errors.md) and never retried: work that must happen belongs in a [queued job](queues.md).

## The unit of work itself

`context.signal` is an `AbortSignal` that aborts when the unit of work ends, times out, or the client goes away. Pass it to work that can stop early, such as `fetch`. `context.kind` says what the unit of work is: `request`, `command`, `job`, `listener`, `schedule`, `workflow`, `test` or `boot`.

```ts
import { context } from 'mimarjs'

const response = await fetch('https://status.example.com/', { signal: context.signal })
```

## Callbacks registered outside

Node keeps track of the unit of work through `await` and timers, so code inside a request finds it however deep it is. A callback that runs from something created outside the unit of work does not: a listener on an emitter made when the application started, or a callback a library stores and calls later. `scopeBind()` captures the current unit of work and returns a function that runs inside it:

<!-- setup
import { EventEmitter } from 'node:events'
const prices = new EventEmitter()
-->
```ts
import { scopeBind } from 'mimarjs'
import { log } from 'mimarjs/log'

// Inside a request: the listener runs later, called by the emitter, and its log line still carries the request's values.
prices.once(
    'change',
    scopeBind((price: number) => {
        log.info('Price changed', { price })
    }),
)
```

## Reference

From `mimarjs`:

| Name | What it does |
| --- | --- |
| `contextKey<T>(name)` | The typed key for a context value; the same key for every call with that name |
| `context.set(key, value)` | Sets a value, logged and carried by the jobs dispatched afterwards |
| `context.setHidden(key, value)` | Sets a value that is never logged and travels with jobs encrypted |
| `context.get(key)` | The value, or `undefined` |
| `context.getOrFail(key)` | The value, or an error naming the key |
| `context.has(key)`, `context.forget(key)` | Whether a value is set; removes it |
| `context.with(key, value, work)` | Runs `work` with the value set; the previous value is back afterwards |
| `context.all()` | The logged values, by name |
| `context.signal` | Aborts when the unit of work ends, times out or the client goes away |
| `context.kind` | What the unit of work is: `request`, `command`, `job`, … |
| `once(compute)` | A function whose result is remembered for the unit of work, per argument list |
| `defer(work)` | Runs `work` after the response is sent, or after the command or job finishes |
| `scopeBind(fn)` | A function that runs `fn` in the unit of work it was made in |

| Type | Describes |
| --- | --- |
| `ContextKey<T>` | A key made by `contextKey`, carrying the value's type |

`OnceCycleError` (`E_ONCE_CYCLE`) is thrown by a `once()` function that waits for its own result.

## Coming from Laravel

This is Laravel's `Context` facade, with typed keys in place of strings: `Context::add('key', $value)` is `context.set(key, value)`, `Context::addHidden()` is `context.setHidden()`, `Context::scope()` is `context.with()`, and `Context::get()` and `has()` keep their names. Values are JSON data rather than anything PHP can serialize, and there are no stacks (`push`). Laravel's `once()` remembers a result for the life of an object or the request; Mimar's is per unit of work and per argument list, and always returns a promise. `defer()` is Laravel's `defer()`.
