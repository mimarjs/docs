# Redis

Redis is an in-memory store that every process of an application can share. The `redis` [cache](cache.md) store, the `redis` [session](session.md#the-redis-driver) driver and the `redis` [queue](queues.md#redis) driver keep their entries there, [WebSocket servers](websockets.md) scale through it, and `redis.connection()` gives you the client itself for anything else: counters, sets, sorted sets, streams.

Install the client first. It is an optional peer of Mimar, so applications that do not use Redis do not download it:

```bash
npm install redis
```

```ts
import { type HttpRequest, json } from 'mimarjs/http'
import { redis } from 'mimarjs/redis'

export async function visit(_request: HttpRequest) {
    const visits = await redis.connection().incr('visits')
    return json({ visits })
}
```

`redis.connection()` is a [node-redis](https://github.com/redis/node-redis) client, not a wrapper: every Redis command is a method on it (`get`, `set`, `incr`, `zAdd`, `xRead`, …), and `sendCommand(['CLIENT', 'INFO'])` sends any other. The framework does not add a key prefix; put one in your keys if several applications share a database.

## Connections

| Name | Database | Used by |
| --- | --- | --- |
| `default` | `REDIS_DB` (0) | `redis.connection()`, the `redis` session driver, the `redis` queue driver (`REDIS_QUEUE_CONNECTION`) and WebSocket scaling |
| `cache` | `REDIS_CACHE_DB` (1) | `redis.connection('cache')` and the `redis` cache store |

Both connect to the same server. The cache has a database of its own, so emptying one never empties the other.

A connection opens on its first command, and commands sent while it connects wait for it. It closes when the application stops, after the commands in flight finish. When the connection drops, it reconnects by itself, waiting at most three seconds between attempts, and the failure is logged once as a warning until it is back. A command that cannot be sent within `REDIS_TIMEOUT` (5 seconds) fails, so a request does not hang while Redis is down.

Add connections in `config/redis.ts`:

```ts
import { defineConfig } from 'mimarjs'

export default defineConfig('redis', (redis, env) => {
    redis.connections.queue = { ...redis.connections.default!, database: env.number('REDIS_QUEUE_DB', 2) }
})
```

A connection takes `url`, `host`, `port`, `username`, `password`, `database` and `timeout`.

## Settings

| Variable | Default | Meaning |
| --- | --- | --- |
| `REDIS_URL` | unset | `redis://`, `rediss://` (TLS) or `unix://`. When set, it gives the address and the credentials; a database in its path (`redis://host:6379/2`) is the default for `REDIS_DB`. |
| `REDIS_HOST`, `REDIS_PORT` | `127.0.0.1`, `6379` | The server, when there is no URL |
| `REDIS_USERNAME`, `REDIS_PASSWORD` | unset | Credentials, when there is no URL |
| `REDIS_DB` | `0` | The `default` connection's database |
| `REDIS_CACHE_DB` | `1` | The `cache` connection's database |
| `REDIS_TIMEOUT` | `5s` | How long a command waits to be sent while the connection is down |

A port or database number that is not one stops the application at startup. Messages name the server as `host:port/database`, never with its password.

## Watching commands

node-redis traces its own commands on the diagnostics channel `node-redis:command`, which an OpenTelemetry instrumentation or your own subscriber can read.

## Testing

Tests that need Redis use a real server, such as one in Docker. Point them at it with `REDIS_URL` in the test's environment, and give them databases of their own with `REDIS_DB` and `REDIS_CACHE_DB`.

## What it does not do

- No cluster or Sentinel connections yet.
- No key prefix of its own.
- No publish and subscribe helpers; use a second client from node-redis's `duplicate()` for subscriptions.

## Reference

From `mimarjs/redis`:

| Name | What it does |
| --- | --- |
| `redis.connection(name?)` | The node-redis client of a connection: `default` unless named |
| `RedisManager` | The class behind `redis`, resolved from the container: `connection(name?)`, `names()`, `installed()` and `close()`. Applications call `redis`; a test or a package that makes its own manager passes it the `redis` configuration and the application's base path. |
| `MissingRedisPackageError` | Thrown when a connection is used and the `redis` package is not installed; the message gives the `npm install redis` command |
| `UnknownRedisConnectionError` | Thrown for a connection name that is not configured; the message lists the ones that are |

| Type | Describes |
| --- | --- |
| `RedisClient` | A node-redis client, the type `redis.connection()` returns: `function count(client: RedisClient)` |

## Coming from Laravel

`Redis::connection()` is `redis.connection()`, with the same `default` and `cache` connections and the same variables. The client is node-redis, so commands are camel-cased methods (`zAdd`, `hGetAll`) taking objects for options, instead of phpredis or Predis.
