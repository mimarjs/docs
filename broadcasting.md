# Broadcasting

Broadcasting sends what happens on the server to the browsers watching it, over WebSockets. A customer's order page shows "Shipped" the moment the warehouse marks it, with no reload and no polling. The application publishes each message to a WebSocket server, such as [Laravel Reverb](https://reverb.laravel.com) or [Pusher Channels](https://pusher.com/channels). The browser subscribes there with [Laravel Echo](https://github.com/laravel/echo).

An event broadcasts when its definition says where to:

```ts
// app/events/order-shipped.ts
import { privateChannel } from 'mimarjs/broadcast'
import { defineEvent } from 'mimarjs/events'

export const OrderShipped = defineEvent<{ orderId: number; userId: number; trackingUrl: string }>('orders.shipped', {
    broadcast: {
        on: (order) => privateChannel(`orders.${order.orderId}`),
        with: (order) => ({ orderId: order.orderId, trackingUrl: order.trackingUrl }),
        as: 'OrderShipped',
    },
})
```

`routes/channels.ts` says who may listen to a private channel:

```ts
import type { Channels } from 'mimarjs/broadcast'
import { Order } from 'app/models/order'

export default (channel: Channels) => {
    channel.private('orders.{order}', async (user, { order }) => (await Order.find(order))?.userId === user.id)
}
```

The page listens:

```js
import { useEcho } from '@laravel/echo-react'

useEcho(`orders.${order.id}`, '.OrderShipped', (event) => {
    setTrackingUrl(event.trackingUrl)
})
```

Each time `OrderShipped` is dispatched, the order's owner sees it on every page that listens. Anyone else is refused the channel.

## How it works

1. `OrderShipped.dispatch(…)` puts the broadcast on the queue, as the job `mimar:broadcast`, before the event's listeners run.
2. A worker runs the job. It sends the channels, the name and the data to the WebSocket server's HTTP API, signed with the app's secret.
3. The server pushes the message to every browser subscribed to those channels.

A browser subscribes to a public channel freely. For a private or presence channel, Echo first asks the application: it posts to `/broadcasting/auth`, which asks `routes/channels.ts` and signs the answer. The WebSocket server checks that signature before it lets the browser in.

## Setting up

### The WebSocket server

