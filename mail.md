# Mail

Mail sends messages to your users: order confirmations, invoices, reset links. Each kind of message is a mailable, written once in `app/mail/` with its subject and an `html` view, and sent with the data of one message. Where it goes is a setting: SMTP, Resend, Amazon SES, a log while you develop, or memory while you test.

```ts
import { mail } from 'mimarjs/mail'
import { OrderShipped } from 'app/mail/order-shipped'
import type { User } from 'app/models/user'

export async function shipped(user: User, orderId: number) {
    await mail.to(user).send(OrderShipped.with({ orderId, url: `https://shop.example.com/orders/${orderId}` }))
}
```

The mailable, in `app/mail/order-shipped.ts`:

```ts
import { button, defineMail, mailLayout } from 'mimarjs/mail'
import { html } from 'mimarjs/view'

export const OrderShipped = defineMail({
    subject: (data: { orderId: number; url: string }) => `Order #${data.orderId} has shipped`,
    view: (data) =>
        mailLayout(html`<h1>Your order has shipped</h1>
<p>Order #${data.orderId} is on its way.</p>
${button(data.url, 'Track your order')}`),
})
```

`.with()` takes exactly the data the mailable declares, so a missing or misspelled field is a type error.

## Writing mailables

`mimar make:mail OrderShipped` writes `app/mail/order-shipped.ts`. Mailables exported from files in `app/mail/` are found when the application starts.

| Field | Is |
| --- | --- |
| `subject` | The subject, or a function from the data to it |
| `view` | The HTML part: a function from the data to an `html` template. Its second argument embeds images (below). |
| `text` | The plain-text part. Without it, the text is made from the HTML: links keep their URL, buttons become `Text (URL)`. |
| `attachments` | A function from the data to the files to attach (below) |
| `name` | The mailable's identity for messages and queued mail, such as `'orders.shipped'`. Give one before you move or rename the file of a mailable that is queued. |
| `from`, `replyTo` | The sender, instead of `MAIL_FROM_ADDRESS` and `MAIL_FROM_NAME`, and where replies go |
| `headers` | Extra headers, such as `{ 'X-Campaign': 'winter' }`. The message's own headers (`From`, `To`, `Subject`…) cannot be set here. |
| `tags`, `metadata` | Labels for the providers that keep them (Resend, SES) |
| `queue`, `connection`, `tries`, `backoff` | Where queued copies wait, and how often a failed send is tried |

The view is an `html` template like any page, so the data is escaped. `mailLayout(body, { preheader })` wraps it in a layout that mail clients display well, with `APP_NAME` linked to `APP_URL`. These helpers write the markup mail clients need:

| Helper | Writes |
| --- | --- |
| `button(url, text, { color })` | A button that works in every client; `color` is `primary`, `success` or `error` |
| `panel(content)` | A highlighted block |
| `table(rows)` | A table of text, numbers or markup |
| `subcopy(content)` | Small print under a line |
| `divider()` | A line |

`mail.render(OrderShipped.with(data))` gives the subject, the HTML and the text without sending, to preview a mailable in the browser while you write it:

```ts
import { html } from 'mimarjs/http'
import { mail } from 'mimarjs/mail'
import { OrderShipped } from 'app/mail/order-shipped'

export function preview() {
    return html(mail.render(OrderShipped.with({ orderId: 7, url: 'https://shop.example.com/orders/7' })).html)
}
```

## Sending mail

`mail.to()` takes an address, `{ address, name }`, a row with an `email` (a `User` works as it is), or a list of them. `cc()` and `bcc()` add more:

```ts
import { mail } from 'mimarjs/mail'
import { OrderShipped } from 'app/mail/order-shipped'
import type { User } from 'app/models/user'

