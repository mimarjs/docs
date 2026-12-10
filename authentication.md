# Authentication

Users sign in with a session. You choose the guard once, in `bootstrap/app.ts`. From then on, every request in the `web` group knows who is signed in, and `auth.user()` answers in handlers, policies and views. The framework gives you the functions: sign in, sign out, change a password, [reset one](passwords.md), [verify an address](verification.md). It also gives you the middleware that guards routes. The pages, routes and forms are your own code, built with those functions. Nothing is generated or hidden.

```ts
import { Application } from 'mimarjs'
import * as verification from 'app/http/handlers/auth/email-verification'
import * as login from 'app/http/handlers/auth/login'
import * as dashboard from 'app/http/handlers/dashboard'
import { User } from 'app/models/user'

export const app = Application.configure({ basePath: import.meta.dirname })
    .withAuth((auth) => {
        auth.session(User)
        auth.pages({ login: login.create, home: dashboard.show, verificationNotice: verification.notice })
    })
    .create()
```

```ts
import { authenticate, guest } from 'mimarjs/auth'
import type { Router } from 'mimarjs/routing'
import * as login from 'app/http/handlers/auth/login'
import * as dashboard from 'app/http/handlers/dashboard'

export default (route: Router) => {
    route.group({ middleware: [guest()] }, (group) => {
        group.get('/login', login.create)
        group.post('/login', login.store)
    })
    route.group({ middleware: [authenticate()] }, (group) => {
        group.post('/logout', login.destroy)
        group.get('/dashboard', dashboard.show)
    })
}
```

`auth.session(User)` says who signs in, and how. `auth.pages` names the handlers the framework sends people to:

- `login`, for a guest who needs to sign in.
- `home`, for a signed-in user who opens a page meant for guests.
- `verificationNotice`, for a user whose address is not verified yet.

They are handlers, not URLs, so renaming a route cannot break them.

