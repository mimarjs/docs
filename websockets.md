# The WebSocket server

`npx mimar reverb:start` runs a WebSocket server that speaks the Pusher protocol, the one Laravel Reverb speaks. Laravel Echo and pusher-js connect to it, and the application's `reverb` [broadcast connection](broadcasting.md) publishes to it. You need no Laravel Reverb install and no Pusher account, in development or on your own servers.

```bash
npm install ws
npx mimar reverb:start
```

```text
The WebSocket server listens on 0.0.0.0:8080 for my-app (Ctrl+C to stop).
```

This version serves public channels. Private and presence channels, and client events, are not served yet (see [What it does not do](#what-it-does-not-do)). Until they are, use Laravel Reverb or Pusher Channels for them.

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
| `GET /apps/{id}/channels` | The channels with subscribers, `filter_by_prefix` and `info=subscription_count` |
| `GET /apps/{id}/channels/{channel}` | Whether one channel is occupied, with `info=subscription_count` |
| `GET /apps/{id}/connections` | How many connections are subscribed to a channel |
| `GET /up` | `{"health":"OK"}` while the server runs, for a load balancer's health check |

An event that is not valid is answered with 422 and the problems by field, in the words of Laravel's validator, as Laravel Reverb answers.

## Testing

An application's tests need no server: [`broadcast.fake()`](broadcasting.md#testing) checks what would be broadcast. To see a page receive events in the browser, run `reverb:start --debug` beside the development server and watch what it prints.

## What it does not do

- Private and presence channels are not served yet. A subscription to one is answered with `pusher:subscription_error`. Client events (Echo's `whisper`), cache channels and closing a user's connections from the HTTP API need them, and are not served either.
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
