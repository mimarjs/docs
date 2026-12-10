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

<!-- setup
declare const order: { id: number }
declare function setTrackingUrl(url: string): void
-->
```ts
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

Mimar sends to a server that speaks the Pusher protocol. `npx mimar reverb:start` runs one beside the application ([The WebSocket server](websockets.md)), and `npx mimar reverb:install` sets the application up for it: the credentials below, Echo, and `routes/channels.ts`. [Laravel Reverb](https://laravel.com/docs/reverb), Pusher Channels and other Pusher-compatible services work as well. Then give the application the app's credentials:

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

<!-- setup
declare const web: Parameters<import('mimarjs/routing').Routing['web']>[0]
-->
```ts
import { Application } from 'mimarjs'
import channels from 'app/routes/channels'

export const app = Application.configure({ basePath: `${import.meta.dirname}/..` })
    .withRouting((routing) => {
        routing.web(web).channels(channels)
    })
    .create()
```

With a channels file, the application answers `POST /broadcasting/auth` in the `web` group, so the session's user is the one asking. Without one, there is no such route.

A channel name with other characters than letters, digits and `_ - = @ , . ;`, or longer than 164 characters with its prefix, is answered with 403 before any pattern sees it.

The endpoint has no rate limit of its own, as in Laravel, and each request runs a channel callback, usually a query. Middleware added to the `web` group applies to it, so a [`throttle()`](rate-limiting.md) for its path, added in `bootstrap/app.ts` next to `.withRouting()`, limits it alone:

```ts
import { Application } from 'mimarjs'
import { throttle } from 'mimarjs/http'

const authLimit = throttle({ perMinute: 60 })

export const app = Application.configure({ basePath: `${import.meta.dirname}/..` })
    .withMiddleware((middleware) => {
        middleware.web.append((request, next) => (request.path === '/broadcasting/auth' ? authLimit(request, next) : next(request)))
    })
    .create()
```

Echo asks once per private or presence channel a page joins, and again after each reconnection, so leave room for a page with several channels.

### The browser

`reverb:install` does this step for you. By hand: install Echo and the Pusher client, then configure Echo once, where the page's script starts. With Vue or Svelte, the package is `@laravel/echo-vue` or `@laravel/echo-svelte`, with the same `configureEcho()`:

```bash
npm install @laravel/echo-react pusher-js
```

```ts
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

