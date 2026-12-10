# Events

An event says that something happened, such as an order being placed or a user signing up, so that other code can react to it without the code that made it happen knowing about that code. An event is a name and a payload type, made by `defineEvent` in a file of `app/events/`. A listener is made by `listen` in a file of `app/listeners/`. Both are found automatically.

```ts
// app/events/order-placed.ts
import { defineEvent } from 'mimarjs/events'

export const OrderPlaced = defineEvent<{ orderId: number; total: number }>('orders.placed')
```

```ts
// app/listeners/log-order.ts
import { listen } from 'mimarjs/events'
import { log } from 'mimarjs/log'
import { OrderPlaced } from 'app/events/order-placed'

export const logOrder = listen(OrderPlaced, ({ orderId, total }) => {
    log.info('Order placed', { orderId, total })
})
```

Dispatch it with its payload, typed and checked like a job's:

<!-- setup
import { OrderPlaced } from 'app/events/order-placed'
declare const order: { id: number; total: number }
-->
```ts
await OrderPlaced.dispatch({ orderId: order.id, total: order.total })
```

`npx mimar make:event order-placed` and `npx mimar make:listener log-order --event=order-placed` write these files.

## Defining events

The name is the event's identity: messages and the jobs of queued listeners use it. Two events with one name stop the application at startup. The payload's type goes in the angle brackets. An event without one is `defineEvent('cache.cleared')`, dispatched with none: `await CacheCleared.dispatch()`.

A payload is plain data, as a job's is, since a queued listener receives it on a worker. Every dispatch checks it, so an event that has only inline listeners today can gain a queued one later. Pass a model's id, not the model:

```text
The payload of the event "orders.placed" is not plain data: `order` is a Order model. Event payloads must be plain
data, since a queued listener receives them on a worker. Pass `order.id` and load the model in the listener.
```

An event the application has not registered, because it is not in `app/events/` and was not added with `app.add()`, is refused at dispatch, saying where to put it. A listener of such an event stops the application at startup.

## Listening

A listener is `listen(event, handler, options?)`, exported from a file of `app/listeners/`. A file may hold several, each its own export: listeners gathered in an array or an object are not found. An event with no listeners does nothing when it is dispatched.

**Listeners run one after another, always in the same order.** First come those added with `app.add()` by packages, in the order of their providers. Then come those in `app/listeners/`, by file path, then by export name. Each one is awaited before the next starts. The first to throw stops the rest, and its error reaches the dispatcher: `await OrderPlaced.dispatch(…)` rejects with it. A listener that must not stop the others belongs on a queue.

## Queued listeners

A listener given `queue` runs on a worker, as a job:

```ts
import { listen } from 'mimarjs/events'
import { OrderPlaced } from 'app/events/order-placed'

export const updateSales = listen(
    OrderPlaced,
    async ({ total }) => {
        void total // slow work: a report, a call to another service
    },
    { queue: 'reports', tries: 3, backoff: '1 minute' },
)
```

`queue: true` uses the connection's queue; a string names one. `connection`, `tries`, `backoff`, `timeout` and `retryUntil` mean what they mean for [jobs](queues.md#defining-jobs). Each queued listener is a job of its own, so one that fails is retried, or recorded in `failed_jobs`, without touching the others.

Its job is named `listener:<event>:<file>#<export>`, such as `listener:orders.placed:app/listeners/update-sales.ts#updateSales`, which is what `queue:failed` shows. Renaming the file or the export renames the job, so listeners queued under the old name fail as unknown jobs, as they would for a renamed job. A queued listener added with `app.add()` has no file, and needs a `name`: `listen(OrderPlaced, handler, { queue: true, name: 'update-sales' })`.

On the `sync` connection, the default in tests, a queued listener runs at once, in its turn.

## Transactions

**Inside a database transaction, a dispatch waits for the transaction to commit.** The listeners run once it commits, and not at all if it rolls back. So a listener never sends a receipt for an order that was undone, and a queued listener's worker never looks for a row that is not committed yet. `dispatch()` then returns at once. A listener's error after the commit can no longer reach the dispatcher, so it is [reported](errors.md).

