# Cache

The cache keeps the result of slow work, such as a call to another service or a heavy query, for a while, so later requests read it instead of doing the work again. It also gives you atomic locks, so that only one process does a piece of work at a time.

```ts
import { cache } from 'mimarjs/cache'
import { type HttpRequest, json } from 'mimarjs/http'

interface Rates {
    usd: number
    eur: number
}

async function fetchRates(): Promise<Rates> {
    const response = await fetch('https://rates.example/latest')
    return (await response.json()) as Rates
}

export async function show(_request: HttpRequest) {
    const rates = await cache.remember('rates', '10 minutes', fetchRates)
    return json(rates)
}
```

`cache` uses the default store, set by `CACHE_STORE`. With no setting it is `memory`, which needs nothing installed. `cache.store('redis')` gives the cache on another store, with the same methods.

## Reading and writing

| Call | Does |
| --- | --- |
| `cache.get<T>(key)` | The value, or `null` when there is none or it has expired |
| `cache.many(keys)` | The values of several keys: `{ a: 1, b: null }` |
| `cache.has(key)` | Whether the key holds a value |
| `cache.put(key, value, ttl)` | Stores the value for `ttl`, such as `'10 minutes'`. A ttl of zero or less forgets the key. |
| `cache.forever(key, value)` | Stores the value until it is forgotten or flushed |
| `cache.putMany({ a: 1, b: 2 }, ttl)` | Stores several values |
| `cache.add(key, value, ttl)` | Stores the value only if the key holds none, and returns whether it did. Of two callers racing on one key, one wins. |
| `cache.pull<T>(key)` | Reads the value, then forgets it |
| `cache.forget(key)` | Removes the key, and returns whether it held a value |
| `cache.increment(key, by?)`, `cache.decrement(key, by?)` | Adds or subtracts a whole number atomically and returns the result. A missing key starts from 0 and does not expire. |
| `cache.remember(key, ttl, compute)` | The value, or else the result of `compute`, stored for `ttl` |
| `cache.flexible(key, [fresh, stale], compute)` | Like `remember`, but serves a stale value while computing a new one; see below |
| `cache.flush()` | Removes every entry under this application's prefix. Locks stay. |

A ttl is a duration: `'30s'`, `'10 minutes'`, `'1 day'` or a `Temporal.Duration`. There is no default and no number of seconds.

## Values

The cache stores plain data as JSON: `null`, booleans, numbers, strings, arrays, plain objects, and `Temporal` values, which come back as the same kind of value. Anything else fails when it is stored, before anything is written, with the path to it:

```text
The value for the cache key "feed" is not plain data: `posts[0]` is a Post model. Cache its id, or the fields
you need, and load the model when you read them back.
```

A model is refused because a cached model would come back without its relations, its hooks, or changes made since. A `Date`, a `Map`, a class instance and a function are refused too, since none of them would come back as itself.

## remember and flexible

`remember` protects the work behind it from a stampede: when many requests miss the same key at once, they share one call of `compute`. In one process they always do. Across processes they do on a store that other processes see (`file`, `database`, `redis`): the first takes a short lock on the key, and the others wait for the value it stores, for up to 10 seconds, then compute it themselves. A `compute` that throws stores nothing; the callers in its process that shared it get the error, and the next caller computes again.

<!-- setup
import { cache } from 'mimarjs/cache'
declare function computeStats(): Promise<{ posts: number }>
-->
```ts
const stats = await cache.flexible('stats', ['5 minutes', '1 hour'], () => computeStats())
```

`flexible` takes two durations. For the first, the value is fresh and returned as it is. After that and until the second, the value is stale: it is still returned at once, and is computed again in the background, after the response is sent (or after the command or job that asked). Past the second duration the value has expired and is computed before it is returned. Only one refresh runs at a time; a refresh that fails is reported and the stale value stays.

## Locks

