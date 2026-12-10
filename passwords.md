# Resetting passwords

A user who forgot their password asks for a link. They get one by mail, open it, and choose a new password. `passwords.sendResetLink()` mails the link, and `passwords.reset()` checks it and saves the new password. Neither one reveals whether an account has the address. The four pages around them are ordinary handlers in your application. The base application has none of them; the [React starter kit](starter-kits.md#the-react-starter-kit) includes all four, and the handlers below are what they contain.

```ts
import { passwords } from 'mimarjs/auth'
import { back, type HttpRequest, redirect, view } from 'mimarjs/http'
import { anyone, input, v } from 'mimarjs/validation'
import { html } from 'mimarjs/view'

const ForgotPassword = input({ email: v.string().required().email().lowercase() }).authorize(anyone)

const ResetPassword = input({
    token: v.string().required(),
    email: v.string().required().email().lowercase(),
    password: v.password().required().confirmed(),
}).authorize(anyone)

/** The form that asks for a link. */
export function create(_request: HttpRequest) {
    return view(() => html`<h1>Forgot your password?</h1>`)
}

/** Mails the link. The answer is the same whether or not an account has the address. */
export async function send(request: HttpRequest) {
    const form = await request.validate(ForgotPassword)
    await passwords.sendResetLink(form.email, edit)
    return back().with('status', 'If an account has that address, a link to reset its password is on its way.')
}

/** The page the link opens: the new password form, or word that the link no longer works. */
export async function edit(request: HttpRequest<{ token: string }>) {
    const { email } = await request.query({ email: v.string() })
    const valid = email !== null && (await passwords.validate(email, request.param('token'))) !== null
    return view(() => html`<h1>${valid ? 'Choose a new password' : 'This link no longer works'}</h1>`)
}

/** Saves the new password and signs the account out everywhere else. */
export async function update(request: HttpRequest) {
    await passwords.reset(await request.validate(ResetPassword))
    return redirect('/login').with('status', 'Your password has been changed. Sign in with the new one.')
}
```

<!-- setup
import { guest } from 'mimarjs/auth'
import type { Router } from 'mimarjs/routing'
import * as passwordReset from 'app/http/handlers/auth/password-reset'
declare const route: Router
-->
```ts
route.group({ middleware: [guest()] }, (group) => {
    group.get('/forgot-password', passwordReset.create)
    group.post('/forgot-password', passwordReset.send)
    group.get('/reset-password/{token}', passwordReset.edit)
    group.post('/reset-password', passwordReset.update)
})
```

The reset form posts the token in a hidden field, the address, and the new password twice, as `password` and `passwordConfirmation`.

## The link

`passwords.sendResetLink(email, edit)` builds a link to the page you pass. Its route must take the token: `/reset-password/{token}?email=ada%40example.com`. Then it looks up the user:

- **No account has the address:** nothing more happens.
- **An account has it:** the account gets a new token, which replaces any earlier one; the token is stored and the mail goes out after the response has been sent.

A request for an unknown address therefore takes the same time and gets the same answer as one for a known address. The form can safely say "if an account has that address". Changing the password another way, with `auth.updatePassword()` or `auth.logoutOtherDevices()`, ends the link too.

The link starts with `APP_URL`, never with the request's `Host` header. A forged header therefore cannot point the link at another site. Set `APP_URL` to the address users reach the application at.

The token is 32 random bytes. Only its SHA-256 is kept, and the token stops working when any of these happens:

- it has been used once;
- `AUTH_RESET_EXPIRES` has passed (60 minutes by default);
- a newer link has been sent.

An address gets at most one link a minute. A request within that minute gets the same answer and sends nothing.

The token's hash is kept in the default [cache](cache.md) store, so with `CACHE_STORE` set to `file`, `database` or `redis` a link works on every process that shares it, and after a restart. With `memory`, the default, or `null`, a restart forgets every link, and with several processes a link works only in the process that made it. When two requests use one token at the same moment, one resets the password and the other gets the validation error.

## Resetting

`passwords.reset({ email, token, password })` checks the token, then saves the password and returns the user. The `password()` column hashes it. Saving it ends every other session and "remember me" cookie of the account, as [changing a password](authentication.md#changing-a-password) does.

An unknown address, a wrong token, a used one and an expired one all give the same validation error on `email`: "This password reset token is invalid." The form goes back with it.

`passwords.validate(email, token)` gives the user, or `null`, without using the token up. The reset page calls it to tell the user early that the link has expired, rather than after they have typed a new password twice.

The user is not signed in after a reset. They sign in with the new password, which proves it was saved as they meant it. To sign them in at once instead, call `auth.login(user)` with the user `reset()` returns.

## The mail

The mail is `ResetPasswordMail` from `mimarjs/mail`. It has a button with the link, the time the link works, and the link written out for mail clients that hide buttons. Its text goes through `t()`, so `lang/<locale>.json` translates it.

To send your own mail instead, make a mailable whose data has the fields you need, and name it in `withAuth`:

<!-- setup
import { Application } from 'mimarjs'
import { defineMail } from 'mimarjs/mail'
import { html } from 'mimarjs/view'
import { User } from 'app/models/user'
-->
```ts
const ResetYourPassword = defineMail({
    subject: 'Your reset link',
    view: (data: { url: string; name: string | null; minutes: number }) =>
        html`<p>Hi ${data.name}, <a href="${data.url}">choose a new password</a>. The link works for ${data.minutes} minutes.</p>`,
})

Application.configure({ basePath: import.meta.dirname })
    .withAuth((auth) => {
        auth.session(User)
        auth.mail({ reset: ResetYourPassword })
    })
```

The data holds `url`, `token`, `email`, `name` (the user's `name` column, or `null`) and `minutes`.

## Testing

<!-- setup
import { mail, ResetPasswordMail } from 'mimarjs/mail'
import { users } from 'app/database/factories/user'
import { test } from 'app/tests/setup'
-->
```ts
test('the reset link sets a new password', async (app) => {
    const sent = mail.fake()
    const user = await app.create(users, { email: 'ada@example.com' })
    await app.post('/forgot-password', { form: { email: 'ada@example.com' } })
    const [message] = sent.sent(ResetPasswordMail)
    const form = { token: message!.data.token, email: 'ada@example.com', password: 'a-new-password', passwordConfirmation: 'a-new-password' }
    ;(await app.post('/reset-password', { form })).assertRedirect('/login')
    ;(await app.post('/reset-password', { form })).assertInvalid({ email: 'invalid' })
})
```

`mail.fake()` keeps the mail instead of sending it, and the test client waits for mail sent after the response. `app.travel('61 minutes')` lets a link expire.

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `AUTH_RESET_EXPIRES` | `60 minutes` | How long a link works |
| `APP_URL` | `http://localhost:8000` | Where the link points |

## Reference

| Function | Does |
| --- | --- |
| `passwords.sendResetLink(email, page)` | Mails a link to `page` when an account has the address |
| `passwords.validate(email, token)` | The user, or `null`; the token stays usable |
| `passwords.reset({ email, token, password })` | Saves the password and returns the user; validation error otherwise |
| `ResetPasswordMail` | The mail, from `mimarjs/mail` |
| `auth.mail({ reset })` | Replaces the mail, in `withAuth` |

| Type | Describes |
| --- | --- |
| `ResetPasswordMailData` | What the mail receives: `url`, `token`, `email`, `name` and `minutes`. A mailable you pass to `auth.mail({ reset })` takes (part of) it |

## Coming from Laravel

`Password::sendResetLink(['email' => …])` is `passwords.sendResetLink(email, page)`. `Password::reset($credentials, $callback)` is `passwords.reset({ email, token, password })`, which saves the password itself. Laravel can answer "We can't find a user with that email address." Mimar never does, so its answer cannot be used to find out who has an account. There is no `password_reset_tokens` table. `ResetPassword::toMailUsing()` becomes `auth.mail({ reset })`.

## What it does not do

- **The mail is not queued.** It goes out after the response, from the same process. A restart in between loses it, and the user asks for a new link.
