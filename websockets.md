# The WebSocket server

`npx mimar reverb:start` runs a WebSocket server that speaks the Pusher protocol, the one Laravel Reverb speaks. Laravel Echo and pusher-js connect to it, and the application's `reverb` [broadcast connection](broadcasting.md) publishes to it. You need no Laravel Reverb install and no Pusher account, in development or on your own servers.

```bash
npx mimar reverb:install
npm install
npx mimar reverb:start
```

```text
The WebSocket server listens on 0.0.0.0:8080 for 482915 (Ctrl+C to stop).
```

It serves public, private and presence channels, cache channels, and the client events Echo's `whisper` sends. Several server processes can serve as one through Redis.

## Setting up

`npx mimar reverb:install` sets an application up for the server:

- It writes the server's credentials and address into `.env`, with the `VITE_REVERB_*` variables Echo reads, and sets `BROADCAST_CONNECTION=reverb`.
- It adds Echo (`@laravel/echo-react`, `@laravel/echo-vue` or `@laravel/echo-svelte`, for the application's pages), pusher-js and `ws` to `package.json`. Run `npm install` after it.
- It configures Echo in the page script, `resources/js/app.tsx` (`app.ts` with Vue or Svelte), and gives it to Inertia for [live props](inertia.md#live-props): `live: echo()` in `createInertiaApp()`.
- It creates `routes/channels.ts`, where [channels are authorized](broadcasting.md#authorizing-channels), and mounts it in `bootstrap/app.ts`.

It keeps the variables `.env` already has and the setup the files already have, so a second run changes nothing. Where `bootstrap/app.ts` or the page script does not read as a new application has it, the command prints the lines to add instead of editing the file.

The server and the application read the same `REVERB_APP_*` credentials from `.env`. The application signs what it publishes with the secret, and the server checks the signature:

```ini
BROADCAST_CONNECTION=reverb

REVERB_APP_ID=my-app
REVERB_APP_KEY=my-key
REVERB_APP_SECRET=my-secret

# Where the application and browsers reach the server
REVERB_HOST=localhost
REVERB_PORT=8080
REVERB_SCHEME=http

# Where the server listens
REVERB_SERVER_HOST=0.0.0.0
REVERB_SERVER_PORT=8080
```

`reverb:install` picks a random key and secret. To pick your own, make them long and random, such as two runs of `openssl rand -hex 16`, and keep the secret on the server. Browsers know only the key. Without `REVERB_APP_ID`, `reverb:start` stops and says which variables it needs.

The server runs on the [`ws`](https://github.com/websockets/ws) package, which Mimar leaves out of its own dependencies, as only the applications that run the server need it. `reverb:start` says so when it is missing.

Run it as its own process, beside the web server and the queue worker:

| Process | Command |
| --- | --- |
| Web server | `node main.ts` |
| Queue worker, which sends the broadcasts | `npx mimar queue:work` |
| WebSocket server | `npx mimar reverb:start` |

`--host` and `--port` override `REVERB_SERVER_HOST` and `REVERB_SERVER_PORT` for one run. `--debug` prints each connection, subscription, message and event as it happens. Ctrl+C or SIGTERM stops the server. Before closing each connection, it tells the browser to reconnect, so Echo finds the server again when it comes back.

### In development

`npm run dev` ([`mimar dev`](installation.md#developing)) runs the server beside the application when `BROADCAST_CONNECTION=reverb`, with its lines marked `reverb`:

```text
reverb | The WebSocket server listens on 0.0.0.0:8080 for 482915 (Ctrl+C to stop).
```

It keeps running while the application restarts after a change, so the browsers stay connected. `--no-reverb` leaves it out, for when you run `reverb:start --debug` in a terminal of its own. When `ws` is not installed, `mimar dev` says so and runs the rest.

## Allowed origins

A browser says which page opened its connection in the `Origin` header. The server accepts connections from the host of `APP_URL` only, so another site cannot use your server for its own pages. To accept others, list their hosts:

```ini
REVERB_APP_ALLOWED_ORIGINS=shop.example.com,*.shop.example.com
```

The host is matched without the scheme or port, and `*` matches any characters, dots included: `example.*` matches `example.evil.com`, so write the whole host, with `*` only at the start, as in `*.example.com`. `reverb:start` warns of a pattern that reaches beyond one host and its subdomains, such as `example.*`, `*example.com` or `*.com`, and starts anyway. A lone `*` accepts every origin, including clients that send none, such as pusher-js in Node. A refused connection is told `Origin not allowed` (4009) and closed.

## Channels

| Channel | Who may subscribe |
| --- | --- |
| `news` | Anyone |
| `private-orders.1` | A browser the application signed for |
| `presence-rooms.1` | A browser the application signed for as a member. The others see who is there |
| `cache-prices`, `private-cache-…`, `presence-cache-…` | As above. Each new subscriber receives the channel's latest event at once |

For a private or presence channel, Echo first posts to the application's `/broadcasting/auth`, which runs the callback in `routes/channels.ts` ([Authorizing channels](broadcasting.md#authorizing-channels)). The application signs its answer with `REVERB_APP_SECRET`. The server lets the browser in only with that signature, made for this connection and this channel. Any other is answered with `Connection is unauthorized` (4009), and the connection stays open.

`private-encrypted-` channels are private channels too. The server passes their events on without reading them.

Only a presence channel takes `channel_data`, the member the application signed. A subscription that sends it for any other channel, signed or not, is answered with a `pusher:subscription_error` of type `InvalidChannelData`, and no subscription. Echo and pusher-js never send it there.

A channel's name has letters, digits and `_ - = @ , . ;`, and at most 164 characters. A subscription to any other name is answered with a `pusher:subscription_error` of type `InvalidChannelName`. The HTTP API answers 422 for an event on such a channel, and 400 for a question about one.

### Presence channels

A browser that joins a presence channel receives its members. The others hear that someone joined or left, which Echo's `here`, `joining` and `leaving` receive:

<!-- setup
declare const room: { id: number }
declare function setUsers(users: Member[] | ((users: Member[]) => Member[])): void
interface Member {
    id: number
    name: string
}
-->
```ts
import { echo } from '@laravel/echo-react'

echo()
    .join(`rooms.${room.id}`)
    .here((users: Member[]) => setUsers(users))
    .joining((user: Member) => setUsers((users) => [...users, user]))
    .leaving((user: Member) => setUsers((users) => users.filter((other) => other.id !== user.id)))
```

Each user counts once, however many tabs they have open. The others hear that a user joined when the first tab subscribes, and that they left when the last one leaves. A user is the `id` the channel callback returned, so the number `1` and the string `"1"` are one user.

### Cache channels

A channel whose name starts with `cache-`, `private-cache-` or `presence-cache-` keeps its latest event. A browser that subscribes receives it right away, so a page shows the current state without waiting for the next event. When there is none yet, the browser receives `pusher:cache_miss`, which pusher-js passes on as an event of the same name.

<!-- setup
declare function setPrice(price: number): void
-->
```ts
import { echo } from '@laravel/echo-react'

echo()
    .channel('cache-prices')
    .listen('.PriceChanged', (event: { price: number }) => setPrice(event.price))
```

The server keeps the event while the channel has subscribers, and forgets it when the last one leaves.

### Client events

Echo's `whisper` sends an event from one browser straight to the other subscribers of a channel, without the application. Use it for "is typing…" notices and cursors:

<!-- setup
declare const chat: { id: number }
declare const user: { name: string }
declare function showTyping(name: string): void
-->
```ts
import { echo } from '@laravel/echo-react'

const channel = echo().private(`chat.${chat.id}`)
channel.whisper('typing', { name: user.name })
channel.listenForWhisper('typing', (event: { name: string }) => showTyping(event.name))
```

They go on private and presence channels only. The sender does not receive its own event. On a presence channel the server adds the sender's `user_id`, so one member cannot speak for another. Which browsers may send them is up to `REVERB_APP_ACCEPT_CLIENT_EVENTS_FROM`:

| Value | Accepts client events from |
| --- | --- |
| `members` (default) | The connections subscribed to the channel. Others are told `The client is not a member of the specified channel.` (4009) |
| `all` | Any connection to the application |
| `none` | No connection. Each one is told `The app does not have client messaging enabled.` (4301) |

The rate limit below counts client events with every other message a browser sends.

## Limits

| Variable | Default | What it limits |
| --- | --- | --- |
| `REVERB_APP_MAX_CONNECTIONS` | none | Connections open at once. One more is told `Application is over connection quota` (4004) and closed |
| `REVERB_APP_MAX_SUBSCRIPTIONS` | `100` | Channels one connection is subscribed to at once. One more is answered with a `pusher:subscription_error` of type `LimitReached`, and the connection stays open |
| `REVERB_APP_MAX_MESSAGE_SIZE` | `10000` | Bytes in one message from a browser. A larger one closes the connection with 1009 |
| `REVERB_MAX_REQUEST_SIZE` | `64kb` | Bytes in one HTTP API request from the application. A larger one is refused with 413 |
| `REVERB_APP_PING_INTERVAL` | `60s` | How long a connection may stay silent before the server pings it. One that stays silent as long again is told `Pong reply not received in time` (4201) and closed |
| `REVERB_APP_ACTIVITY_TIMEOUT` | `30s` | How long browsers wait without hearing from the server before they ping it, which the server tells them when they connect |

Messages from browsers can be rate limited too, off by default:

```ini
REVERB_APP_RATE_LIMITING_ENABLED=true
REVERB_APP_RATE_LIMIT_MAX_ATTEMPTS=60
REVERB_APP_RATE_LIMIT_DECAY_SECONDS=1
REVERB_APP_RATE_LIMIT_TERMINATE=false
```

A connection that sends more than 60 messages in a second is told `Rate limit exceeded` (4301) for each extra one. With `REVERB_APP_RATE_LIMIT_TERMINATE=true`, it is closed instead. In production, turn rate limiting on: the origin check does not stop a script, which sends any `Origin` it likes.

## Several applications

One server can serve several applications, each with its own credentials, origins and limits. The one in `REVERB_APP_*` is the first; add the others in `config/reverb.ts`:

```ts
import { defineConfig } from 'mimarjs'

export default defineConfig('reverb', (reverb, env) => {
    reverb.apps.push({
        id: env.string('ADMIN_REVERB_APP_ID', ''),
        key: env.string('ADMIN_REVERB_APP_KEY', ''),
        secret: env.string('ADMIN_REVERB_APP_SECRET', ''),
        allowedOrigins: ['admin.example.com'],
        pingInterval: env.duration('ADMIN_REVERB_PING_INTERVAL', '60s'),
        activityTimeout: env.duration('ADMIN_REVERB_ACTIVITY_TIMEOUT', '30s'),
        maxMessageSize: 10_000,
        maxConnections: 1_000,
        maxSubscriptions: 100,
        acceptClientEventsFrom: 'members',
        rateLimiting: { enabled: false, maxAttempts: 60, decay: env.duration('ADMIN_REVERB_RATE_DECAY', '1s'), terminate: false },
    })
})
```

Browsers connect with an application's key, and each application publishes with its id. Two applications with one id or one key stop the server at startup.

## Behind a proxy

The server speaks plain `ws://` and `http://`. In production, put it behind the proxy that terminates TLS for the application, and pass the WebSocket upgrade through. With nginx:

```nginx
location /app/ {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "Upgrade";
    proxy_set_header Host $host;
    proxy_read_timeout 120s;
}

location /apps/ {
    proxy_pass http://127.0.0.1:8080;
}
```

Then set `REVERB_HOST` to the public host, `REVERB_PORT=443` and `REVERB_SCHEME=https`, for the application and for Echo's `VITE_REVERB_*` variables. `REVERB_SERVER_PATH=/reverb` moves every route under `/reverb`, for a proxy that forwards one path to the server.

A signed HTTP API request can be sent again for ten minutes, as Pusher's can. Keep the application's requests to the server (`REVERB_HOST`, `REVERB_SCHEME`) on a private network or on `https`.

## Running several servers

A server process holds the connections it accepts. To spread them over several processes, or several machines, let the processes share what they know through Redis:

```ini
REVERB_SCALING_ENABLED=true
REVERB_SCALING_CHANNEL=reverb
```

The processes then serve as one server:

- An event the application publishes through any process reaches the subscribers of every process. So do client events and the news that a presence member joined or left.
- A presence channel counts each user once across the processes, and a cache channel replays its latest event to a subscriber on any of them.
- The HTTP API of any process answers for all of them: the channels, their counts and users, the connections, and `terminate_connections`.

They use the application's `default` [Redis connection](redis.md), from `REDIS_URL` or `REDIS_HOST`. `REVERB_SCALING_CHANNEL` names the pub/sub channel and prefixes the keys they keep. Give every process the same one, and another server sharing that Redis a different one. Every process trusts what it reads on that channel: anything that can publish there can send any message to the subscribers of any channel, private and presence ones included, and close any user's connections. Let only the application and the WebSocket processes reach that Redis server, and give each deployment its own `REVERB_SCALING_CHANNEL`. `reverb:start` says when it scales:

```text
The WebSocket server listens on 0.0.0.0:8080 for 482915 with the others on the Redis channel "reverb" (Ctrl+C to stop).
```

Put a load balancer in front of the processes. A browser's connection stays with the process it reached, and the application's broadcaster may publish through any of them.

A process that stops tells the others which presence members left with it. One that dies, killed or with its machine gone, falls silent instead: each process tells Redis it is alive every 5 seconds, and the others forget one silent for 15 seconds, telling the browsers its members left. A process that stalled that long records its subscriptions again when it comes back.

`REVERB_APP_MAX_CONNECTIONS` limits each process on its own.

## Performance

On one Apple M4 machine, with the load generator on the same machine (`pnpm bench websockets` in the framework's repository, recorded in `benchmarks/results/websockets.json`):

| Measured | Result |
| --- | --- |
| 10,000 idle connections | 85 MB of the server's memory, about 9 KB each |
| An event to 1,000 subscribers, among 10,000 open connections | 1.9 ms median and 12.4 ms at the 99th percentile, from the HTTP API request to each browser |
| Events sent back to back to those 1,000 | 300,000 deliveries a second |
| Two processes through Redis, 500 subscribers on each | 2.2 ms median, 5.5 ms at the 99th percentile; 285,000 deliveries a second |

They are a smoke test on one machine, not a promise: a real network, a proxy and browsers add their own time. The server suits development and production on one machine or a few. For fan-out far larger than this, point `BROADCAST_CONNECTION` at a hosted Pusher-compatible service.

## Counting what it does

Each connection, subscription, message and event is reported on the diagnostics channel `mimar:reverb.activity`, the same entries `--debug` prints. Subscribe in a service provider's `boot`, which runs in the `reverb:start` process too, to count them for your metrics:

```ts
import diagnostics from 'node:diagnostics_channel'

diagnostics.subscribe('mimar:reverb.activity', (activity) => {
    const { kind } = activity as { kind: string }
    if (kind === 'connected' || kind === 'disconnected') console.log(kind)
})
```

## The HTTP API

The application's broadcaster publishes through these routes, signed with the app's secret as Pusher signs them. A request without a valid signature, or signed more than ten minutes before or after the server's clock, is refused with 401.

| Route | Does |
| --- | --- |
| `POST /apps/{id}/events` | Sends an event to one or more channels, leaving out `socket_id` |
| `POST /apps/{id}/batch_events` | Sends several events, each to one channel |
| `GET /apps/{id}/channels` | The channels with subscribers, `filter_by_prefix`, and `info=subscription_count` or, for presence channels, `user_count` |
| `GET /apps/{id}/channels/{channel}` | Whether one channel is occupied, with the same `info` |
| `GET /apps/{id}/channels/{channel}/users` | The ids of a presence channel's users |
| `GET /apps/{id}/connections` | How many connections are subscribed to a channel |
| `POST /apps/{id}/users/{user}/terminate_connections` | Closes every connection that joined a presence channel as this user |
| `GET /up` | `{"health":"OK"}` while the server runs, for a load balancer's health check |

An event that is not valid is answered with 422 and the problems by field, in the words of Laravel's validator, as Laravel Reverb answers.

After `terminate_connections`, Echo reconnects and asks `/broadcasting/auth` again for each channel. Refuse the user there too, or they come back.

## Testing

An application's tests need no server: [`broadcast.fake()`](broadcasting.md#testing) checks what would be broadcast. To see a page receive events in the browser, run `reverb:start --debug` beside the development server and watch what it prints. It prints each subscription, such as `Connection 1234.5678 subscribed to private-users.1.`, and each event with how many connections it reached.

## What it does not do

- No user authentication (Echo's `signin()`, Pusher's `pusher:signin`) or user channels. `terminate_connections` finds a user through their presence channels, as Laravel Reverb does.
- No limit on the members of a presence channel, where Pusher Channels stops at 100.
- Scaling needs one Redis server. Redis Cluster is not supported.
- No TLS of its own: put it behind a proxy for `wss://`.
- No Laravel Pulse cards. The activity channel gives the counts.

## Coming from Laravel

`php artisan reverb:install` is `npx mimar reverb:install`, which also does what `php artisan install:broadcasting` does: Echo, and `routes/channels.ts` mounted in `bootstrap/app.ts`. `php artisan reverb:start` is `npx mimar reverb:start`, with `--host`, `--port` and `--debug`. `REVERB_SCALING_ENABLED` and `REVERB_SCALING_CHANNEL` scale it through Redis as they scale Laravel Reverb. The environment variables are Laravel Reverb's, and `config/reverb.php` is `config/reverb.ts`. Echo, pusher-js and the HTTP API are the same, so either server works with a Mimar application, and Mimar's server works with a Laravel one.

A few differences:
- Durations carry their unit: `REVERB_APP_PING_INTERVAL=60s`, not `60`.
- Allowed origins come from `REVERB_APP_ALLOWED_ORIGINS` and default to `APP_URL`'s host, where Laravel's config allows every origin.
- `REVERB_MAX_REQUEST_SIZE` defaults to 64 KB rather than 10,000 bytes, so the largest broadcast the application sends, 10 KB of data on 100 channels, always fits.
- The server has no TLS options; a proxy terminates TLS.