A listener whose own writes belong to the transaction runs at dispatch instead, inside it, with `{ atDispatch: true }`. A queued one with `atDispatch` is queued at once. The transaction meant is the default connection's.

## After the response

`OrderPlaced.dispatchLater(payload)` dispatches the event after the response is sent, or after the command or job finishes, so a slow inline listener does not hold up the response. The event and the payload are checked when it is called. A listener's error is reported.

## Model events

Each model has three events: `Post.created`, `Post.updated` and `Post.deleted`. They follow the writes that run [hooks](models.md#hooks): `create()`, `row.update()` and `row.delete()` (and `destroy()`, `firstOrCreate()` and `updateOrCreate()`). Like every event, they wait for the transaction to commit.

```ts
// app/listeners/audit-posts.ts
import { listen } from 'mimarjs/events'
import { log } from 'mimarjs/log'
import { Post } from 'app/models/post'

export const postCreated = listen(Post.created, ({ model }) => log.info('Post created', { id: model.id }))
export const postUpdated = listen(Post.updated, ({ model, changed }) => log.info('Post updated', { id: model.id, changed }))
export const postDeleted = listen(Post.deleted, ({ model }) => log.info('Post deleted', { id: model.id }))
```

The payload holds the row as `model`. For `updated`, `changed` lists the properties written, `updatedAt` included; an `update()` that writes nothing dispatches nothing. A model's events need no registering, and are dispatched only when something listens to them.

Their listeners cannot be queued, since a worker cannot receive the row. Listen inline, and dispatch a job with the row's id. Writes on a query (`Post.query().update(…)`), `insertMany()`, `upsert()`, `increment()` and `decrement()` run no hooks, and dispatch no events. The `model` in the payload is typed by the model's columns, so a method the model's class adds is not on its type.

## Testing

Tests run the listeners, so a feature test sees their effects. To check what was dispatched without running the listeners, fake the events:

```ts
import { events } from 'mimarjs/events'
import { OrderPlaced } from 'app/events/order-placed'
import { test } from 'app/tests/setup'

test('placing an order dispatches the event', async (app) => {
    const fired = events.fake()             // or events.fake([OrderPlaced]) to fake only some
    await app.post('/orders', { json: { productId: 1 } })
    fired.assertDispatched(OrderPlaced, (payload) => payload.total > 0)
})
```

| Method | Checks |
| --- | --- |
| `assertDispatched(event, check?)` | The event was dispatched, with a payload that passes `check` |
| `assertDispatchedTimes(event, times)` | It was dispatched exactly that many times |
| `assertNotDispatched(event, check?)` | It was not, or not with such a payload |
| `assertNothingDispatched()` | No event was |
| `dispatched(event)` | The payloads it was dispatched with, in order |

Model events are caught too: `fired.assertDispatched(Post.created)`. A faked event inside a transaction is recorded when the transaction commits. The fake belongs to the test's application and ends with it.

## What it does not do

- No listener for every event, and no wildcards: a listener names its event.
- No listener returning `false` to stop the ones after it: a listener that should stop them throws.
- No events from the framework itself, such as a request handled or a job done. The diagnostics channels are the way to watch those ([queues](queues.md#watching-jobs), [database](database.md)).
- No queued listeners of model events.

## Reference

From `mimarjs/events`:

| Name | What it does |
| --- | --- |
| `defineEvent` | Defines an event: its name, its payload's type, and optionally how it is broadcast |
| `listen` | Defines a listener of an event, with its options |
| `events` | `events.fake()` catches dispatched events in a test |
| `EventFake` | What `events.fake()` gives: the `assert…` methods and `dispatched()` listed under Testing |
| `EventManager` | The application's event manager: it registers events and listeners, and runs them. The framework creates it; an application rarely needs it |
| `EventDispatcher` | The class the application's event manager is registered under in the container. A package that dispatches an event it was handed asks the container for it |
| `EventBroadcaster` | The class the application's broadcaster is registered under in the container. The framework uses it to broadcast events; an application rarely needs it |
| `isEvent(value)` | Whether a value is an event made by `defineEvent` |
| `isListener(value)` | Whether a value is a listener made by `listen` |
| `makeEvent(name, model, broadcast?)` | Makes an event. The models use it for `Post.created` and the others; an application uses `defineEvent` |
| `checkEventPayload(name, payload)` | Throws `EventPayloadError` unless the payload is plain data, as every dispatch does. For a package that wants the same check before it stores a payload |
| `broadcastOf(event)` | An event's broadcast options, or `null` when it does not broadcast. For a broadcast driver |
| `channelNamed(name)` | The broadcast channel a full name means: `'private-orders.1'` is `privateChannel('orders.1')`. See [Broadcasting](broadcasting.md) |
| `isChannel(value)` | Whether a value is a broadcast channel. See [Broadcasting](broadcasting.md) |
| `isChannelName(name)` | Whether a name, prefix included, can name a broadcast channel. See [Broadcasting](broadcasting.md) |
| `maxChannelName` | The longest channel name, 164 characters, prefix included. See [Broadcasting](broadcasting.md) |
| `InvalidChannelError` | Thrown for a channel name that cannot work. Its `reason` says why. See [Broadcasting](broadcasting.md) |
| `InvalidEventError` | Thrown when an event or a listener cannot work, where it is defined |
| `UnregisteredEventError` | Thrown when an event is dispatched that the application has not registered |
| `EventPayloadError` | Thrown at dispatch when a payload is not plain data, naming where |

| Type | Describes |
| --- | --- |
| `EventDefinition<P>` | An event made by `defineEvent`, with its `dispatch()` and `dispatchLater()` |
| `AnyEvent` | An event of any payload, for code that takes whichever one it is given |
| `EventPayload<E>` | The payload of an event: `EventPayload<typeof OrderPlaced>` |
| `EventOptions<P>` | The second argument of `defineEvent`: its `broadcast` option |
| `Listener<P>` | A listener made by `listen` |
| `AnyListener` | A listener of any event |
| `ListenerOptions` | The third argument of `listen`: `queue`, `connection`, `tries`, `backoff`, `timeout`, `retryUntil`, `atDispatch` and `name` |
| `RegisteredListener` | A listener as the application registered it: where it came from, and the job that runs it when it is queued |
| `EventManagerOptions` | What `new EventManager()` takes. For a test of the framework itself |
| `DispatchedEvent<P>` | One event the fake caught: its `event` and `payload`. The fake's `events` list holds them |
| `DispatchOptions` | What `dispatch()` and `dispatchLater()` take after the payload: `{ toOthers: true }` leaves out the browser tab that made the request. See [Broadcasting](broadcasting.md#broadcasting-events) |
| `EventBroadcast<P>` | The `broadcast` option of an event: `on`, `with`, `as` and `queue`. See [Broadcasting](broadcasting.md#broadcasting-events) |
| `EventBroadcastBase<P>` | The parts of `EventBroadcast` that do not depend on the payload's type |
| `AnyEventBroadcast` | The broadcast options of any event, as a broadcaster reads them |
| `BroadcastChannel` | A channel an event goes out on. See [Broadcasting](broadcasting.md) |
| `ChannelKind` | `'public'`, `'private'` or `'presence'`. See [Broadcasting](broadcasting.md) |

## Coming from Laravel

An event is `defineEvent<Payload>('name')` instead of a class, and its payload is plain data, never serialized models: pass ids. A listener is `listen(Event, handler)` instead of a class with `handle()`, and listeners are discovered, as with Laravel's event discovery. `ShouldQueue` is `{ queue: true }`. Waiting for the transaction to commit, which `ShouldDispatchAfterCommit` asks for in Laravel, is the default here, and `atDispatch` opts out of it. Observers are listeners of the model events. `Event::fake()` is `events.fake()`.