export async function shipped(user: User, orderId: number) {
    const sent = await mail
        .to(user)
        .cc({ address: 'orders@shop.example.com', name: 'Orders' })
        .bcc('audit@shop.example.com')
        .send(OrderShipped.with({ orderId, url: `https://shop.example.com/orders/${orderId}` }))
    return sent.id
}
```

`send()` resolves once the mailer accepted the message, with the provider's id when it gives one. Every address is checked first: one that is not an email address throws `InvalidAddressError`, and nothing is sent. A domain beyond ASCII is converted (`exämple.com` is sent as `xn--exmple-cua.com`) and must then be a host name; look-alike punctuation such as a full-width comma, control characters and right-to-left marks are refused. A mailer that fails throws `MailTransportError`, with the provider's error as its `cause`. Bcc recipients receive the message without being named in it.

`mail.mailer('ses').to(user)` sends one message through another mailer than `MAIL_MAILER`.

## Queueing mail

A request should not wait for a mail server. `queue()` puts the message on the queue for a [worker](queues.md) to send, with retries:

```ts
import { mail } from 'mimarjs/mail'
import { OrderShipped } from 'app/mail/order-shipped'
import type { User } from 'app/models/user'

export async function shipped(user: User, orderId: number) {
    const url = `https://shop.example.com/orders/${orderId}`
    await mail.to(user).queue(OrderShipped.with({ orderId, url }))
    await mail.to(user).later('3 days', OrderShipped.with({ orderId, url }))
}
```

`later(delay, …)` takes a duration such as `'10 minutes'`, or a `Temporal.Instant`. The addresses are checked when you queue; the message is rendered, and its files read, on the worker. So the data must be plain data, as a job's payload is: pass `orderId`, not the `Order` model. Inside a database transaction the message is queued once the transaction commits, and not at all if it rolls back.

Each mailable is a job named after its `name`, or after its file and export (`mail:app/mail/order-shipped.ts#OrderShipped`). Queued messages that wait while you move the file are found by the name, so give a queued mailable a `name`. A mailable added with `app.add()` instead of found in `app/mail/` needs one to be queued.

| Setting | Default | Is |
| --- | --- | --- |
| The mailable's `queue` and `connection` | `MAIL_QUEUE`, `MAIL_QUEUE_CONNECTION` | Where its queued copies wait; without either, the queue's defaults |
| The mailable's `tries` | 1 | Attempts in all |
| The mailable's `backoff` | `'0s'` | The wait before each retry, or a list of waits |

## Attachments

A mailable lists its files with `attachments`. They are read when the message is built:

```ts
import { attach, defineMail, mailLayout } from 'mimarjs/mail'
import { html } from 'mimarjs/view'

export const InvoicePaid = defineMail({
    name: 'invoices.paid',
    subject: (data: { invoice: string }) => `Invoice ${data.invoice} is paid`,
    view: (data) => mailLayout(html`<p>Thank you. Invoice ${data.invoice} is attached.</p>`),
    attachments: (data) => [
        attach.storage(`invoices/${data.invoice}.pdf`, { name: `invoice-${data.invoice}.pdf` }),
        attach.path('resources/terms.pdf'),
        attach.data(`Invoice ${data.invoice}: paid`, 'receipt.txt'),
    ],
    tries: 3,
})
```

| Source | Is |
| --- | --- |
| `attach.path(path, options)` | A file on this machine; a relative path is from the application's folder |
| `attach.storage(path, { disk, ... })` | A file on a [storage disk](storage.md), the default disk unless `disk` names one |
| `attach.data(content, name, contentType?)` | Bytes or text you already have |
| `attach.url(url, options)` | A file fetched with the [HTTP client](http-client.md) |

`options` takes `name` (the file name the message shows) and `contentType`. Without a type, it follows from the name's extension. A file that cannot be read throws `AttachmentError`, naming it, and nothing is sent.

`attach.url()` fetches the URL as given. Never build it from what a visitor sent: fetch such a URL yourself with `http.safe()` and attach the bytes with `attach.data()`.

## Inline images

The view's second argument embeds images in the message. Each call attaches the image and gives the `cid:` URL that shows it:

```ts
import { defineMail, mailLayout } from 'mimarjs/mail'
import { html } from 'mimarjs/view'

export const Welcome = defineMail({
    subject: 'Welcome to the shop',
    view: (data: { name: string }, { embed }) =>
        mailLayout(html`<p><img src="${embed.path('resources/images/logo.png')}" alt="The Shop" width="120"></p>
<p>Welcome, ${data.name}.</p>`),
})
```

`embed.path()`, `embed.storage()` and `embed.data()` take the same sources as `attach`.

## Mailers

`MAIL_MAILER` names the mailer messages go through.

