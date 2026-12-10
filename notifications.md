# Notifications

A notification tells a user that something happened: an invoice was paid, an order shipped, a comment needs a reply. One notification can go out through several channels at once: a mail, and a row the application shows in its notification list. Each notification is written once in `app/notifications/`, with the channels it uses and what each one delivers, and sent with the data of one occasion.

```ts
import { notify } from 'mimarjs/notification'
import type { User } from 'app/models/user'
import { InvoicePaid } from 'app/notifications/invoice-paid'

export async function paid(user: User, invoiceId: number, amount: string) {
    await notify(user, InvoicePaid.with({ invoiceId, amount }))
}
```

The notification, in `app/notifications/invoice-paid.ts`:

```ts
import { defineNotification } from 'mimarjs/notification'
import { InvoicePaidMail } from 'app/mail/invoice-paid'
import type { User } from 'app/models/user'

export const InvoicePaid = defineNotification({
    name: 'invoices.paid',
    via: (user: User) => (user.hasVerifiedEmail() ? ['mail', 'database'] : ['database']),
    mail: (user, data: { invoiceId: number; amount: string }) => InvoicePaidMail.with({ name: user.name, ...data }),
    database: (_user, data) => ({ invoiceId: data.invoiceId, amount: data.amount }),
})
```

`via` chooses the channels for each recipient: here a mail only for users who verified their address, and a stored row for everyone. Each channel has a function from the recipient and the data to what that channel delivers: a [mailable](mail.md) for `mail`, the row's data for `database`. The data's type comes from the functions, so `.with()` takes exactly that data, and a missing or misspelled field is a type error.

## Writing notifications

`mimar make:notification InvoicePaid` writes `app/notifications/invoice-paid.ts`; `--queued` makes it a queued one. Notifications exported from files in `app/notifications/` are found when the application starts.

| Field | Is |
| --- | --- |
| `via` | The channels, such as `['mail', 'database']`, or a function from the recipient to them |
| `mail` | A function from the recipient and the data to a mailable with its data |
| `database` | A function from the recipient and the data to the row's data: plain data, stored as JSON |
| `broadcast` | A function from the recipient and the data to what the recipient's open pages receive: plain data |
| A channel you added | A function from the recipient and the data to what that channel delivers (below) |
| `name` | The notification's identity, such as `'invoices.paid'`: the `type` of its stored rows, and how its queued deliveries find it. Without one, the export's name (`InvoicePaid`). |
| `queue`, `connection`, `tries`, `backoff` | Deliver on a queue worker, and where and how often (below) |

`via` may name only channels the notification has a function for, and channels that exist: `via: ['mail', 'database']` without a `database` function is a type error, and so is `via: ['push']` while no `push` channel is declared. A `via` function is checked when it runs. The recipient's type comes from the functions: annotate it once, in `via` or the first function.

## Sending notifications

`notify()` takes one recipient or a list, and the notification with its data:

```ts
import { notify } from 'mimarjs/notification'
import { User } from 'app/models/user'
import { InvoicePaid } from 'app/notifications/invoice-paid'

export async function paidByTeam(invoiceId: number, amount: string) {
    const admins = await User.query().where('admin', true).get()
    await notify(admins, InvoicePaid.with({ invoiceId, amount }))
}
```

For each recipient, `via` chooses the channels, and each channel delivers in the order `via` gives them. A recipient of another type than the functions take is a type error. A `via` that returns no channels sends that recipient nothing.

A channel that fails does not stop the others. Every delivery is tried, and then `notify()` throws one `NotificationError` that names each failed delivery, such as `1 of 4 deliveries of invoices.paid failed. mail to User 7: Connection refused`. Its `failures` list each recipient, channel and error; the deliveries that succeeded stay delivered.

## Sending to an address

`notify.route()` sends to someone who is not a row of your application, such as the billing address on an invoice. It takes where to send, by channel:

```ts
import { defineNotification, isOnDemand, notify, type OnDemand } from 'mimarjs/notification'
import { InvoicePaidMail } from 'app/mail/invoice-paid'
import type { User } from 'app/models/user'

export const InvoiceReceipt = defineNotification({
    name: 'invoices.receipt',
    via: ['mail'],
    mail: (recipient: User | OnDemand, data: { invoiceId: number; amount: string }) =>
        InvoicePaidMail.with({ name: isOnDemand(recipient) ? 'there' : recipient.name, ...data }),
})

export async function receipt(invoiceId: number, amount: string) {
    await notify.route({ mail: 'billing@customer.example' }, InvoiceReceipt.with({ invoiceId, amount }))
}
```