A lock lets one process at a time do a piece of work. It has an owner, a random token, and it frees itself after its duration even if its owner never releases it.

```ts
import { cache } from 'mimarjs/cache'
import { defineCommand } from 'mimarjs/console'

export default defineCommand({
    name: 'reports:monthly',
    description: 'Build the monthly report, one process at a time.',
    async run({ io }) {
        const built = await cache.lock('reports:monthly', '10 minutes').get(async () => {
            // Build the report.
            return true
        })
        if (built === false) io.line('Another process is building the report.')
    },
})
```

<!-- setup
import { cache } from 'mimarjs/cache'
declare const owner: string
async function main() {
/* sample */
}
void main
-->
```ts
const lock = cache.lock('reports:monthly', '30s')
if (await lock.acquire()) {
    try { /* … */ } finally { await lock.release() }
}
await cache.lock('reports:monthly', '30s').block('5s', async () => { /* … */ })   // waits up to 5s, runs, releases
await lock.refresh('30s')                                                          // 30 more seconds from now
await cache.restoreLock('reports:monthly', owner).release()                        // from another process
```

| Call | Does |
| --- | --- |
| `lock.acquire()` | Takes the lock if it is free, and returns whether this owner holds it. Never waits. The owner may take it again, which extends it. |
| `lock.release()` | Releases the lock if this owner still holds it, and returns whether it did |
| `lock.get(work)` | Runs `work` if the lock is free, releases it, and returns what `work` returned; `false` when the lock was taken |
| `lock.block(wait, work?)` | Waits up to `wait` for the lock. With `work`: runs it, releases the lock and returns its result. Without: returns `true`, and the lock is yours to release. Throws `LockTimeoutError` when the wait runs out. |
| `lock.refresh(ttl?)` | Extends the lock to `ttl` (its own duration by default) from now, if this owner still holds it |
| `lock.owner` | The owner's token, to pass to another process |
| `cache.restoreLock(name, owner)` | The lock as held by `owner`, to release or refresh it elsewhere. A restored lock needs a duration to be refreshed: `refresh('30s')`. |

Releasing compares the owner atomically. If a lock outlived its duration and another owner took it, the first owner's `release()` returns `false` and leaves it with the new owner. Choose a duration longer than the work, and `refresh()` it from long work.

Locks are kept apart from values: `flush()` and `cache:clear` leave them, so running work keeps its lock. On the `database` store a lock is written outside the current transaction, so other processes see it at once and it outlives a rollback. On SQLite, which has one writer, it is written inside.

## Stores

| `CACHE_STORE` | Keeps entries |
| --- | --- |
| `memory` (default) | In the process, at most `CACHE_MEMORY_LIMIT` entries (10,000), dropping the least recently used. Each process and each test application has its own, so its locks only hold within one process. |
| `file` | In `storage/framework/cache`, one file per key, written to a temporary file and renamed into place. Shared by the processes on one machine. |
| `database` | In the `cache` and `cache_locks` tables. Shared by every process that uses the database. |
| `redis` | In Redis, on its own database (`REDIS_CACHE_DB`). Shared by every process that uses that Redis. See [Redis](redis.md). |
| `null` | Nowhere: every read misses and every lock is granted. For turning the cache off. |

### The database store

Set `CACHE_STORE=database`, and make the tables in a [migration](migrations.md):

```ts
import { cache } from 'mimarjs/cache'
import { defineMigration } from 'mimarjs/schema'

export default defineMigration(async () => {
    await cache.createTables()
})
```

`cache.createTables()` makes `CACHE_TABLE` (`cache`) and `<table>_locks` on `CACHE_CONNECTION`, or on the migration's connection when that is unset. Each has `key` (the primary key), `expiration` (epoch milliseconds, indexed), and `value` or `owner`. Keys are stored as the hex of their bytes, so `User` and `user` stay two keys on MySQL, whose text comparison ignores case.

### Expired entries