Mimar sends to a server that speaks the Pusher protocol. `npx mimar reverb:start` runs one beside the application ([The WebSocket server](websockets.md)), which serves public channels for now. For private and presence channels, run [Laravel Reverb](https://laravel.com/docs/reverb), or use Pusher Channels or another Pusher-compatible service. Then give the application the app's credentials:

```ini
BROADCAST_CONNECTION=reverb
REVERB_APP_ID=my-app
REVERB_APP_KEY=my-key
REVERB_APP_SECRET=my-secret
REVERB_HOST=localhost
REVERB_PORT=8080
REVERB_SCHEME=http
```

For Pusher Channels, `BROADCAST_CONNECTION=pusher` with `PUSHER_APP_ID`, `PUSHER_APP_KEY`, `PUSHER_APP_SECRET` and `PUSHER_APP_CLUSTER`. `PUSHER_HOST`, `PUSHER_PORT` and `PUSHER_SCHEME` point it at another Pusher-compatible server. When `BROADCAST_CONNECTION` names a connection that lacks its credentials, the application stops at startup and names the variables it needs.

The default connection is `null`, which drops every broadcast, so an application that does not broadcast needs nothing.

### The queue

Every broadcast goes through the queue, so run a worker: `npx mimar queue:work`. `BROADCAST_QUEUE_CONNECTION` and `BROADCAST_QUEUE` choose where broadcasts go; by default they use the queue connection's own queue. On the `sync` connection, a broadcast is sent at once.

A broadcast job is tried 3 times, 5 and then 30 seconds apart. A server that refuses it outright, such as with a bad signature, fails the job at once, and the failure is recorded in `failed_jobs` with the server's answer.

### Channel authorization

Register `routes/channels.ts` in `bootstrap/app.ts`, next to the route files:

<!-- snippet -->
```ts
import channels from 'app/routes/channels'

export const app = Application.configure({ basePath: `${import.meta.dirname}/..` })
    .withRouting((routing) => {
        routing.web(web).channels(channels)
    })
    .create()
```

With a channels file, the application answers `POST /broadcasting/auth` in the `web` group, so the session's user is the one asking. Without one, there is no such route.

### The browser

Install Echo and the Pusher client, then configure Echo once, where the page's script starts:

```bash
npm install @laravel/echo-react pusher-js
```

```js
import { configureEcho } from '@laravel/echo-react'

configureEcho({
    broadcaster: 'reverb',
    key: import.meta.env.VITE_REVERB_APP_KEY,
    wsHost: import.meta.env.VITE_REVERB_HOST,
    wsPort: import.meta.env.VITE_REVERB_PORT,
    wssPort: import.meta.env.VITE_REVERB_PORT,
    forceTLS: import.meta.env.VITE_REVERB_SCHEME === 'https',
    enabledTransports: ['ws', 'wss'],
})
```

Vite gives the page the `.env` variables that start with `VITE_`, so add `VITE_REVERB_APP_KEY="${REVERB_APP_KEY}"` and the others. [Laravel's broadcasting guide](https://laravel.com/docs/broadcasting#client-side-installation) covers Echo itself: Vue, plain JavaScript and Pusher Channels.

## Broadcasting events

An event broadcasts when its definition has `broadcast`:

| Option | Says |
| --- | --- |
| `on(payload)` | The channel or channels the event goes out on, made by `channel()`, `privateChannel()` or `presenceChannel()` |
| `with(payload)` | The data subscribers receive, an object. Default: the whole payload |
| `as` | The event's name on the channel. Default: the event's own name, `orders.shipped` |
| `queue` | The queue the broadcast goes on. Default: `BROADCAST_QUEUE` |

`on` and `with` receive the payload, typed. An event whose payload is not an object, such as a number, must say what subscribers receive with `with`; leaving it out is a type error:

```ts
import { channel } from 'mimarjs/broadcast'
import { defineEvent } from 'mimarjs/events'

export const VisitorsCounted = defineEvent<number>('visitors.counted', {
    broadcast: { on: () => channel('dashboard'), with: (count) => ({ count }) },
})
```

Send only what the page needs. The data goes to every subscriber's browser, and a broadcast carries at most 10 KB, Pusher's limit. A larger one is refused at dispatch, saying how large it was. Send ids, and let the page fetch the rest.

Echo listens for a name given with `as` with a leading dot: `useEcho(channel, '.OrderShipped', …)`. Without the dot, Echo adds its `App.Events` namespace to the name, which a Mimar event's name does not have.

The broadcast is queued before the listeners run, so a listener's error does not stop it. Inside a database transaction, it waits for the transaction to commit, as the listeners do ([Events](events.md#transactions)): a rolled-back order is never announced. `dispatchLater` broadcasts after the response is sent.

### Channels

| Helper | Channel | Who may subscribe |
| --- | --- | --- |
| `channel('announcements')` | `announcements` | Anyone, signed in or not |
| `privateChannel('orders.1')` | `private-orders.1` | Users `routes/channels.ts` lets in |
| `presenceChannel('rooms.7')` | `presence-rooms.7` | The same, and each sees who else is there |

The prefix comes from the helper: `privateChannel('private-orders.1')` is refused, saying to write `privateChannel('orders.1')`. A name has letters, digits and `_ - = @ , . ;`, and at most 164 characters with its prefix. A channel named twice in one broadcast is sent once.

### Leaving out the sender

The user who shipped the order already sees it shipped on their own screen. `{ toOthers: true }` leaves out the browser tab that made the request:

<!-- snippet -->
```ts
await OrderShipped.dispatch({ orderId: order.id, userId: order.userId, trackingUrl }, { toOthers: true })
```

The tab is known by its `X-Socket-ID` header. Echo adds it to the requests of a global Axios (`window.axios`); another client sends `echo().socketId()` itself. A request without the header broadcasts to everyone.

## Broadcasting without an event

`broadcast.send()` broadcasts a message that no listener needs to hear about:

```ts
import { broadcast, channel } from 'mimarjs/broadcast'

export async function announceRelease(version: string) {
    await broadcast.send(channel('status'), 'Released', { version })
}
```

It takes the channels, the name and the data, then `{ toOthers, queue }`. It goes through the queue and waits for a transaction to commit, like an event's broadcast.

## Authorizing channels

`routes/channels.ts` exports a function that registers a callback for each pattern of private or presence channel. A pattern's `{parameters}` each match up to the next dot and reach the callback as strings, with the signed-in user:

```ts
import type { Channels } from 'mimarjs/broadcast'
import { Order } from 'app/models/order'
import { Team } from 'app/models/team'

export default (channel: Channels) => {
    channel.private('orders.{order}', async (user, { order }) => (await Order.find(order))?.userId === user.id)

    channel.private('teams.{team}.billing', async (user, { team }) => user.isAdmin() && (await Team.find(team)) !== null)

    channel.presence('rooms.{room}', (user) => ({ id: user.id, name: user.name }))
}
```

A private channel's callback answers `true` to let the user in. A presence channel's callback answers with what the other members see of the user, or `false` to refuse. Echo's `here`, `joining` and `leaving` receive those details, and the server lists members by the user's id.

The endpoint refuses with 403 a guest, a public channel, and a channel no pattern matches. In the `local` environment, a channel no pattern matches also logs a warning that lists the patterns, since that is usually a typo. A channel's name is matched without its prefix, against the patterns of its kind: `private-orders.1` against those of `channel.private()`, and `presence-rooms.7` against those of `channel.presence()`. The first matching pattern decides.

The request passes the [CSRF check](csrf.md) as a same-origin request. Echo also sends the token from a `<meta name="csrf-token">` tag when the page has one.

## Connections

| Driver | Sends |
| --- | --- |
| `reverb` | To a Reverb server: `REVERB_*` |
| `pusher` | To Pusher Channels or a compatible server: `PUSHER_*` |
| `log` | To the application's log, a line for each broadcast with its channels and data |
| `null` | Nowhere. Nothing is queued |

Each entry of `connections` in `config/broadcasting.ts` is a connection. Add one for a second server, or set `maxData` (bytes) and `timeout`:

```ts
import { defineConfig } from 'mimarjs'

export default defineConfig('broadcasting', (broadcasting, env) => {
    broadcasting.connections.soketi = {
        driver: 'pusher',
        appId: env.string('SOKETI_APP_ID') || null,
        key: env.string('SOKETI_APP_KEY') || null,
        secret: env.string('SOKETI_APP_SECRET') || null,
        host: env.string('SOKETI_HOST', 'localhost'),
        port: 6001,
        scheme: 'http',
        maxData: 100 * 1024,
        timeout: '5s',
    }
})
```

`BROADCAST_CONNECTION=soketi` then broadcasts through it.

## Your own driver

A driver has `publish(message)`, which resolves once the server accepted the message, and `authorize(socketId, channel, channelData)` if the server checks subscriptions by signature. A provider registers it:

```ts
import { defineProvider } from 'mimarjs'
import { http } from 'mimarjs/http-client'

export const AblyProvider = defineProvider({
    name: 'ably',
    register(app) {
        app.broadcast().extend('ably', (context) => ({
            async publish(message) {
                const [name, secret] = String(context.config.key).split(':')
                for (const channel of message.channels) {
                    const response = await http
                        .withBasicAuth(name ?? '', secret ?? '')
                        .post(`https://rest.ably.io/channels/${encodeURIComponent(channel)}/messages`, {
                            json: { name: message.event, data: message.data },
                        })
                    response.throw()
                }
            },
        }))
    },
})
```

A connection in `config/broadcasting.ts` with `driver: 'ably'` then uses it, and `context.config` holds that connection's settings. The message carries the channels' full names, the event's name, the data and the socket to leave out. A driver without `authorize` answers the auth endpoint with `{}` once the callback lets the user in. `maxData` sets the size limit checked at dispatch. A driver registered under a built-in name, such as `reverb`, replaces it.

## Testing

Tests use the `null` connection, so nothing is sent. To check what would be, fake broadcasting:

<!-- snippet -->
```ts
import { broadcast } from 'mimarjs/broadcast'
import { OrderShipped } from 'app/events/order-shipped'
import { test } from 'app/tests/setup'