The functions receive an `OnDemand` recipient, whose `routes` hold what you passed, so a notification sent this way declares it: `(recipient: User | OnDemand) => …`. One whose functions take only a `User` is a type error here. The channels are the routes given, not `via`. The `database` channel cannot be routed: a stored notification belongs to a row. The `broadcast` route is a channel or a list of them: `{ broadcast: privateChannel('orders.1') }`.

## Queueing notifications

A request should not wait for a mail server. `queue: true` delivers the notification on a [queue worker](queues.md):

```ts
import { defineNotification } from 'mimarjs/notification'
import { InvoicePaidMail } from 'app/mail/invoice-paid'
import type { User } from 'app/models/user'

export const InvoiceOverdue = defineNotification({
    name: 'invoices.overdue',
    via: ['mail', 'database'],
    mail: (user: User, data: { invoiceId: number; amount: string }) => InvoicePaidMail.with({ name: user.name, ...data }),
    database: (_user, data) => ({ invoiceId: data.invoiceId, overdue: true }),
    queue: 'notifications',
    tries: 3,
    backoff: ['1 minute', '10 minutes'],
})
```

`notify()` then puts one job on the queue for each recipient and channel, so a mail that fails is retried alone, and the row is not stored twice. The job carries the recipient's table and key, never the row: the worker reads the row as it is then, and a recipient deleted in the meantime gets nothing. So recipients of a queued notification are rows of a model the application registered, and the data must be plain data, as a job's payload is: pass `invoiceId`, not the `Invoice` model. Inside a database transaction the jobs are queued once the transaction commits, and not at all if it rolls back.

| Field | Default | Is |
| --- | --- | --- |
| `queue` | | `true` for the connection's default queue, or the queue's name |
| `connection` | `QUEUE_CONNECTION` | The queue connection |
| `tries` | 1 | Attempts in all, for each delivery |
| `backoff` | `'0s'` | The wait before each retry, or a list of waits |

Each queued notification is a job named after its `name`, or after its file and export (`notification:app/notifications/invoice-overdue.ts#InvoiceOverdue`). Jobs that wait while you move the file are found by the name, so give a queued notification a `name`. A notification added with `app.add()` instead of found in `app/notifications/` needs one to be queued.

## The mail channel

The `mail` function returns a [mailable](mail.md) with its data. The channel sends it to the recipient's `email`, through `MAIL_MAILER`, as `mail.to(user).send()` would: the same mailers, the same checks of the address, the same `MAIL_ALWAYS_TO`. A recipient without an `email` is a failed delivery. With `notify.route()`, the `mail` route is an address, `{ address, name }`, or a list of them.

## The database channel

The `database` channel stores one row per recipient in the `notifications` table. Make it in a [migration](migrations.md):

```ts
import { notifications } from 'mimarjs/notification'
import { defineMigration } from 'mimarjs/schema'

export default defineMigration(async () => {
    await notifications.createTable()
})
```

| Column | Holds |
| --- | --- |
| `id` | A ULID, shared by the recipient's channels for one `notify()` |
| `type` | The notification's `name`, or its export's name |
| `notifiable_type`, `notifiable_id` | The recipient's table and key |
| `data` | What the `database` function returned, as JSON |
| `read_at` | When it was read, or null |
| `created_at` | When it was stored |

A recipient of the `database` channel is a saved row of a model, such as a `User`. `notifications.for(user)` reads its notifications:

```ts
import { auth } from 'mimarjs/auth'
import { type HttpRequest, json, noContent } from 'mimarjs/http'
import { notifications } from 'mimarjs/notification'

export async function index(_request: HttpRequest) {
    const mine = notifications.for(auth.userOrFail())
    return json({
        unread: await mine.unreadCount(),
        notifications: await mine.latest().paginate(20),
    })
}

export async function read(request: HttpRequest<{ notification: string }>) {
    await notifications.for(auth.userOrFail()).markAsRead(request.param('notification'))
    return noContent()
}
```

Each method returns a new query, so a query can be kept and narrowed. Nothing is read until `get()`, `first()`, `find()`, a count or a page.

| Method | Does |
| --- | --- |
| `unread()`, `read()` | Only the unread, or the read, notifications |
| `ofType(InvoicePaid)` | Only one notification's rows; a name such as `'invoices.paid'` works too |
| `latest()`, `oldest()` | Newest first, or oldest first |
| `limit(n)` | At most `n` rows |
| `get()`, `first()`, `find(id)` | The rows, the first, or the one with that id |
| `count()`, `unreadCount()` | How many, and how many are unread |
| `paginate(n)`, `simplePaginate(n)`, `cursorPaginate(n)` | One [page](pagination.md) |
| `markAsRead(ids)`, `markAsUnread(ids)` | Mark one id, a list, or `'all'` (the default for `markAsRead`); resolve to how many changed |
| `delete(ids)` | Delete one id, a list, or `'all'`; resolves to how many were deleted |