Redis removes expired entries itself. The `memory`, `file` and `database` stores skip them when reading and keep them until they are written over or pruned: run `npx mimar cache:prune` from time to time, such as daily.

## What else uses the cache

[Rate limits](rate-limiting.md), including the one-a-minute limit on verification mails, [password reset](passwords.md) tokens and the locks of [scheduled tasks](scheduling.md#preventing-overlaps) are kept in the default store. With a store that processes share (`file`, `database`, `redis`), they hold across every process of the application; with `memory` each process keeps its own. With `null` they are kept in memory too, so turning the cache off does not turn them off.

## Commands

| Command | Does |
| --- | --- |
| `npx mimar cache:clear [store]` | Removes every entry of the default store, or of the one named, under this application's prefix. Locks stay. |
| `npx mimar cache:forget <key> [store]` | Removes one key |
| `npx mimar cache:prune [store]` | Removes the expired entries and locks of the `memory`, `file` and `database` stores |

## Settings

| Variable | Default | Meaning |
| --- | --- | --- |
| `CACHE_STORE` | `memory` | The default store, from the table above or one a provider registers |
| `CACHE_PREFIX` | `<app-name>-cache-` | Put before every key and lock name, so applications can share a store |
| `CACHE_MEMORY_LIMIT` | `10000` | The most entries the `memory` store keeps |
| `CACHE_CONNECTION` | the default connection | The `database` store's connection |
| `CACHE_TABLE` | `cache` | The `database` store's table; its locks are in `<table>_locks` |

An unknown `CACHE_STORE`, a `CACHE_CONNECTION` that is not a database connection, and `CACHE_STORE=redis` without the `redis` package each stop the application at startup, saying what to change.

## Your own store

A package adds a store from its service provider. The store implements `CacheStore` from `mimarjs/cache`: strings in and out, ttls in milliseconds, and the lock operations.

<!-- setup
import type { Registrar } from 'mimarjs'
import type { CacheStore, CacheStoreContext } from 'mimarjs/cache'
declare const DynamoCacheStore: new (config: CacheStoreContext['config'], clock: CacheStoreContext['clock']) => CacheStore
declare const app: Registrar
-->
```ts
app.cache().extend('dynamo', (context) => new DynamoCacheStore(context.config, context.clock))
```

Check it with the conformance suite, which runs every built-in store through the same tests:

<!-- setup
import type { CacheStore, CacheStoreContext } from 'mimarjs/cache'
declare const DynamoCacheStore: new (config: CacheStoreContext['config'], clock: CacheStoreContext['clock']) => CacheStore
-->
```ts
import { testCacheStore } from 'mimarjs/testing/conformance'

testCacheStore('dynamo', (context) => new DynamoCacheStore(context.config, context.clock))
```

Pass `{ shared: false }` for a store that each process keeps to itself, and `{ clock: 'server' }` for one that expires entries by its own clock, as Redis does.

## Watching the cache

Every operation is traced on the diagnostics channel `mimar:cache.operation`, which `cacheOperationChannel` is. (`diagnostics.tracingChannel('mimar:cache.operation')` from `node:diagnostics_channel` gives the same channel.) Each event, a `CacheOperationEvent`, has the store's name, the operation (`get`, `put`, `lock.acquire`, …), the key, and for reads whether it hit.

```ts
import { cacheOperationChannel } from 'mimarjs/cache'

cacheOperationChannel.subscribe({
    asyncEnd: (event) => console.log(event.operation, event.key, event.hit),
})
```

## Testing

Each test application has its own `memory` store, so tests do not see each other's entries. To test against another store, set `CACHE_STORE` in the test's environment. Move time with `app.travel('11 minutes')` to see an entry expire: the `memory`, `file` and `database` stores read the application's clock.

## What it does not do

- No cache tags.
- No `failover` store, which would fall back to a second store when the first is down.
- No `rememberForever`: `remember` takes a ttl. Use `forever` and `get` for a value that never expires.
- No cache events to listen to; the diagnostics channel above is the way to watch it.
- `flush()` removes only this application's prefix. On Redis it scans for the prefix rather than emptying the database.

## Reference

From `mimarjs/cache`:

| Name | What it does |
| --- | --- |
| `cache` | The default store's cache, with the calls above, plus `cache.store(name)` for another store and `cache.createTables()` for a migration |
| `Cache` | One store's cache, which `cache.store(name)` returns: the same calls as `cache` |
| `Lock` | What `cache.lock()` and `cache.restoreLock()` return; see [Locks](#locks) |
| `LockTimeoutError` | Thrown by `lock.block()` when the wait runs out. Its `lock` is the lock's name. |
| `CacheValueError` | Thrown when a value is not plain data; see [Values](#values) |
| `CacheKeyError` | Thrown when a key or lock name is not a non-empty string |
| `CacheIntegerError` | Thrown by `increment()` and `decrement()` when the key holds something that is not a whole number |
| `UnknownCacheStoreError` | Thrown when a store name is neither built in nor registered with `app.cache().extend()`. It lists the names that are known. |
| `cacheOperationChannel` | The diagnostics channel that traces every cache operation; see [Watching the cache](#watching-the-cache) |
| `createCacheTables()` | What `cache.createTables()` runs: makes the `database` store's two tables, in a migration |
| `cacheColumns(table)`, `cacheLockColumns(table)` | The columns of the entries table and the locks table, for a migration that makes the tables itself instead of calling `cache.createTables()` |
| `MemoryCacheStore`, `FileCacheStore`, `DatabaseCacheStore`, `RedisCacheStore`, `NullCacheStore` | The built-in stores. `CACHE_STORE` picks one; an application builds one itself only to test a store, or to wrap one in a store of its own. |
| `CacheManager` | Builds and keeps the application's stores, and answers `cache.store(name)`. The framework makes it; an application rarely needs it. |

The classes are for a package that builds a cache by hand: `new Cache(options)` takes a store, a prefix and a clock, and `new CacheManager(options)` takes the configuration and the application's database and Redis connections.

| Type | Describes |
| --- | --- |
| `CacheStore` | A store, for [your own store](#your-own-store): `get`, `put`, `add`, `increment`, `forget`, `flush` and the four lock operations, with `many`, `prune` and `close` optional |
| `CacheStoreContext` | What a custom store's factory receives: `config`, `basePath` and `clock` |
| `CacheStoreFactory` | A function from a `CacheStoreContext` to a `CacheStore`: what `app.cache().extend()` takes |
| `CacheOptions` | What `new Cache()` takes: `name`, `store`, `prefix`, `clock`, whether the store's locks are `shared` between processes, and `report` for failures of background work |
| `CacheManagerOptions` | What `new CacheManager()` takes: `config`, `basePath`, `clock`, registered `drivers`, and the connections to the database and Redis |
| `DatabaseCacheStoreOptions` | What `new DatabaseCacheStore()` takes: a `connection` function, the `table` and the `clock` |
| `CacheOperationEvent` | The event of the diagnostics channel: `store`, `operation`, `key`, and `hit` for reads |

The rate limiter that shares this module (`RateLimiter`, `Limit`, `RateLimitStore`, `CacheRateLimitStore`, `MemoryRateLimitStore`, `Attempt` and `BucketState`) is in [Rate limiting](rate-limiting.md).

## Coming from Laravel

The same stores, variable names and methods (`remember`, `flexible`, `add`, `lock`, `restoreLock`, `block`), through `cache` instead of the `Cache` facade. A ttl is a duration such as `'10 minutes'`, never a number of seconds, and `remember` needs one. Values are JSON, not PHP serialization: a model is refused instead of cached. `cache:clear` keeps locks, where Laravel's removes them with the entries.