test('shipping an order tells its owner', async (app) => {
    const broadcasts = broadcast.fake()
    await app.actingAs(warehouse).post(`/orders/${order.id}/ship`, { form: { trackingUrl } })
    broadcasts
        .assertBroadcastOn(OrderShipped, `private-orders.${order.id}`)
        .assertBroadcast(OrderShipped, (data) => data.trackingUrl === trackingUrl)
})
```

| Method | Checks |
| --- | --- |
| `assertBroadcast(target, check?)` | It was broadcast, with data and channels that pass `check(data, channels)` |
| `assertBroadcastOn(target, channel)` | It went out on this channel, by its full name: `private-orders.1` |
| `assertBroadcastTimes(target, times)` | It was broadcast exactly that many times |
| `assertNotBroadcast(target, check?)` | It was not, or not with such data |
| `assertCount(times)`, `assertNothingBroadcast()` | How many broadcasts there were in all |
| `broadcasted(target)` | Its broadcasts, in order, with name, channels, data and socket |

A target is an event, or the name a broadcast goes out under: `'Released'` for `broadcast.send()`. Inside a transaction, the fake records when it commits. An event faked with `events.fake()` is not broadcast, as its listeners do not run.

The auth endpoint is tested as a request: `app.actingAs(user).post('/broadcasting/auth', { form: { socket_id: '1.2', channel_name: 'private-orders.1' } })` answers 200 or 403.

## What it does not do

- Mimar's own WebSocket server serves public channels only for now: for private and presence channels, run Laravel Reverb or use Pusher Channels or a compatible service.
- No encrypted private channels (`private-encrypted-`).
- No model binding in channel patterns: parameters are strings, and the callback loads the row.
- No broadcasting without the queue, as `ShouldBroadcastNow` does. The `sync` queue connection sends at once.
- No broadcast channel for [notifications](notifications.md).
- The auth endpoint signs in through the session only, so API clients with a token cannot subscribe to private channels.
- No client: the browser uses Laravel Echo.

## Coming from Laravel

`ShouldBroadcast` is the `broadcast` option of `defineEvent`. `broadcastOn()` is `on`, `broadcastWith()` is `with`, `broadcastAs()` is `as` and `broadcastQueue()` is `queue`, each a function of the payload. `new PrivateChannel('orders.1')` is `privateChannel('orders.1')`, and the same for `Channel` and `PresenceChannel`. `broadcast(new OrderShipped($order))->toOthers()` is `OrderShipped.dispatch(payload, { toOthers: true })`. Anonymous events, `Broadcast::on(…)->as(…)->with(…)->send()`, are `broadcast.send(on, name, data)`. Broadcasts wait for transactions to commit, as `ShouldDispatchAfterCommit` asks for in Laravel.

`Broadcast::channel()` in `routes/channels.php` is `channel.private()` or `channel.presence()`, so a pattern serves one kind of channel. Callbacks receive parameters as strings, without model binding. The environment variables, the `/broadcasting/auth` endpoint, the Pusher protocol and Echo are Laravel's own, so a Reverb server and an Echo front end work unchanged. One difference on the page: Laravel names a broadcast after its class, `App\Events\OrderShipped`, which Echo's namespace matches. Here it goes out under its event's name or `as`, so Echo listens for it with a leading dot, as Laravel's guide says for `broadcastAs()`. `broadcast.fake()` checks broadcasts directly, where Laravel tests fake the events.