| Mailer | Sends |
| --- | --- |
| `smtp` | To an SMTP server, with [nodemailer](https://nodemailer.com): `npm install nodemailer` |
| `resend` | With [Resend](https://resend.com)'s API |
| `ses` | With Amazon SES |
| `failover` | Through the first of several mailers that accepts the message |
| `log` | Nowhere: the message is written to the log. The default outside tests. |
| `array` | Nowhere: messages are kept in memory. The default in tests. |

| Variable | Default | Is |
| --- | --- | --- |
| `MAIL_MAILER` | `log` (`array` in tests) | The mailer |
| `MAIL_FROM_ADDRESS`, `MAIL_FROM_NAME` | `hello@example.com`, `APP_NAME` | The sender of every mailable that names none |
| `MAIL_ALWAYS_TO` | | Sends every message to this address alone (below) |
| `MAIL_QUEUE_CONNECTION`, `MAIL_QUEUE` | | Where queued mail waits |

The application does not start when the mailer `MAIL_MAILER` names (or one it fails over to) cannot work: no API key, no credentials, an unknown scheme, nodemailer not installed. The error says what to set.

### SMTP

```ini
MAIL_MAILER=smtp
MAIL_HOST=smtp.example.com
MAIL_PORT=587
MAIL_USERNAME=postmaster@example.com
MAIL_PASSWORD=secret
```

`MAIL_URL=smtp://user:pass@smtp.example.com:587` gives the same in one line. `MAIL_SCHEME` is `smtp` (STARTTLS when the server offers it, as on port 587) or `smtps` (TLS from the start, as on port 465); without one, port 465 means `smtps`. `MAIL_EHLO_DOMAIN` is the name the application gives the server, and `MAIL_TIMEOUT` (30 seconds) bounds connecting and each reply. Connections are kept open between messages and closed when the application stops. For development, [Mailpit](https://mailpit.axllent.org) catches every message at `127.0.0.1:1025`.

### Resend

```ini
MAIL_MAILER=resend
RESEND_API_KEY=re_...
```

The mailable's `tags` and `metadata` become Resend tags, `{ name: tag, value: 'true' }` for each tag.

### Amazon SES

```ini
MAIL_MAILER=ses
AWS_ACCESS_KEY_ID=...
AWS_SECRET_ACCESS_KEY=...
AWS_DEFAULT_REGION=eu-west-1
```

Messages go to SES v2 as raw MIME, so attachments and inline images arrive as they do over SMTP. `AWS_SESSION_TOKEN` is sent when set, `SES_CONFIGURATION_SET` names a configuration set, and the mailable's `tags` and `metadata` become SES message tags.

### Failover

```ini
MAIL_MAILER=failover
MAIL_FAILOVER=ses,smtp,log
```

`MAIL_FAILOVER` lists the mailers (`smtp,log` unless you say). The `failover` mailer tries them in order and stops at the first that accepts the message. It fails only when every one failed, and then names each failure.

### More mailers

Each entry of `mailers` in `config/mail.ts` is a mailer, with its `transport` and settings. Add one to send some mail another way:

```ts
import { defineConfig } from 'mimarjs'

export default defineConfig('mail', (mail, env) => {
    mail.mailers.marketing = {
        transport: 'ses',
        region: 'us-east-1',
        key: env.string('MARKETING_AWS_KEY') || null,
        secret: env.string('MARKETING_AWS_SECRET') || null,
        configurationSet: 'newsletters',
    }
})
```

`mail.mailer('marketing').to(user).send(…)` then sends with it.

| Transport | Settings |
| --- | --- |
| `smtp` | `url`, `scheme`, `host`, `port`, `username`, `password`, `localDomain`, `timeout` |
| `resend` | `key`, `endpoint` |
| `ses` | `region`, `key`, `secret`, `token`, `configurationSet`, `endpoint` |
| `failover` | `mailers`: the names to try, in order |

## Sending everything to one address

`MAIL_ALWAYS_TO=dev@example.com` sends every message to that address alone, with no cc or bcc. Set it on staging servers that hold copies of real users.

## Your own transport

A transport has one method, `send(message)`, which resolves once the provider accepted the message. A provider registers it:

```ts
import { defineProvider } from 'mimarjs'
import { http } from 'mimarjs/http-client'
import { composeMime } from 'mimarjs/mail'

export const PostmarkProvider = defineProvider({
    name: 'postmark',
    register(app) {
        app.mail().extend('postmark', (context) => ({
            async send(message) {
                const response = await http
                    .withHeaders({ 'X-Postmark-Server-Token': String(context.options.token) })
                    .post('https://api.postmarkapp.com/email/raw', {
                        body: composeMime(message),
                        contentType: 'message/rfc822',
                    })
                response.throw()
                return { id: message.id }
            },
        }))
    },
})
```

The message carries its sender, recipients (Bcc included), subject, both parts, headers, tags and files, already checked. `composeMime(message)` gives the finished MIME message for an API that takes one; it never writes Bcc. `context.options` holds the mailer's settings from `mailers`. A transport with a `close()` method is closed with the application.

`testMailTransport(name, setup)` from `mimarjs/testing/conformance` runs the tests every built-in transport passes against yours: recipients, Bcc, text beyond ASCII, long lines, attachments and inline images.

## Watching mail

Each send is published on the `mimar:mail.send` tracing channel, with the `mailer` and the `message`.

## Testing

`mail.fake()` keeps messages instead of sending or queueing them, for the rest of the test:

```ts
import { mail } from 'mimarjs/mail'
import { users } from 'app/database/factories/user'
import { OrderShipped } from 'app/mail/order-shipped'
import { test } from 'app/tests/setup'

test('shipping an order mails the customer', async (app) => {
    const sent = mail.fake()
    const user = await app.create(users, { email: 'ada@example.com' })

    await app.post(`/orders/7/ship`)

    sent.assertQueued(OrderShipped, (message) => message.data.orderId === 7 && message.hasTo(user))
    sent.assertNothingSent()
})
```

| Assertion | Fails unless |
| --- | --- |
| `assertSent(mailable, predicate?)` | A message of the mailable was sent (and matches) |
| `assertSentTimes(mailable, n)` | It was sent `n` times |
| `assertNotSent(mailable, predicate?)` | No such message was sent |
| `assertNothingSent()` | Nothing was sent |
| `assertQueued(mailable, predicate?)`, `assertQueuedTimes`, `assertNotQueued`, `assertNothingQueued()` | The same, for `queue()` and `later()` |
| `assertNothingOutgoing()` | Nothing was sent or queued |

`sent.sent(OrderShipped)` and `sent.queued(OrderShipped)` give the messages, typed by the mailable's data. Each has its `data`, `subject`, `html`, `text`, recipients, `attachments`, `hasTo()`, `hasCc()`, `hasBcc()`, `hasFrom()`, `hasReplyTo()` and `hasAttachment(name, type?)`; a queued one also has its `delay` in milliseconds. A faked message is rendered and its files are read, so a broken view or a missing file fails the test.

Without the fake, tests use the `array` mailer: `app.resolve(MailManager).transport('array').messages` holds what was sent.

## What it does not do

- There are no events before and after a message is sent. Watch the `mimar:mail.send` channel instead.
- There are no Markdown mailables: views are `html` templates with the layout and helpers above.
- Mailgun, Postmark and others are not built in. They are one transport each, as above.
- When an SMTP server accepts a message for some recipients and refuses others, `send()` succeeds.
- Messages are not DKIM-signed by the application. Providers sign them, and an SMTP relay can.

## Reference

From `mimarjs/mail`:

| Name | What it does |
| --- | --- |
| `mail` | Sends mail: `mail.to()`, `mail.mailer()`, `mail.render()` and `mail.fake()` |
| `defineMail(definition)` | Describes a mailable: its subject, view, attachments and queue settings |
| `isMail(value)` | Whether a value is a mailable made by `defineMail()`. For a package that accepts mailables. |
| `mailLayout(body, options?)`, `button()`, `panel()`, `table()`, `subcopy()`, `divider()` | The layout and the helpers in [Writing mailables](#writing-mailables) |
| `attach` | The files of a mailable's `attachments`: `attach.path()`, `attach.storage()`, `attach.data()` and `attach.url()` |
| `PendingMail` | What `mail.to()`, `cc()` and `bcc()` return: a message being addressed, with `send()`, `queue()` and `later()`. Each call returns a new one. |
| `MailManager` | The framework uses it: it holds an application's mailers, queued-mail jobs and fake. `app.resolve(MailManager).transport('array')` reaches a mailer's transport in a test. |
| `checkAddress(input, role?)` | Checks one address as `send()` does and returns `{ address, name }`. It throws `InvalidAddressError`, naming `role` ("The sender") in the message. |
| `htmlToText(markup)` | The plain-text version of some HTML, as a mailable without `text` gets. For a package that builds messages itself. |
| `composeMime(message)` | The finished MIME message, for [your own transport](#your-own-transport) |
| `mailSendChannel` | The tracing channel of [Watching mail](#watching-mail), as a value |
| `InvalidAddressError`, `AttachmentError`, `MailHeaderError`, `MailTransportError`, `SmtpSetupError` | The errors in this guide. All but `MailTransportError` are thrown before anything is sent; `MailHeaderError` is for a header or a file type that cannot be written safely. |
| `SmtpTransport`, `ResendTransport`, `SesTransport` | The transports behind the `smtp`, `resend` and `ses` mailers. For a driver package that wraps one; an application sets mailers in `config/mail.ts` instead. |
| `FailoverTransport` | The transport behind the `failover` mailer: it takes a list of `FailoverMailer` and tries each in turn. For a driver package. |
| `LogTransport`, `ArrayTransport` | The transports behind the `log` and `array` mailers. `ArrayTransport` has `messages` and `flush()`, which forgets them. |
| `MailFake`, `SentMail`, `QueuedMail` | What `mail.fake()` returns, a message it caught, and one it caught on its way to the queue (with its `delay`). `sent.messages` and `sent.queuedMessages` list them all. |
| `ResetPasswordMail`, `VerifyEmailMail` | The mailables the framework sends for [password resets](passwords.md) and [email verification](verification.md). Those guides show how to read them in a test or send your own instead. |

| Type | Describes |
| --- | --- |
| `Mail`, `Mailable` | A mailable as `defineMail()` returns it, and a mailable with its data, which is what `.with()` returns and `send()` takes |
| `MailDefinition`, `MailData` | What `defineMail()` takes, and the arguments of `.with()` |
| `RenderedMail` | What `mail.render()` returns: `subject`, `html` and `text` |
| `MailViewContext`, `Embed` | What a view receives after its data (`{ embed }`), and the `embed` calls of [Inline images](#inline-images) |
| `Attachment`, `AttachmentSource`, `AttachmentOptions` | A file made by `attach.*()`, where its bytes come from, and its `name` and `contentType` |
| `MailContent` | What `panel()`, `subcopy()` and the cells of `table()` accept: text (escaped), a number or markup |
| `AddressInput`, `Recipients`, `MailAddress` | One recipient as you give it, one or more of them, and a checked address |
| `MailEnvelope`, `SentMessage` | The recipients `mail.to()` collected, and what `send()` returns: `id` and `message` |
| `MailSendEvent` | An event on the tracing channel: the `mailer` and the `message` |
| `BuiltMessage`, `MailAttachment` | For a transport: the message with its addresses checked and its files read |
| `MailTransport`, `MailTransportFactory`, `MailTransportContext` | A transport, what `app.mail().extend()` takes to make one, and what that function receives |
| `FailoverMailer` | One mailer of a `FailoverTransport`: its `name` and a `transport()` that builds it |
| `SmtpOptions`, `ResendOptions`, `SesOptions` | What the constructors of the three transports take |
| `MailManagerOptions` | What `MailManager` is built from: the framework does it |

## Coming from Laravel

A mailable is `defineMail()` instead of a class, and its data is `.with(data)` instead of constructor arguments. `Mail::to($user)->send(new OrderShipped($order))` is `mail.to(user).send(OrderShipped.with({ orderId }))`, and `->queue()` and `->later()` work as in Laravel, taking plain data rather than models. Views are `html` templates instead of Blade; `mailLayout()` and `button()` stand in for the Markdown mail components. `attachments()` returns `attach.*()` instead of `Attachment::from*()`, and `$message->embed()` is the view's `embed`. The `smtp`, `ses`, `resend`, `failover`, `log` and `array` mailers and `Mail::alwaysTo()` (as `MAIL_ALWAYS_TO`) carry over; `Mail::fake()` is `mail.fake()`, with the same assertions.