Each row is a `DatabaseNotification` with `id`, `type`, `data`, `readAt` and `createdAt`, and `isRead()`, `markAsRead()` and `markAsUnread()`. The marking and deleting methods act only on the recipient's own rows, so an id from another user changes nothing.

## The broadcast channel

The `broadcast` channel sends the notification to the recipient's open pages, through [broadcasting](broadcasting.md):

```ts
import { defineNotification } from 'mimarjs/notification'
import type { User } from 'app/models/user'

export const InvoicePaid = defineNotification({
    name: 'invoices.paid',
    via: ['database', 'broadcast'],
    database: (_user: User, data: { invoiceId: number; amount: string }) => data,
    broadcast: (_user, data) => ({ invoiceId: data.invoiceId }),
})
```

It goes out on the recipient's private channel, named after its table and key: `users.1`. A model's `receivesBroadcastNotificationsOn()` method chooses another, by name or as channels. The page hears it with Echo's `notification()` or `useEchoNotification`, which receive the data with the notification's `id`, shared with its stored row, and its `name` as `type`. A broadcast notification needs a `name`. [Notifications](broadcasting.md#notifications) in the broadcasting guide shows the page's side.

## Your own channels

A channel has one method, `send(recipient, message, delivery)`, which delivers what the notification's function for that channel returned. A provider registers it, and declares what its functions return:

```ts
import { defineProvider } from 'mimarjs'
import { http } from 'mimarjs/http-client'
import { isOnDemand } from 'mimarjs/notification'

declare module 'mimarjs/notification' {
    interface NotificationChannels {
        sms: { readonly text: string }
    }
}

export const SmsProvider = defineProvider({
    name: 'sms',
    register(app) {
        app.notification().extend('sms', () => ({
            async send(recipient, message) {
                const to = isOnDemand(recipient) ? recipient.routes.sms : (recipient as { phone?: string }).phone
                const { text } = message as { text: string }
                const response = await http.post('https://sms.example.com/messages', { json: { to, text } })
                response.throw()
            },
        }))
    },
})
```

A notification can then use it: `via: ['sms']` with `sms: (user: User, data: { code: string }) => ({ text: `Your code is ${data.code}` })`. The declaration makes `via` accept `sms`, and checks that the function returns `{ text }`. `delivery` holds the delivery's `id`, its `channel`, the `notification`, its `type` and the `data`. A channel registered as `mail` or `database` replaces the built-in one.

## Watching notifications

Each delivery is published on the `mimar:notification.send` tracing channel, with the notification's name, the `channel`, the `recipient` and the delivery's `id`. Its `error` event carries a failed delivery's error.

## Testing

`notify.fake()` records notifications instead of delivering them, for the rest of the test:

```ts
import { notify } from 'mimarjs/notification'
import { User } from 'app/models/user'
import { InvoicePaid } from 'app/notifications/invoice-paid'
import { test } from 'app/tests/setup'

test('paying an invoice notifies its owner', async (app) => {
    const sent = notify.fake()
    const user = await User.create({ name: 'Ada', email: 'ada@example.com', emailVerifiedAt: Temporal.Now.instant() })

    await app.post(`/invoices/7/pay`)

    sent.assertSentTo(user, InvoicePaid, (data, channels) => data.invoiceId === 7 && channels.includes('mail'))
    sent.assertCount(1)
})
```

A recipient matches by its model and key, so the row the test made matches the one the application read.

| Assertion | Fails unless |
| --- | --- |
| `assertSentTo(recipients, notification, predicate?)` | Each recipient was sent the notification (and it matches) |
| `assertNotSentTo(recipients, notification, predicate?)` | None of them was |
| `assertSentToTimes(recipient, notification, n)` | That recipient was sent it `n` times |
| `assertSentTimes(notification, n)` | It was sent `n` times in all |
| `assertSentOnDemand(notification, predicate?)` | It was sent with `notify.route()`; the predicate also gets the routes |
| `assertNothingSentTo(recipient)` | Nothing was sent to that recipient |
| `assertCount(n)`, `assertNothingSent()` | `n` notifications were sent, counting each recipient once, or none |

The predicate gets the data, the channels `via` chose and the recipient. `sent.sent(InvoicePaid)` gives the notifications themselves, typed by the notification's data. The fake still asks `via` for the channels, and still checks that a queued notification's data is plain data, so a broken `via` or a model in the data fails the test.

To check the mail a notification sends, fake mail instead: `mail.fake()` keeps the mail channel's messages, and the other channels still deliver.

## What it does not do

- There are no events before and after a notification is sent. Watch the `mimar:notification.send` channel instead.
- There is no Slack, SMS or push channel built in. Each is one channel, as above.
- A recipient has no `notify()` method and no `notifications` relation: send with `notify(user, …)`, and read with `notifications.for(user)`.
- A queued notification uses one queue for all its channels.
- Notifications are not localized for each recipient.

## Reference

From `mimarjs/notification`:

| Name | What it does |
| --- | --- |
| `notify` | Sends a notification: `notify(user, …)`, `notify.route(…)` and `notify.fake()` |
| `defineNotification(definition)` | Describes a notification: its `via`, a function per channel and its queue settings |
| `isNotification(value)` | Whether a value is a notification made by `defineNotification()`. For a package that accepts notifications. |
| `notifications` | Stored notifications: `notifications.for(user)` and `notifications.createTable()` |
| `notificationColumns(table)` | The columns of the `notifications` table, for a migration that makes the table itself, to add an index or a column: `schema.create('notifications', notificationColumns)` is what `notifications.createTable()` does |
| `NotificationQuery` | What `notifications.for(user)` returns, with the methods of [The database channel](#the-database-channel) |
| `DatabaseNotification` | A stored row, with `isRead()`, `markAsRead()` and `markAsUnread()` |
| `mailChannel`, `databaseChannel`, `broadcastChannel` | The built-in channels as values. For a provider that wraps or replaces one: `app.notification().extend('mail', () => mailChannel)`. |
| `broadcastNotificationEvent` | The event name a broadcast notification is sent under, so Echo's `notification()` hears it |
| `NotificationChannelError` | For a channel: throw it when it cannot deliver what it was given. The delivery then counts in `NotificationError`'s `failures`. |
| `NotificationError` | What `notify()` throws when some deliveries failed |
| `NotificationManager` | The framework uses it: it holds an application's channels, jobs and fake. An application rarely needs it. |
| `notificationSendChannel` | The tracing channel of [Watching notifications](#watching-notifications), as a value |
| `NotificationFake`, `SentNotification` | What `notify.fake()` returns, and one notification it caught. `sent.notifications` lists them all. |
| `isOnDemand(recipient)` | Whether a recipient came from `notify.route()` |

| Type | Describes |
| --- | --- |
| `Notify` | The type of `notify` |
| `Notification`, `AnyNotification` | A notification made by `defineNotification()`, and one of any recipient and data |
| `NotificationMessage` | A notification with its data, which is what `.with()` returns and `notify()` takes |
| `NotificationData` | The arguments of `.with()`: the data, or nothing for a notification whose functions take none |
| `NotificationDefinition`, `NotificationOptions` | What `defineNotification()` takes, and the part of it that names and queues the notification |
| `ChannelName`, `ChannelFunction`, `ChannelFunctions` | A channel's name, a notification's function for it, and all of a notification's channel functions |
| `NotificationChannels` | The channels a notification can use, with what each one's function returns. A provider adds its channel to it (see [Your own channels](#your-own-channels)). |
| `NotificationRoutes`, `OnDemand` | The argument of `notify.route()`, and the recipient the functions then receive |
| `NotificationChannel`, `NotificationChannelFactory` | A channel, and what `app.notification().extend()` takes to make one |
| `NotificationDelivery` | The third argument of a channel's `send()`: `id`, `channel`, `notification`, `type` and `data` |
| `NotificationFailure` | One entry of `NotificationError`'s `failures`: `recipient`, `channel` and `error` |
| `NotificationSendEvent` | An event on the tracing channel: `notification`, `channel`, `recipient` and `id` |
| `NotificationManagerOptions`, `QueuedNotificationPayload` | The framework's: what the manager is built from, and what a queued delivery's job carries (the recipient's table and key, or its routes) |

## Coming from Laravel

A notification is `defineNotification()` instead of a class, its channels are `via` and one function per channel instead of `via()` and `toMail()`, `toDatabase()`, and its data is `.with(data)` instead of constructor arguments. `$user->notify(new InvoicePaid($invoice))` and `Notification::send($users, …)` are `notify(user, InvoicePaid.with({ invoiceId }))`, and `Notification::route('mail', …)` is `notify.route({ mail: … }, …)`. `ShouldQueue` is `queue: true`, and each recipient and channel is its own job, as in Laravel. The `notifications` table has the same columns and is made by `notifications.createTable()` instead of `make:notifications-table`; `$user->unreadNotifications` is `notifications.for(user).unread()`, and `markAsRead()` works on one row or the lot. `toBroadcast()` is the `broadcast` function, which returns the data instead of a `BroadcastMessage`; the channel is `users.1` rather than `App.Models.User.1`, and Echo hears it the same way. `Notification::fake()` is `notify.fake()`, with `assertSentTo`, `assertNotSentTo`, `assertSentOnDemand`, `assertCount` and `assertNothingSent`.