A new application made with `npm create mimar@latest` (the base application) calls `auth.session(User)` and nothing else. It has no sign-in pages and no `auth.pages`, so `authenticate()` answers 401 and `guest()` redirects to `/`. The [React starter kit](starter-kits.md#the-react-starter-kit) (`--starter react`) adds registration, sign-in, password reset, verification, a dashboard and settings, and names its pages in `auth.pages`. The example above is what an application looks like once it has them.

## The user model

```ts
import { column, Model } from 'mimarjs/model'

export class User extends Model('users', {
    id: column.id(),
    name: column.string(),
    email: column.string(),
    emailVerifiedAt: column.timestamp().nullable(),
    password: column.password(),
    rememberToken: column.string().nullable().hidden(),
    ...column.timestamps(),
}) {}
```

What `auth.session()` checks:

- **It needs** an `id`, an `email` and a `password()` column. Users sign in with another column when you name it: `auth.session(User, { username: 'login' })`. The password may be nullable, for users who sign in with [social login](socialite.md) and have none.
- **`rememberToken` turns on "remember me".** A column without it is fine until you sign someone in with `remember`.
- **`emailVerifiedAt` turns on [verification](verification.md).**

Declare the model once, where the application is set up (the base application does it in `bootstrap/app.ts`):

```ts
import type { User } from 'app/models/user'

declare module 'mimarjs' {
    interface Register {
        user: User
    }
}
```

The `Register` declaration types `auth.user()` as `User` everywhere, so handlers, policies and views agree on its shape.

The table, in a migration:

<!-- setup
import { schema } from 'mimarjs/schema'
async function main() {
/* sample */
}
void main
-->
```ts
await schema.create('users', (table) => {
    table.id()
    table.string('name')
    table.string('email').unique()
    table.timestamp('email_verified_at').nullable()
    table.string('password')
    table.rememberToken()
    table.timestamps()
})
```

## Signing in

```ts
import { auth } from 'mimarjs/auth'
import { type HttpRequest, rateLimit } from 'mimarjs/http'
import { anyone, input, v, ValidationError } from 'mimarjs/validation'
import * as dashboard from 'app/http/handlers/dashboard'

const SignIn = input({
    email: v.string().required().email().lowercase(),
    password: v.password().required().min(1),
    remember: v.boolean(),
}).authorize(anyone)

export async function store(request: HttpRequest) {
    const form = await request.validate(SignIn)
    // Five tries for one address from one IP address, then one more every 12 seconds.
    const key = `login:${form.email}|${request.ip}`
    const attempt = await rateLimit.hit(key, { perMinute: 5 })
    if (!attempt.allowed) {
        throw ValidationError.withMessages({ email: `Too many sign-in attempts. Try again in ${attempt.retryAfter} seconds.` })
    }
    await auth.attempt({ email: form.email, password: form.password }, { remember: form.remember === true })
    await rateLimit.clear(key)
    return auth.redirectIntended(dashboard.show)
}
```

`auth.attempt()` finds the user by the address and checks the password.

**On failure**, it throws a validation error on `email`: "These credentials do not match our records." The message is the same for an unknown address and a wrong password. The time taken is the same as well: when no user matches, a stand-in hash is checked. The form goes back with the error, and the password is never flashed back into it.

An account whose stored password is not an Argon2 hash (empty, a placeholder, or a bcrypt hash imported from Laravel) cannot sign in with a password. Sign-in fails for it as for an unknown address, with the same message in the same time. The application reports it once, as `E_INVALID_HASH`, naming the user. Give such an account a new password through a reset link.

**On success**, it signs the user in:

- **A new session id.** A session id planted before sign-in is worth nothing after it.
- **A rehash.** When `HASH_COST` changed since the password was stored, the password is hashed again with the new cost.
- **"Remember me".** With `remember: true`, it sets a long-lived encrypted cookie that signs the user in again when the session has ended.

The users table keeps only the SHA-256 of the remember token, so a copy of the table signs no one in. A user has one remember token at a time. Each sign-in with `remember: true` gives the user a new one, and so does signing out: either ends "remember me" on the user's other devices, while sessions already open stay signed in. (Laravel keeps the token as it is and reuses it, so there a new sign-in leaves the other devices remembered.) The cookie is not renewed when it signs the user in. A copied cookie works for `AUTH_REMEMBER_LIFETIME` (400 days), until the user signs in with "remember me" again, signs out or changes the password.

`v.password()` gives a [`Password`](hashing.md), which cannot be logged by accident. Its `min(1)` replaces the eight-character minimum, or the application's [password defaults](validation.md#password-defaults), that a new password needs, so a password chosen before the defaults changed still signs in.

Throttling is not hidden in the framework. The handler counts the tries itself with [`rateLimit`](rate-limiting.md), so you can see and change the limit. The example counts tries per address and IP address together. That does not slow one IP address trying one password against many addresses; add a second limit per IP address for that: ``rateLimit.hit(`login-ip:${request.ip}`, { perMinute: 30 })``.

`auth.redirectIntended(handler)` sends the user back to the page they asked for before they were sent to sign in. With no such page, it uses the handler you name. It goes only to a path on this site: a remembered value that does not start with a single `/`, such as `//other.site` or `/\other.site`, is ignored.

`auth.login(user)` signs in a user you have already checked, such as one who just registered:

```ts
import { auth, verification } from 'mimarjs/auth'
import { type HttpRequest, redirect } from 'mimarjs/http'
import { anyone, input, v } from 'mimarjs/validation'
import * as emailVerification from 'app/http/handlers/auth/email-verification'
import { User } from 'app/models/user'

const Register = input({
    name: v.string().required().max(80),
    email: v.string().required().email().max(255).lowercase().unique(User, 'email'),
    password: v.password().required().confirmed(),
}).authorize(anyone)

export async function store(request: HttpRequest) {
    const form = await request.validate(Register)
    const user = await User.create({ name: form.name, email: form.email, password: form.password })
    await auth.login(user)
    await verification.send(user, emailVerification.verify)
    return redirect('/verify-email')
}
```

The `password()` column hashes the `Password` before the row is written. `confirmed()` checks it against `passwordConfirmation`.

## Signing out

`await auth.logout()` signs the user out:

- It ends the session and starts a new one, with a new CSRF token.
- It clears the "remember me" cookie and gives the user a new remember token, so a stolen cookie stops working too.

With the `cookie` [session driver](session.md#drivers) the whole session is in the cookie, so signing out cannot end a copy of it. A copy keeps the user signed in until it expires, and each request made with it renews it, so a session in use lives on. Only a password change ends it. Applications that need sign-out to end a session everywhere use `database` (the default), `file` or `redis`.

## Reading the user

| Call | Returns |
| --- | --- |
| `auth.user()` | The signed-in `User`, or `null` |
| `auth.userOrFail()` | The `User`; a guest gets `AuthenticationError` (the login page, or 401) |
| `auth.id()` | The user's id, or `null` |
| `auth.check()` | Whether someone is signed in |

These read the current request, so they work in handlers, in [policies](authorization.md) and in [views](views.md). A layout can show the user's name, or a sign-in link for a guest.

A command or a job has no request and no user. To run code as a user there, use `auth.actingAs(user, () => work())`.

## Protecting routes

| Middleware | Lets through | A guest gets | Others get |
| --- | --- | --- | --- |
| `authenticate()` | Signed-in users | The `login` page (401 for JSON) | — |
| `guest()` | Guests | — | The `home` page (or `/`) |
| `verified()` | Users with a verified address | The `login` page (401 for JSON) | The `verificationNotice` page (403 for JSON) |

Put the middleware on a group, as in the routes above. A browser that is sent to sign in comes back to the page it asked for once it has signed in, and `verified()` does the same after verification. A request counts as JSON when it asks for JSON, does not accept HTML, or is in the `api` group, so an API client gets a status code and never a redirect.

Without `auth.pages`, which is how the base application starts:

- `authenticate()` answers 401.
- `guest()` redirects to `/`.
- `verified()` answers 403.

## Changing a password

<!-- setup
import { auth } from 'mimarjs/auth'
import type { Password } from 'mimarjs/hash'
import type { User } from 'app/models/user'
declare const user: User
declare const form: { password: Password; currentPassword: Password }
async function main() {
/* sample */
}
void main
-->
```ts
await auth.updatePassword(user, form.password)        // a Password: hashed, saved, other devices signed out
await auth.logoutOtherDevices(form.currentPassword)   // checks the password, then signs out every other device
```

The session keeps a short digest of the password hash. When the password changes, every other session and every "remember me" cookie stops working at its next request, while the browser that made the change stays signed in. `logoutOtherDevices()` throws a validation error on `password` when the password given is wrong, and says the password is incorrect for an account whose stored password is not a hash. Changing the password, with either call, also ends the user's [password reset](passwords.md) link.

## Confirming the password

Before a page that changes how a user signs in, such as their two-factor settings, ask for the password again, as GitHub does. `confirmPassword()` lets a user through when they confirmed their password in the last three hours (`AUTH_PASSWORD_TIMEOUT`), and sends the others to the `confirmPassword` page of `auth.pages`:

<!-- setup
import type { Handler } from 'mimarjs/http'
import type { Router } from 'mimarjs/routing'
declare const twoFactorSettings: { edit: Handler }
-->
```ts
import { authenticate, confirmPassword } from 'mimarjs/auth'

export default (route: Router) => {
    route.group({ middleware: [authenticate(), confirmPassword()] }, (route) => {
        route.get('/settings/two-factor', twoFactorSettings.edit)
    })
}
```

The page's form posts the password to a handler that calls `auth.confirmPassword()`:

```ts
import { auth } from 'mimarjs/auth'
import { type HttpRequest, text } from 'mimarjs/http'
import { authenticated, input, v } from 'mimarjs/validation'
import * as dashboard from 'app/http/handlers/dashboard'

const ConfirmPassword = input({ password: v.password().required() }).authorize(authenticated)

export function show(_request: HttpRequest) {
    return text('Confirm your password')
}

export async function store(request: HttpRequest) {
    const form = await request.validate(ConfirmPassword)
    await auth.confirmPassword(form.password)
    return auth.redirectIntended(dashboard.show)
}
```

Name it in `bootstrap/app.ts`: `auth.pages({ login: login.create, home: dashboard.show, confirmPassword: confirmation.show })`, and put both routes behind `authenticate()`, the `POST` with `throttle({ perMinute: 6 })`.

- A wrong password is a validation error on `password`: "The provided password is incorrect." So is any password for a user who has none, one who signs in only through [social login](socialite.md).
- After confirming, the user goes back to the page they asked for, when it was a `GET`; a form posted without a confirmation is not repeated, and the user goes to the handler you name.
- A JSON client gets 423 with `{ "message": "Password confirmation required." }`, and so does a browser when `auth.pages` names no `confirmPassword` page. A guest is sent to sign in.
- The time is kept in the session, so signing out, or the session ending, asks again.

## Two-factor authentication

`twoFactor` has what two-factor sign-in with an authenticator app (1Password, Google Authenticator, Authy) needs: time-based one-time passwords (TOTP, RFC 6238), the setup URL as a QR code, and recovery codes. The starter kits' two-factor option builds the pages and the sign-in flow from it ([starter kits](starter-kits.md#options)); this section is what that code does.

<!-- setup
import { config } from 'mimarjs'
import { twoFactor } from 'mimarjs/auth'
declare const user: { email: string; update(values: object): Promise<unknown> }
declare const code: string
async function main() {
/* sample */
}
void main
-->
```ts
// Turning it on: a new secret, shown as a QR code and as text the user can type.
const secret = twoFactor.generateSecret()
const url = twoFactor.url({ issuer: config().app.name, account: user.email, secret })
const qrCode = twoFactor.qrCode(url)                  // an SVG, to put in the page as it is
await user.update({ twoFactorSecret: secret, twoFactorRecoveryCodes: twoFactor.recoveryCodes() })

// The user types a code from the app to confirm, and at every sign-in.
if (await twoFactor.verify(secret, code)) {
    await user.update({ twoFactorConfirmedAt: Temporal.Now.instant() })
}
```

- **The secret** is 20 random bytes in base32. Keep it, and the recovery codes, in `column.encrypted()` columns, so a copy of the table gives nobody a second factor.
- **`verify()`** accepts the code of the current 30-second step and of one step either side, for a phone whose clock is a little off. A code is accepted once, and none older than the last one accepted, so a code seen over someone's shoulder cannot be used again. The steps are remembered in the default cache store; with `memory`, that holds on one process only. Spaces in the code are ignored.
- **`qrCode()`** draws any text as a QR code, made in Mimar without a dependency.
- **Recovery codes** are eight `xxxxxxxxxx-xxxxxxxxxx` codes, each to be used once in place of a code when the phone is lost. `twoFactor.redeemRecoveryCode(codes, code)` compares the one typed with each, in constant time, and returns the codes left, to save, or `null` when none matches.
- **In tests**, `twoFactor.code(secret)` gives the current code on the application's clock. Move the clock 30 seconds before using the next one.

Signing in with two factors is the application's flow, as in the kits:

1. Check the password with `auth.validate()`, which signs nobody in.
2. When the user has two-factor authentication on, keep their id (and "remember me") in the session, and send them to the challenge page.
3. The challenge checks a code with `twoFactor.verify()` or a recovery code with `twoFactor.redeemRecoveryCode()`, limits tries with [`rateLimit`](rate-limiting.md), then signs the user in with `auth.login(user, { remember })`.

Turning two-factor authentication on or off should sit behind `confirmPassword()`.

## API tokens

`npx mimar install:api` gives the users bearer tokens, as `php artisan install:api` adds Sanctum. Mimar has no token package. The command writes the code into the application, where you can read and change it:

```
$ npx mimar install:api
Created app/models/api-token.ts
Created database/migrations/2026_12_05_120000_create_api_tokens_table.ts
Created app/http/middleware/api-token.ts
Created app/http/handlers/api/tokens.ts
Created app/http/handlers/api/user.ts
Created routes/api.ts
Created tests/feature/api/tokens.test.ts
Created tests/feature/api/user.test.ts
Mounted routes/api.ts under /api in bootstrap/app.ts
$ npx mimar migrate
```

| File | What it holds |
| --- | --- |
| `app/models/api-token.ts` | `ApiToken`. `issue(user, name)` makes a token; `findByPlainToken(token)` finds a genuine one, with its user |
| `app/http/middleware/api-token.ts` | `apiToken`, which signs in the user whose token the request carries |
| `app/http/handlers/api/tokens.ts` | `store` takes an email, a password and a device name and answers with a new token; with [two-factor authentication](#tokens-and-two-factor-authentication), a code too. `destroy` revokes the token in use |
| `app/http/handlers/api/user.ts` | `show`: the token's user |
| `routes/api.ts` | `POST /api/tokens`; then, behind `apiToken` and `authenticate()`, `GET /api/user` and `DELETE /api/tokens/current` |
| `tests/feature/api/` | The tests of those routes. They are written when the application has `tests/setup.ts` and a `users` factory |

It needs `app/models/user.ts`. If `bootstrap/app.ts` no longer reads as a new application has it, the command does not edit it. It prints the two lines to add instead: the import and `routing.web(web).api(api)`. Run a second time, it refuses. `--force` replaces the files and keeps the migration.

<!-- setup
import { authenticate } from 'mimarjs/auth'
import type { Middleware } from 'mimarjs/http'
import type { Router } from 'mimarjs/routing'
import * as tokens from 'app/http/handlers/api/tokens'
import * as user from 'app/http/handlers/api/user'
declare const apiToken: Middleware
-->
```ts
export default (route: Router) => {
    route.post('/tokens', tokens.store)

    route.group({ middleware: [apiToken, authenticate()] }, (route) => {
        route.get('/user', user.show)
        route.delete('/tokens/current', tokens.destroy)
    })
}
```

A client posts `{ "email", "password", "deviceName" }` to `/api/tokens`. It gets back `201 { "data": { "token": "…" } }` and sends that token with each request as `Authorization: Bearer …`. A token is `prefix.secret`, and the server never stores it. The `api_tokens` table keeps the prefix, which finds the row, and the SHA-256 of the whole token, which checks it.

The handler allows five wrong passwords a minute for one address from one IP. It checks the password with `auth.validate()`, so an unknown address, a wrong password and an account without a usable password take the same time and get the same answer. Tokens do not expire, and changing a password does not revoke them. To revoke them too, delete the user's tokens where the password changes: `await ApiToken.query().where('userId', user.id).delete()`. A missing, wrong or revoked token is a 401, the same as no token. Routes under `/api` answer JSON.

`authVia(resolve)` is what `apiToken` is made of. It signs in whoever a request's token names, for that one request. You give it a function that finds the user, or returns `null`, and put it in front of `authenticate()`.

### Tokens and two-factor authentication

A token is a sign-in that lasts, so where users have [two-factor authentication](#two-factor-authentication), getting one takes both factors. When `app/models/user.ts` has the starter kits' columns (`twoFactorSecret`, `twoFactorRecoveryCodes` and `twoFactorConfirmedAt`), `install:api` writes a `store` that asks for the second one, and its tests, and says so:

```
$ npx mimar install:api
…
Users with two-factor authentication on (app/models/user.ts) send a code from their authenticator app, or a recoveryCode, as well.
Next: npx mimar migrate. …
```

A user who has not turned it on gets a token for the password, as before. For one who has, the password alone gets a 422 on `code`. The client asks for a code from the app and posts again with it:

```
POST /api/tokens  { "email": "ada@example.com", "password": "…", "deviceName": "Ada's phone" }
422  { "message": "…", "errors": { "code": ["Two-factor authentication is on for this account: send a code from the authenticator app, or a recovery code."] } }

POST /api/tokens  { "email": "ada@example.com", "password": "…", "deviceName": "Ada's phone", "code": "123456" }
201  { "data": { "token": "…" } }
```

- **The password comes first.** A wrong one gets the usual answer, and the code sent with it is not looked at, so it is not used up.
- **`code`** is checked with `twoFactor.verify()`, so one code gets one token. **`recoveryCode`**, in its place, is checked with `twoFactor.redeemRecoveryCode()` and used up.
- **Five wrong codes a minute for the user**, from any address, so more addresses give no more guesses. The count is kept under `two-factor:{id}`, the key the kits' challenge page uses, so the page and the API share it. The five wrong passwords a minute for an address from one IP still apply.

A request made with the token asks for neither factor: the token stands for both until it is revoked. Turning two-factor authentication on does not revoke the tokens issued before. To have it do so, delete them where the settings page confirms the code: `await ApiToken.query().where('userId', user.id).delete()`.

The command looks at the model when it runs. An application that ran `install:api` before it had the columns, or names them otherwise, keeps a `store` that takes the password alone. `npx mimar install:api --force` writes the new one, but it replaces every token file, so bring your changes across. Or add the check to `store` yourself, after `auth.validate()`, with `code` and `recoveryCode` (`v.string().max(16)` and `v.string().max(64)`) in its input:

<!-- setup
import { twoFactor } from 'mimarjs/auth'
import { rateLimit } from 'mimarjs/http'
import { ValidationError } from 'mimarjs/validation'
declare const user: {
    id: number
    twoFactorSecret: string | null
    twoFactorRecoveryCodes: string[] | null
    twoFactorConfirmedAt: Temporal.Instant | null
    update(values: object): Promise<unknown>
}
declare const form: { code?: string | undefined; recoveryCode?: string | undefined }
async function main() {
/* sample */
}
void main
-->
```ts
if (user.twoFactorConfirmedAt !== null) {
    if (!form.code && !form.recoveryCode) {
        throw ValidationError.withMessages({
            code: 'Two-factor authentication is on for this account: send a code from the authenticator app, or a recovery code.',
        })
    }
    const field = form.recoveryCode ? 'recoveryCode' : 'code'
    const codeKey = `two-factor:${user.id}`
    const codeAttempt = await rateLimit.hit(codeKey, { perMinute: 5 })
    if (!codeAttempt.allowed) {
        throw ValidationError.withMessages({ [field]: `Too many attempts. Try again in ${codeAttempt.retryAfter} seconds.` })
    }
    if (form.recoveryCode) {
        const left = twoFactor.redeemRecoveryCode(user.twoFactorRecoveryCodes ?? [], form.recoveryCode)
        if (left === null) throw ValidationError.withMessages({ recoveryCode: 'The recovery code is invalid.' })
        await user.update({ twoFactorRecoveryCodes: left })
    } else if (user.twoFactorSecret === null || !(await twoFactor.verify(user.twoFactorSecret, form.code ?? ''))) {
        throw ValidationError.withMessages({ code: 'The code is invalid.' })
    }
    await rateLimit.clear(codeKey)
}
```

### Limiting what a token may do

To give a token abilities, add `table.json('abilities')` to the table in a new migration. Then give the model the column, an `abilities` argument for `issue()` and a `can()` method:

```ts
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { belongsTo, column, Model } from 'mimarjs/model'
import { User } from 'app/models/user'

function digest(text: string): string {
    return createHash('sha256').update(text).digest('hex')
}

export class ApiToken extends Model('api_tokens', {
    id: column.id(),
    userId: column.foreignId(),
    name: column.string(),
    prefix: column.string(),
    hash: column.string().hidden(),
    abilities: column.json<string[]>(),
    lastUsedAt: column.timestamp().nullable(),
    ...column.timestamps(),
}) {
    override relations() {
        return { user: belongsTo(() => User, { foreignKey: 'userId' }) }
    }

    /** A new token for `user`, which may do `abilities` (`*`: anything): the row, and the token itself, shown once. */
    static async issue(user: User, name: string, abilities: string[] = ['*']): Promise<{ token: ApiToken; plain: string }> {
        const prefix = randomBytes(6).toString('hex')
        const plain = `${prefix}.${randomBytes(32).toString('base64url')}`
        const token = await ApiToken.create({ userId: user.id, name, prefix, hash: digest(plain), abilities })
        return { token, plain }
    }

    /** The token, with its user, or null for an unknown or altered one. */
    static async findByPlainToken(plain: string) {
        const prefix = plain.split('.')[0] ?? ''
        if (!/^[0-9a-f]{12}$/.test(prefix)) return null
        const token = await ApiToken.query().with('user').where('prefix', prefix).first()
        if (token === null) return null
        return timingSafeEqual(Buffer.from(token.hash), Buffer.from(digest(plain))) ? token : null
    }

    can(ability: string): boolean {
        return this.abilities.includes('*') || this.abilities.includes(ability)
    }
}
```

The middleware becomes a function of the ability a route needs:

```ts
import { now } from 'mimarjs'
import { authVia } from 'mimarjs/auth'
import { ApiToken } from 'app/models/api-token'

/** Signs in the token's user, for this request alone; with an ability, only when the token may do it. */
export function apiToken(ability?: string) {
    return authVia(async function apiToken(request) {
        const plain = request.bearerToken()
        const token = plain === null ? null : await ApiToken.findByPlainToken(plain)
        if (token === null || (ability !== undefined && !token.can(ability))) return null
        await token.update({ lastUsedAt: now() })
        return token.user
    })
}
```

In `routes/api.ts`, `apiToken` becomes `apiToken()`, or `apiToken('posts:write')` on the routes that need an ability:

```ts
import { authenticate } from 'mimarjs/auth'
import { json } from 'mimarjs/http'
import type { Router } from 'mimarjs/routing'
import { apiToken } from 'app/http/middleware/api-token'

export default (route: Router) => {
    route.group({ middleware: [apiToken(), authenticate()] }, (group) => {
        group.get('/user', () => json({ ok: true }))
    })
    route.group({ middleware: [apiToken('posts:write'), authenticate()] }, (group) => {
        group.post('/posts', () => json({ ok: true }))
    })
}
```

A token without the route's ability is a 401, because it signs no one in there.

### Tokens made in the browser

Users of the web application can make tokens in a settings page too. The page calls `ApiToken.issue(auth.userOrFail(), form.name)` and flashes `plain` to the next page, which shows it once. The page lists the user's tokens by name, prefix and last use. To revoke a token, delete its row. Look it up through the user's own tokens, so that another user's token is a 404:

<!-- setup
import { auth } from 'mimarjs/auth'
import type { HttpRequest } from 'mimarjs/http'
import { ApiToken } from 'app/models/api-token'
async function destroy(request: HttpRequest<{ token: string }>) {
/* sample */
}
void destroy
-->
```ts
const token = await ApiToken.query().where('userId', auth.userOrFail().id).fromRoute(request, 'token')
await token.delete()
```

The [blog example](https://github.com/mimarjs/examples/tree/main/blog) has the whole flow, with its tests.

## Testing

<!-- setup
import { Password } from 'mimarjs/hash'
import { users } from 'app/database/factories/user'
import { test } from 'app/tests/setup'
-->
```ts
test('a signed-in user sees the dashboard', async (app) => {
    const user = await app.create(users)
    ;(await app.actingAs(user).get('/dashboard')).assertOk()
    ;(await app.get('/dashboard')).assertRedirect('/login')
})

test('signing in', async (app) => {
    const user = await app.create(users, { password: new Password('secret-words') })
    ;(await app.post('/login', { form: { email: user.email, password: 'secret-words' } })).assertRedirect('/dashboard')
    await app.assertAuthenticated(user)
    await app.post('/logout')
    await app.assertGuest()
})
```

`app.actingAs(user)` signs in every request of that client without touching the session, which is the quick way to test a page that needs a user. To test the sign-in itself, post the form: the client keeps the cookies, as a browser does. Set `HASH_COST: 'low'` in the tests' environment. Hashing at the production cost makes every user the factories create take a noticeable fraction of a second. For each route, test the four cases of the endpoint checklist in [Testing](testing.md):

1. A guest is sent to sign in.
2. A user who may not gets 403 or 404.
3. Invalid input is refused.
4. The work is done.

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `AUTH_REMEMBER_LIFETIME` | `400 days` | How long a "remember me" cookie lasts |
| `AUTH_RESET_EXPIRES` | `60 minutes` | How long a [password reset](passwords.md) link works |
| `AUTH_VERIFY_EXPIRES` | `60 minutes` | How long a [verification](verification.md) link works |
| `AUTH_PASSWORD_TIMEOUT` | `3 hours` | How long a password confirmation lasts: `confirmPassword()` asks again after it |
| `HASH_COST` | `standard` | How hard passwords are to crack, and how long hashing takes: see [Hashing](hashing.md) |

## Reference

| Function | Does |
| --- | --- |
| `withAuth((auth) => …)` | `auth.session(User, { username })`, `auth.pages({ login, home, verificationNotice, confirmPassword })`, `auth.mail({ reset, verify })` |
| `auth.attempt(credentials, { remember })` | Signs in when the password matches; validation error otherwise |
| `auth.login(user, { remember })` | Signs `user` in |
| `auth.validate(credentials)` | The user when the password matches, else `null`; signs nobody in |
| `auth.logout()` | Signs out, with a new session |
| `auth.redirectIntended(handler, params?)` | A redirect to the page the user asked for, else to `handler` |
| `auth.updatePassword(user, password)` | Saves a new password; other devices are signed out |
| `auth.logoutOtherDevices(password)` | Signs out every other device of the current user |
| `auth.actingAs(user, work)` | Runs `work` as `user`, outside a request |
| `auth.confirmPassword(password)` | Checks the signed-in user's password again and records the time; validation error on `password` otherwise |
| `authenticate()`, `guest()`, `verified()` | Route middleware |
| `confirmPassword()` | Middleware: the `confirmPassword` page, or 423, unless the password was confirmed within `AUTH_PASSWORD_TIMEOUT` |
| `twoFactor.generateSecret()`, `.url()`, `.qrCode()`, `.verify()`, `.recoveryCodes()`, `.redeemRecoveryCode()`, `.code()` | [Two-factor authentication](#two-factor-authentication) |
| `authVia(resolve)` | Middleware that signs in the user a request's token names |
| `AuthenticationError` | 401, or the login page for a browser |
| `startAuth()` | Middleware that reads the signed-in user from the session, else from the "remember me" cookie. The `web` group has it once `auth.session()` is set up; an application rarely adds it itself |

From `mimarjs/auth`, the types:

| Type | Describes |
| --- | --- |
| `AuthUser` | The type of the signed-in user: your model, as `interface Register { user: User }` declares it |
| `Credentials` | What `auth.attempt()` and `auth.validate()` take: the username column (`email`), any other conditions, and a `Password` |
| `AuthResolver` | The function `authVia()` takes: it finds the user a request's token names, or returns `null` |
| `Authenticatable` | What a model needs to sign in: an `id` and a `password` column, which may be nullable |
| `AuthSetup` | The `auth` argument of `withAuth((auth) => …)`: `session()`, `pages()` and `mail()` |
| `AuthPages` | The handlers `auth.pages()` names: `login`, `home` and, optionally, `verificationNotice` and `confirmPassword` |
| `TwoFactorUrlOptions` | What `twoFactor.url()` takes: the `issuer` (the application's name), the `account` (the user's email) and the `secret` |
| `AuthMailables` | What `auth.mail()` takes: `reset` and `verify`, each an optional mailable |
| `AuthMailable` | A mailable that can stand in for one of the auth mails: what `defineMail()` returns, taking that mail's data |
| `ResetPasswordMailData` | The data of the [password reset](passwords.md#the-mail) mail: `url`, `token`, `email`, `name`, `minutes` |
| `VerifyEmailMailData` | The data of the [verification](verification.md#the-mail) mail: `url`, `email`, `name`, `minutes` |
| `SessionGuard` | The guard `auth.session()` builds: the model, its key, the username column, and whether it has `rememberToken` and `emailVerifiedAt` |
| `AuthMailer` | The function that sends an auth mail. For the framework's own wiring; an application does not call it |

`AuthManager`, `AuthManagerOptions` and `AuthRegistry` are the framework's own machinery. `AuthManager` is the service in the container that keeps the guard, the pages and the reset tokens, and `AuthRegistry` is what `withAuth()` fills in. An application does not use them; they are exported for the framework and for tests.

## Coming from Laravel

| Laravel | Mimar |
| --- | --- |
| `config/auth.php`, guards and providers | `withAuth((auth) => auth.session(User))` |
| `Auth::attempt($credentials, $remember)` | `auth.attempt(credentials, { remember })` |
| `Auth::user()`, `Auth::id()`, `Auth::check()` | `auth.user()`, `auth.id()`, `auth.check()` |
| `Auth::logout()` with `$request->session()->invalidate()` | `auth.logout()`, which does both |
| `redirect()->intended(route('dashboard'))` | `auth.redirectIntended(dashboard.show)` |
| `Auth::logoutOtherDevices($password)` | `auth.logoutOtherDevices(password)` |
| `Auth::validate($credentials)` | `auth.validate(credentials)`, which returns the user or `null` |
| `middleware('auth')`, `guest`, `verified` | `authenticate()`, `guest()`, `verified()` |
| `middleware('password.confirm')`, `$request->session()->passwordConfirmed()` | `confirmPassword()`, `auth.confirmPassword(password)` |
| Fortify's two-factor authentication | `twoFactor` and the starter kits' two-factor option |
| `php artisan install:api`, Sanctum personal access tokens | `npx mimar install:api`, which writes the token code into the application |
| Breeze's controllers | Your handlers, as in the [blog example](https://github.com/mimarjs/examples/tree/main/blog) |

The `password()` column replaces the `hashed` cast. `v.password()` replaces the `Password` rule and the `password` field, and it hands your handler a value that cannot be logged.

## What it does not do

- **No sign-in pages are generated.** The base application has none, and `authenticate()` answers 401 there until you add them. The [React starter kit](starter-kits.md#the-react-starter-kit) has them; otherwise you write them, as above. `install:api` writes the API's routes.
- **There is one session guard.** Named guards and several user tables are not supported. An API authenticates through `authVia()`, alongside the session.
- **No token package.** `install:api` writes the token code into your application, and you maintain it from there.
- **Not yet available:** auth events. Sign-in with GitHub, Google and other providers is [social login](socialite.md).
- **Two-factor authentication is by authenticator app only.** There are no codes by SMS or email, no passkeys and no WebAuthn.