Vite gives the page the `.env` variables that start with `VITE_`, so add `VITE_REVERB_APP_KEY="${REVERB_APP_KEY}"` and the others. For [live props](inertia.md#live-props), `reverb:install` also gives Echo to Inertia: `live: echo()` in `createInertiaApp()`, from `@inertiajs/react/echo` (`@inertiajs/vue3/echo`, `@inertiajs/svelte/echo`). [Laravel's broadcasting guide](https://laravel.com/docs/broadcasting#client-side-installation) covers Echo itself: its hooks and composables, plain JavaScript and Pusher Channels.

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

<!-- setup
import { OrderShipped } from 'app/events/order-shipped'
import { Order } from 'app/models/order'
declare const order: Order
declare const trackingUrl: string
export async function ship() {
/* sample */
}
-->
```ts
await OrderShipped.dispatch({ orderId: order.id, userId: order.userId, trackingUrl }, { toOthers: true })
```

The tab is known by its `X-Socket-Id` header. Inertia adds it to its own requests once its live props use Echo (`live: echo()`), and Echo adds it to the requests of a global Axios (`window.axios`). Another client sends `echo().socketId()` itself. A request without the header broadcasts to everyone.

## Broadcasting without an event

`broadcast.send()` broadcasts a message that no listener needs to hear about:

```ts
import { broadcast, channel } from 'mimarjs/broadcast'

export async function announceRelease(version: string) {
    await broadcast.send(channel('status'), 'Released', { version })
}
```

It takes the channels, the name and the data, then `{ toOthers, queue }`. It goes through the queue and waits for a transaction to commit, like an event's broadcast.

## Live props

A page can reload a prop when an event is broadcast, with no listener of its own. `inertia.live()` names the events, and Inertia's client subscribes through Echo and asks for the prop again when one arrives:

<!-- setup
import { inertia } from 'mimarjs/inertia'
import { OrderStatusChanged } from 'app/events/order-status-changed'
import { Order } from 'app/models/order'
declare const order: Order
export const page = inertia.render('Orders/Show', {
/* sample */
})
-->
```ts
status: inertia.live(() => order.status).on(OrderStatusChanged, { orderId: order.id }),
```

The channels and the name come from the event's `broadcast` options, so the page and the event cannot drift apart. [Live props](inertia.md#live-props) in the Inertia guide has the rest.

## Notifications

A [notification](notifications.md) with a `broadcast` function reaches the recipient's open pages. The function returns the data, as the `database` function does:

```ts
import { defineNotification } from 'mimarjs/notification'
import type { User } from 'app/models/user'

export const InvoicePaid = defineNotification({
    name: 'invoices.paid',
    via: ['database', 'broadcast'],
    database: (_user: User, data: { invoiceId: number; amount: string }) => data,
    broadcast: (_user, data) => ({ invoiceId: data.invoiceId, amount: data.amount }),
})
```

It goes out on the recipient's private channel, named after its table and key: `users.1` for the user 1, as `private-users.1`. The `users.{id}` callback that `reverb:install` writes in `routes/channels.ts` lets each user into their own. Echo's `notification()` hears it, with the notification's `id` and its `name` as `type` added to the data:

<!-- setup
declare const user: { id: number }
declare function showToast(message: string): void
-->
```ts
import { useEchoNotification } from '@laravel/echo-react'

useEchoNotification(`users.${user.id}`, (notification) => {
    showToast(`Invoice ${notification.invoiceId} is paid`)
})
```

The broadcast goes out under Laravel's name for it, `Illuminate\Notifications\Events\BroadcastNotificationCreated`, which is the one Echo listens for. `useEchoNotification`'s third argument keeps only some types: `'invoices.paid'`.

A model chooses another channel with a `receivesBroadcastNotificationsOn()` method. It returns a private channel's name, or channels:

```ts
import { column, Model } from 'mimarjs/model'

export class User extends Model('users', { id: column.id(), accountId: column.foreignId() }) {
    receivesBroadcastNotificationsOn() {
        return `accounts.${this.accountId}`
    }
}
```

`notify.route({ broadcast: privateChannel('orders.1') }, …)` broadcasts to channels without a recipient. A broadcast notification needs a `name`, which subscribers receive as its `type`. Like every broadcast, it goes through the queue, and a [queued notification](notifications.md#queueing-notifications) is broadcast from its worker.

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

Check it with the conformance suite, which runs the `pusher` and `log` drivers through the same tests. The harness gives the suite your driver and what the service received, read from a local emulator of the service or a recording server:

<!-- setup
import type { BroadcastDriver, ChannelAuth } from 'mimarjs/broadcast'
declare function startAblyEmulator(): Promise<{
    key: string
    url: string
    messages(): Promise<{ channel: string; event: string; data: unknown; socket: string | null }[]>
    accepts(auth: ChannelAuth, socketId: string, channel: string): boolean
    stop(): Promise<void>
}>
declare function ablyDriver(options: { key: string; url: string }): BroadcastDriver
-->
```ts
import { testBroadcastDriver } from 'mimarjs/testing/conformance'

testBroadcastDriver('ably', async () => {
    const service = await startAblyEmulator()
    return {
        driver: ablyDriver({ key: service.key, url: service.url }),
        received: () => service.messages(), // one { channel, event, data, socket } per channel
        accepts: (auth, socketId, channel) => service.accepts(auth, socketId, channel),
        close: () => service.stop(),
    }
})
```

It checks that each channel receives the event and its data once, that the socket to leave out reaches the service, that broadcasts keep their order and that `maxData`, when set, is a positive whole number of bytes. With `authorize` and `accepts`, it checks that the service accepts the signature for that socket and channel only, and a presence member's data as signed. A driver that calls the [HTTP client](http-client.md) adds `run: (work) => app.scope(work)` to publish inside an application.

## Testing

Tests use the `null` connection, so nothing is sent. To check what would be, fake broadcasting:

<!-- setup
import type { AuthUser } from 'mimarjs/auth'
declare const warehouse: AuthUser
declare const order: { id: number }
declare const trackingUrl: string
-->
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

## Talking to the server directly

`PusherClient` is the client of the Pusher HTTP API that the `reverb` and `pusher` connections publish with. Use it when the application asks the WebSocket server a question, such as who is on a presence channel, or publishes without the queue:

```ts
import { PusherClient } from 'mimarjs/broadcast'

const client = new PusherClient({
    appId: 'my-app',
    key: 'my-key',
    secret: 'my-secret',
    url: 'http://localhost:8080',
    now: () => Math.floor(Date.now() / 1000),
})

const rooms = await client.channels({ prefix: 'presence-rooms.', info: ['user_count'] })
const members = await client.users('presence-rooms.7')
await client.trigger(['rooms.7'], 'Closed', JSON.stringify({ reason: 'maintenance' }))
```

`trigger()` publishes one event on up to 100 channels at once (more go in several requests), and `triggerBatch()` publishes several events, ten to a request. `channel(name, info?)` says whether one channel is occupied. A refusal from the server throws `BroadcastRejectedError`, whose `status` and `body` are the server's answer. Its `permanent` is true for a refusal another attempt would get again (a 4xx other than 429), which is how the queue gives up on such a broadcast at once.

## Watching broadcasts

Each broadcast sent through a connection is traced on the `mimar:broadcast.publish` channel, with the connection, the event's name and the channels' full names. Subscribe in a provider's `boot` to count or log them:

```ts
import diagnostics from 'node:diagnostics_channel'
import type { BroadcastPublishEvent } from 'mimarjs/broadcast'

diagnostics.tracingChannel('mimar:broadcast.publish').subscribe({
    start(message) {
        const { connection, event, channels } = message as BroadcastPublishEvent
        console.log(`${event} on ${channels.join(', ')} through ${connection}`)
    },
    end() {},
    asyncStart() {},
    asyncEnd() {},
    error() {},
})
```

`broadcastPublishChannel` is the same channel, made once for you: `broadcastPublishChannel.subscribe({ … })`.

## Errors

| Error | Thrown when |
| --- | --- |
| `InvalidChannelError` | A channel's name cannot work. `reason` says why: `characters` and `length` are about the name's own text, `name`, `prefix` and `encrypted` about how the code names the channel |
| `InvalidChannelPatternError` | A pattern in `routes/channels.ts` cannot work, when it is registered |
| `BroadcastTooLargeError` | A broadcast's data is larger than its connection takes, when it is dispatched |
| `BroadcastError` | A broadcast cannot be made: a connection's driver does not exist, or the name, the channels or the data are not what a broadcast takes (data that is not a JSON object, for one) |
| `UnknownBroadcastConnectionError` | A broadcast names a connection that `config/broadcasting.ts` does not have |
| `BroadcastConfigError` | A connection's settings cannot work, such as a missing secret |
| `BroadcastRejectedError` | The WebSocket server refuses a publish; see `PusherClient` above |

## What it does not do

- No encrypted private channels (`private-encrypted-`).
- No model binding in channel patterns: parameters are strings, and the callback loads the row.
- No broadcasting without the queue, as `ShouldBroadcastNow` does. The `sync` queue connection sends at once.
- The auth endpoint signs in through the session only, so API clients with a token cannot subscribe to private channels.
- No client for the browser: it uses Laravel Echo. (`PusherClient` is for the server side: [see below](#talking-to-the-server-directly).)

## Reference

From `mimarjs/broadcast`:

| Name | What it does |
| --- | --- |
| `broadcast.send(on, name, data?, options?)`, `broadcast.fake()` | Broadcasting without an event, and the fake for tests |
| `channel(name)`, `privateChannel(name)`, `presenceChannel(name)` | The channels an event goes out on |
| `BroadcastFake` | What `broadcast.fake()` returns: the `assert…` methods and `broadcasted()` above, and `broadcasts`, every `RecordedBroadcast` in order |
| `PusherClient` | A client of the Pusher HTTP API, for one app ([above](#talking-to-the-server-directly)) |
| `BroadcastRejectedError`, `BroadcastError`, `BroadcastTooLargeError`, `BroadcastConfigError`, `UnknownBroadcastConnectionError`, `InvalidChannelError`, `InvalidChannelPatternError` | The errors, [above](#errors) |
| `broadcastPublishChannel` | The diagnostics channel that traces each publish ([above](#watching-broadcasts)) |
| `broadcastingAuth(request)` | The handler of `POST /broadcasting/auth`. The framework registers it when `routes/channels.ts` is; an application does not call it |
| `broadcastJob` | The queue job (`mimar:broadcast`) that publishes one broadcast. The framework registers it; an application does not |
| `BroadcastManager` | What `broadcast` and the events' broadcasting use. The framework builds one per application; an application rarely needs it |
| `ChannelRegistry` | The patterns of `routes/channels.ts`, in order. `match(kind, name)` gives the first pattern that fits. The framework uses it |
| `PusherBroadcastDriver`, `LogBroadcastDriver`, `NullBroadcastDriver` | The drivers behind the `reverb` and `pusher`, `log` and `null` connections. For a driver package that builds on them |
| `builtInBroadcastDrivers` | The built-in drivers by name, as factories. For a driver package |
| `pusherSettings(name, config)` | A connection's settings as a `PusherSettings`, or a message saying what is missing. For a driver package |
| `formatBytes(size)` | A size as the errors write it: `812 bytes`, `10 KB`, `12.3 KB` |
| `signChannel(key, secret, socketId, channel, channelData?)` | Signs a subscription to a private or presence channel, as the auth endpoint does. For a driver's `authorize` |
| `signedQuery(request)` | The signed query string of an HTTP API request, as Pusher defines it. For a driver of another Pusher-compatible service |
| `pusherHmac(secret, text)` | HMAC-SHA256 of `text`, in hex. For a driver |

| Type | Describes |
| --- | --- |
| `BroadcastDriver`, `BroadcastDriverFactory`, `BroadcastDriverContext`, `BroadcastMessage` | A driver, the function that makes it, what the function receives and what `publish()` receives ([Your own driver](#your-own-driver)) |
| `PusherSettings`, `PusherClientOptions` | The settings of a `reverb` or `pusher` connection, and of a `PusherClient` |
| `PusherBatchEvent`, `PusherChannelInfo` | One event of `triggerBatch()`, and what `channel()` and `channels()` answer with |
| `ChannelAuth`, `SignRequest` | What the auth endpoint answers a subscription with, and what a signed HTTP API request is made of |
| `RecordedBroadcast`, `BroadcastTarget`, `BroadcastCheck` | One broadcast the fake caught; what an assertion names (an event, or the name `broadcast.send()` used); the function that checks a broadcast's data, channels and record |
| `BroadcastChannel`, `ChannelKind` | What `channel()` and its two siblings make, and whether it is `public`, `private` or `presence` |
| `EventBroadcast<P>`, `DispatchOptions`, `SendOptions` | The `broadcast` option of `defineEvent`; the options of `dispatch()` (`toOthers`); the options of `broadcast.send()` (`toOthers`, `queue`) |
| `Channels`, `ChannelFile`, `ChannelMatch`, `PresenceMember` | The `channel` argument of `routes/channels.ts`; the file's type; the pattern a channel matched; the member details a presence callback returns |
| `BroadcastJobPayload`, `BroadcastPublishEvent` | What the queue job carries, and what the trace of a publish reports |
| `BroadcastManagerOptions` | What a `BroadcastManager` is built from. The framework builds it |

## Coming from Laravel

`ShouldBroadcast` is the `broadcast` option of `defineEvent`. `broadcastOn()` is `on`, `broadcastWith()` is `with`, `broadcastAs()` is `as` and `broadcastQueue()` is `queue`, each a function of the payload. `new PrivateChannel('orders.1')` is `privateChannel('orders.1')`, and the same for `Channel` and `PresenceChannel`. `broadcast(new OrderShipped($order))->toOthers()` is `OrderShipped.dispatch(payload, { toOthers: true })`. Anonymous events, `Broadcast::on(…)->as(…)->with(…)->send()`, are `broadcast.send(on, name, data)`. Broadcasts wait for transactions to commit, as `ShouldDispatchAfterCommit` asks for in Laravel.

`Broadcast::channel()` in `routes/channels.php` is `channel.private()` or `channel.presence()`, so a pattern serves one kind of channel. Callbacks receive parameters as strings, without model binding. The environment variables, the `/broadcasting/auth` endpoint, the Pusher protocol and Echo are Laravel's own, so a Reverb server and an Echo front end work unchanged. One difference on the page: Laravel names a broadcast after its class, `App\Events\OrderShipped`, which Echo's namespace matches. Here it goes out under its event's name or `as`, so Echo listens for it with a leading dot, as Laravel's guide says for `broadcastAs()`. `broadcast.fake()` checks broadcasts directly, where Laravel tests fake the events.

A notification's `toBroadcast()` is its `broadcast` function, which returns the data instead of a `BroadcastMessage`. The channel defaults to the model's table and key, `users.1`, where Laravel uses its class, `App.Models.User.1`. `receivesBroadcastNotificationsOn()` overrides it in both. Echo receives the same event and data, so `notification()` and `useEchoNotification` work unchanged. [Live props](inertia.md#live-props) are `Inertia::live()`.
