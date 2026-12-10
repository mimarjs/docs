# Rate limiting

`throttle()` limits how often a route is called; `rateLimit` limits anything else, such as sign-in attempts for one email address.

```ts
import { json, throttle } from 'mimarjs/http'
import type { Router } from 'mimarjs/routing'

export default (route: Router) => {
    route.post('/login', () => json({})).middleware(throttle({ perMinute: 5, by: 'ip' }))
    route.get('/search', () => json({})).middleware(throttle({ perMinute: 60 }))
    route
        .get('/export', () => json({}))
        .middleware(throttle({ per: [100, '1 day'], by: (request) => request.header('x-api-key'), name: 'exports' }))
}
```

Every response from a limited route carries `X-RateLimit-Limit` and `X-RateLimit-Remaining`. Past the limit the answer is 429, "Too Many Attempts.", with `Retry-After` in seconds.

## Limits

| Limit | Allows |
| --- | --- |
| `perMinute: n`, `perHour: n`, `perDay: n` | `n` requests in that time |
| `per: [n, '15 minutes']` | `n` requests in any duration |

A limit is a token bucket: it refills steadily, so `perMinute: 60` allows a burst of 60 and then one request a second, rather than 60 at the start of each minute. A limit that is not a whole number of at least one fails with `E_INVALID_LIMIT` when the route file loads.

## Whose limit

| `by` | Counts per |
| --- | --- |
| omitted | signed-in user, else IP address |
| `'ip'` | IP address (through trusted proxies) |
| `'user'` | signed-in user, else IP address |
| `(request) => key` | the key you return (IP address when it returns null) |

Each route has its own counter; routes with the same `name` share one.

An IPv6 client counts by its /64, the block of addresses one subscriber is given, so sending from another of its addresses does not start a new count. An IPv4 address counts as itself, also when it arrives written as IPv6: IPv4-mapped (`::ffff:203.0.113.9`), or from a NAT64 gateway (`64:ff9b::203.0.113.9`), so the IPv4 clients behind one gateway are not counted together.

A key you return is only as good as what it is read from. `x-api-key` in the example above is a fair key once something earlier in the stack has checked it, such as middleware that refuses keys it does not know; unchecked, a caller who sends a new value with every request gets a new count every time. A key from the authenticated client, such as `'user'` with [API tokens](authentication.md#api-tokens), cannot be changed that way.

## Limiting anything

<!-- setup
declare const email: string
declare const key: string
declare const limit: Limit
-->
```ts
import { type Limit, rateLimit } from 'mimarjs/http'

await rateLimit.attempt(`login:${email}`, { perMinute: 5 })      // throws ThrottleError (429) when exhausted
await rateLimit.hit(key, limit)                                   // { allowed, limit, remaining, retryAfter }, never throws
await rateLimit.remaining(key, limit)
await rateLimit.clear(key)                                        // after a successful sign-in
```

A `Limit` is the same object as `throttle()` takes without `by` and `name`: `{ perMinute: 5 }`, or `per: [n, duration]`. `hit` and `attempt` give an `Attempt`: `allowed`, the `limit`, how many attempts are `remaining` and, when `allowed` is false, `retryAfter` in seconds. `ThrottleOptions` is the options of `throttle()`: a `Limit` with `by` and `name`. A limit that cannot work (`perMinute: 0`, or a fraction) throws `E_INVALID_LIMIT`.

## Storage

Limits are kept in the default [cache](cache.md) store, so they need no Redis. With `CACHE_STORE` set to `file`, `database` or `redis`, every process that shares the store shares the limits: five sign-in attempts a minute are five in all, not five per process. With `memory`, the default, each process counts on its own, and a restart starts the counts again. `null` turns caching off but not limits: they are then kept in memory, as with `memory`.

Under concurrent requests a limit never lets more through: each attempt holds the bucket's [cache lock](cache.md#locks) while it counts, so attempts from several processes are counted one after the other.

## Where the counts are kept

Behind `throttle()` and `rateLimit` is a `RateLimiter`, which keeps one token bucket per key in a `RateLimitStore`. The application's limiter uses a `CacheRateLimitStore`, the buckets in the cache store above; `MemoryRateLimitStore` keeps them in the memory of one process, which is also what a `RateLimiter` made without a store uses. A bucket is a `BucketState`: the `tokens` left, as of the time `at` (epoch milliseconds).

A package that builds a limiter by hand, in a test or in a command with no application, can choose the store:

<!-- setup
import type { Clock } from 'mimarjs/support'
declare const clock: Clock
-->
```ts
import { MemoryRateLimitStore, RateLimiter } from 'mimarjs/http'

const limiter = new RateLimiter({ clock, store: new MemoryRateLimitStore(clock) })
const attempt = await limiter.hit('import:ada', { perHour: 3 })   // { allowed: true, limit: 3, remaining: 2, retryAfter: 0 }
```

To keep buckets somewhere else, implement `RateLimitStore`: `update(key, change, ttl)` reads the bucket (`null` when there is none), calls `change(state)`, stores the `state` it returns for `ttl` milliseconds and gives back its `result`, and it must do all that atomically per key, so two processes never read the same tokens; `forget(key)` removes a bucket.

## Testing

`app.travel('1 minute')` refills buckets on any store, and `app.withIp('10.0.0.2')` sends requests from another address. `assertTooManyRequests()` checks for a 429.

## Reference

From `mimarjs/http` (they are defined in `mimarjs/cache`, which exports them too):

| Name | What it does |
| --- | --- |
| `throttle(options)` | The route middleware, with the [limits](#limits) and [`by`](#whose-limit) above |
| `rateLimit` | `attempt`, `hit`, `remaining` and `clear` for any key; see [Limiting anything](#limiting-anything) |
| `RateLimiter` | The class behind both: `hit(key, limit)`, `remaining(key, limit)` and `clear(key)`. The application's is resolved from the container. |
| `CacheRateLimitStore` | Buckets in a cache store, taking the bucket's cache lock for each update. For the framework and for a package that builds a limiter: `new CacheRateLimitStore(() => cache)`. |
| `MemoryRateLimitStore` | Buckets in this process's memory, so limits are per process: `new MemoryRateLimitStore(clock)` |

| Type | Describes |
| --- | --- |
| `Limit` | How many attempts over how long: `{ perMinute: n }`, `perHour`, `perDay` or `per: [n, duration]` |
| `ThrottleOptions` | What `throttle()` takes: a `Limit`, with `by` and `name` |
| `Attempt` | The outcome of one attempt: `allowed`, `limit`, `remaining` and `retryAfter` (seconds) |
| `RateLimitStore` | Where buckets are kept: `update(key, change, ttl)` and `forget(key)`; see [Where the counts are kept](#where-the-counts-are-kept) |
| `BucketState` | One bucket: `tokens` left, as of `at` (epoch milliseconds) |

## Coming from Laravel

`throttle:60,1` is `throttle({ perMinute: 60 })`, and `RateLimiter::attempt` is `rateLimit.attempt`. There are no named limiters defined in a provider: a limit is written where it is used, and `name` shares it.
