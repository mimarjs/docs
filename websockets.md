# The WebSocket server

`npx mimar reverb:start` runs a WebSocket server that speaks the Pusher protocol, the one Laravel Reverb speaks. Laravel Echo and pusher-js connect to it, and the application's `reverb` [broadcast connection](broadcasting.md) publishes to it. You need no Laravel Reverb install and no Pusher account, in development or on your own servers.

```bash
npm install ws
npx mimar reverb:start
```

```text
The WebSocket server listens on 0.0.0.0:8080 for my-app (Ctrl+C to stop).
```

It serves public, private and presence channels, cache channels, and the client events Echo's `whisper` sends.

## Setting up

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

Pick a long random key and secret, such as two runs of `openssl rand -hex 16`, and keep the secret on the server. Browsers know only the key. Without `REVERB_APP_ID`, `reverb:start` stops and says which variables it needs.

The server runs on the [`ws`](https://github.com/websockets/ws) package, which Mimar leaves out of its own dependencies, as only the applications that run the server need it. `reverb:start` says so when it is missing.

Run it as its own process, beside the web server and the queue worker:

| Process | Command |
| --- | --- |
| Web server | `node main.ts` |
| Queue worker, which sends the broadcasts | `npx mimar queue:work` |
| WebSocket server | `npx mimar reverb:start` |

`--host` and `--port` override `REVERB_SERVER_HOST` and `REVERB_SERVER_PORT` for one run. `--debug` prints each connection, subscription, message and event as it happens. Ctrl+C or SIGTERM stops the server. Before closing each connection, it tells the browser to reconnect, so Echo finds the server again when it comes back.

## Allowed origins

A browser says which page opened its connection in the `Origin` header. The server accepts connections from the host of `APP_URL` only, so another site cannot use your server for its own pages. To accept others, list their hosts:

```ini
REVERB_APP_ALLOWED_ORIGINS=shop.example.com,*.shop.example.com
```

The host is matched without the scheme or port, and `*` matches any part of it. A lone `*` accepts every origin, including clients that send none, such as pusher-js in Node. A refused connection is told `Origin not allowed` (4009) and closed.

## Channels

| Channel | Who may subscribe |
| --- | --- |
| `news` | Anyone |
| `private-orders.1` | A browser the application signed for |
| `presence-rooms.1` | A browser the application signed for as a member. The others see who is there |
| `cache-prices`, `private-cache-…`, `presence-cache-…` | As above. Each new subscriber receives the channel's latest event at once |

For a private or presence channel, Echo first posts to the application's `/broadcasting/auth`, which runs the callback in `routes/channels.ts` ([Authorizing channels](broadcasting.md#authorizing-channels)). The application signs its answer with `REVERB_APP_SECRET`. The server lets the browser in only with that signature, made for this connection and this channel. Any other is answered with `Connection is unauthorized` (4009), and the connection stays open.

`private-encrypted-` channels are private channels too. The server passes their events on without reading them.

### Presence channels

A browser that joins a presence channel receives its members. The others hear that someone joined or left, which Echo's `here`, `joining` and `leaving` receive:

```js
Echo.join(`rooms.${room.id}`)
    .here((users) => setUsers(users))
    .joining((user) => setUsers((users) => [...users, user]))
    .leaving((user) => setUsers((users) => users.filter((other) => other.id !== user.id)))
```

Each user counts once, however many tabs they have open. The others hear that a user joined when the first tab subscribes, and that they left when the last one leaves. A user is the `id` the channel callback returned, so the number `1` and the string `"1"` are one user.

### Cache channels

A channel whose name starts with `cache-`, `private-cache-` or `presence-cache-` keeps its latest event. A browser that subscribes receives it right away, so a page shows the current state without waiting for the next event. When there is none yet, the browser receives `pusher:cache_miss`, which pusher-js passes on as an event of the same name.

```js
Echo.channel('cache-prices').listen('.PriceChanged', (event) => setPrice(event.price))
```

The server keeps the event while the channel has subscribers, and forgets it when the last one leaves.

### Client events

Echo's `whisper` sends an event from one browser straight to the other subscribers of a channel, without the application. Use it for "is typing…" notices and cursors:

```js
const channel = Echo.private(`chat.${chat.id}`)
channel.whisper('typing', { name: user.name })
channel.listenForWhisper('typing', (event) => showTyping(event.name))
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

A connection that sends more than 60 messages in a second is told `Rate limit exceeded` (4301) for each extra one. With `REVERB_APP_RATE_LIMIT_TERMINATE=true`, it is closed instead.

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

An application's tests need no server: [`broadcast.fake()`](broadcasting.md#testing) checks what would be broadcast. To see a page receive events in the browser, run `reverb:start --debug` beside the development server and watch what it prints.

## What it does not do

- No user authentication (Echo's `signin()`, Pusher's `pusher:signin`) or user channels. `terminate_connections` finds a user through their presence channels, as Laravel Reverb does.
- No limit on the members of a presence channel, where Pusher Channels stops at 100.
- One process holds every connection. Several server processes do not share them yet.
- It does not start with `mimar dev`; run it in its own terminal.
- No TLS of its own: put it behind a proxy for `wss://`.
- No metrics or Laravel Pulse cards.

## Coming from Laravel

`php artisan reverb:start` is `npx mimar reverb:start`, with `--host`, `--port` and `--debug`. The environment variables are Laravel Reverb's, and `config/reverb.php` is `config/reverb.ts`. Echo, pusher-js and the HTTP API are the same, so either server works with a Mimar application, and Mimar's server works with a Laravel one.

A few differences:
- Durations carry their unit: `REVERB_APP_PING_INTERVAL=60s`, not `60`.
- Allowed origins come from `REVERB_APP_ALLOWED_ORIGINS` and default to `APP_URL`'s host, where Laravel's config allows every origin.
- `REVERB_MAX_REQUEST_SIZE` defaults to 64 KB rather than 10,000 bytes, so the largest broadcast the application sends, 10 KB of data on 100 channels, always fits.
- The server has no TLS options; a proxy terminates TLS.
