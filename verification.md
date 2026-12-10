# Email verification

To prove an address belongs to the user, you mail it a link and wait for the user to open it. `verification.send()` mails a signed link. `verification.verify()` checks it and sets `emailVerifiedAt`. The `verified()` middleware keeps unverified users away from the routes you choose. The user model needs one more column, `emailVerifiedAt: column.timestamp().nullable()`, and `table.timestamp('email_verified_at').nullable()` in its table. The base application's `User` has it, but no verification pages: the [React starter kit](starter-kits.md#the-react-starter-kit) adds them, and the handlers below are what they contain.

```ts
import { auth, verification } from 'mimarjs/auth'
import { back, type HttpRequest, redirect, view } from 'mimarjs/http'
import { html } from 'mimarjs/view'
import * as dashboard from 'app/http/handlers/dashboard'

/** Where verified() sends a user whose address is not verified yet. */
export function notice(_request: HttpRequest) {
    const user = auth.userOrFail()
    if (user.hasVerifiedEmail()) return redirect('/dashboard')
    return view(() => html`<p>Open the link we mailed to <strong>${user.email}</strong>, or ask for another.</p>`)
}

/** Mails a new link. */
export async function send(_request: HttpRequest) {
    const sent = await verification.send(auth.userOrFail(), verify)
    return back().with('status', sent ? 'A new link is on its way.' : 'A link went out less than a minute ago: check your inbox.')
}

/** The page the link opens: it verifies the address, then goes where the user was headed. */
export async function verify(request: HttpRequest<{ id: string; hash: string }>) {
    await verification.verify(request)
    return auth.redirectIntended(dashboard.show).with('status', 'Your email address is verified.')
}
```

<!-- setup
import { authenticate, verified } from 'mimarjs/auth'
import { type Handler, throttle } from 'mimarjs/http'
import type { Router } from 'mimarjs/routing'
import * as emailVerification from 'app/http/handlers/auth/email-verification'
declare const route: Router
declare const posts: { create: Handler<any>; store: Handler<any> }
-->
```ts
route.group({ middleware: [authenticate()] }, (group) => {
    group.get('/verify-email', emailVerification.notice)
    group.post('/email/verification-notification', emailVerification.send).middleware(throttle({ perMinute: 6 }))
    group.get('/verify-email/{id}/{hash}', emailVerification.verify).middleware(throttle({ perMinute: 6 }))
})

route.group({ middleware: [authenticate(), verified()] }, (group) => {
    group.get('/posts/create', posts.create)
    group.post('/posts', posts.store)
})
```

Name the notice page in `withAuth`, as `auth.pages({ …, verificationNotice: emailVerification.notice })`. A user who is not verified and opens a route behind `verified()` is sent there. Once they verify, they go back to the page they asked for. A JSON client gets 403, "Your email address is not verified." Send the first link when the user registers:

<!-- setup
import { auth, verification } from 'mimarjs/auth'
import * as emailVerification from 'app/http/handlers/auth/email-verification'
import { User } from 'app/models/user'
declare const form: { name: string; email: string; password: Password }
import type { Password } from 'mimarjs/hash'
async function main() {
/* sample */
}
void main
-->
```ts
const user = await User.create({ name: form.name, email: form.email, password: form.password })
await auth.login(user)
await verification.send(user, emailVerification.verify)
```

## The link

`verification.send(user, verify)` mails a link to the page you pass, whose route takes `{id}` and `{hash}`. It resolves whether it sent one:

- **`false` when the address is already verified.**
- **`false` within a minute of the last link to the same address.** The minute is counted per user and per address.
- **`true` otherwise.**

The link has these properties:

- **It starts with `APP_URL`**, never with the request's `Host` header.
- **It holds the user's id and the SHA-256 of their address.** Once the address changes, links to the old address stop working, and the new address can get a link at once.
- **It is signed with the application key, and expires** after `AUTH_VERIFY_EXPIRES`, 60 minutes by default.

`verification.verify(request)` needs the user who owns the link to be signed in:

- **A guest** is sent to sign in, and comes back to the link afterwards.
- **An altered or expired link** is a 403, "Invalid signature."
- **A link for another user, or for an address the user no longer has,** is a 403, "This verification link is not for this account or address."
- **A link that worked once** works again and changes nothing.

`verified()` reads `emailVerifiedAt`. To decide something in your own code, such as a policy or a form that only verified users see, test the same column: `user.emailVerifiedAt !== null`. A method on the model reads better: `hasVerifiedEmail()`.

## The mail

The mail is `VerifyEmailMail` from `mimarjs/mail`. To send your own, pass a mailable as `auth.mail({ verify: YourMail })` in `withAuth`. Its data holds `url`, `email`, `name` and `minutes`.

To send the link some other way, such as inside a welcome mail or a message of your own, `verification.url(user, verify)` gives the same signed link without sending anything.

## Testing

<!-- setup
import assert from 'node:assert/strict'
import { mail, VerifyEmailMail } from 'mimarjs/mail'
import { users } from 'app/database/factories/user'
import { User } from 'app/models/user'
import { test } from 'app/tests/setup'
-->
```ts
test('the link verifies the address', async (app) => {
    const sent = mail.fake()
    const user = await app.create(users, { emailVerifiedAt: null })
    const client = app.actingAs(user)
    ;(await client.get('/posts/create')).assertRedirect('/verify-email')
    await client.post('/email/verification-notification')
    const url = new URL(sent.sent(VerifyEmailMail)[0]!.data.url)
    ;(await client.get(url.pathname + url.search)).assertRedirect('/posts/create')
    assert.notEqual((await User.find(user.id))?.emailVerifiedAt, null)
})
```

Give the user factory a verified address by default (`emailVerifiedAt: fake.past()`), and make unverified users with `{ emailVerifiedAt: null }`.

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `AUTH_VERIFY_EXPIRES` | `60 minutes` | How long a link works |
| `APP_URL` | `http://localhost:8000` | Where the link points |

## Reference

| Function | Does |
| --- | --- |
| `verification.send(user, page)` | Mails a link; resolves whether it sent one |
| `verification.url(user, page)` | The signed link, without a mail |
| `verification.verify(request)` | Checks the link and sets `emailVerifiedAt`; returns the user |
| `verified()` | Route middleware for verified users |
| `VerifyEmailMail` | The mail, from `mimarjs/mail` |
| `InvalidVerificationLinkError` | 403 for another user's link, or an earlier address's |
| `auth.mail({ verify })` | Replaces the mail, in `withAuth` |

| Type | Describes |
| --- | --- |
| `VerificationPage` | The handler `verification.send()` and `verification.url()` take: its route has the parameters `{id}` and `{hash}` |
| `VerifyEmailMailData` | What the mail receives: `url`, `email`, `name` and `minutes`. A mailable you pass to `auth.mail({ verify })` takes (part of) it |

## Coming from Laravel

There is no `MustVerifyEmail` interface: the `emailVerifiedAt` column is what makes a model verifiable. `$request->user()->sendEmailVerificationNotification()` is `verification.send(user, verify)`. `EmailVerificationRequest`'s `fulfill()` is `verification.verify(request)`. The `signed` middleware is built into `verify()`, so the route needs only `authenticate()` and a throttle. `VerifyEmail::toMailUsing()` is `auth.mail({ verify })`. Nothing is sent by a `Registered` event: the handler that creates the user sends the first link.

## What it does not do

- **The mail is not queued.** `verification.send()` sends it during the request. To queue it, send your own: `verification.url(user, verify)` gives the link, and [`mail.to(user).queue()`](mail.md#queueing-mail) puts the message on a worker.
