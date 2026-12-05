# Authentication

Users sign in with a session. You choose the guard once, in `bootstrap/app.ts`. From then on, every request in the `web` group knows who is signed in, and `auth.user()` answers in handlers, policies and views. The framework gives you the functions: sign in, sign out, change a password, [reset one](passwords.md), [verify an address](verification.md). It also gives you the middleware that guards routes. The pages, routes and forms are your own code, built with those functions. Nothing is generated or hidden.

```ts
import { Application } from 'mimar'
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
import { authenticate, guest } from 'mimar/auth'
import type { Router } from 'mimar/routing'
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

## The user model

<!-- snippet -->
```ts
import { column, Model } from 'mimar/model'

export class User extends Model('users', {
    id: column.id(),
    name: column.string(),
    email: column.string(),
    emailVerifiedAt: column.timestamp().nullable(),
    password: column.password(),
    rememberToken: column.string().nullable().hidden(),
    ...column.timestamps(),
}) {}

declare module 'mimar' {
    interface Register {
        user: User
    }
}
```

What `auth.session()` checks:

- **It needs** an `id`, an `email` and a `password()` column. Users sign in with another column when you name it: `auth.session(User, { username: 'login' })`.
- **`rememberToken` turns on "remember me".** A column without it is fine until you sign someone in with `remember`.
- **`emailVerifiedAt` turns on [verification](verification.md).**

The `Register` declaration types `auth.user()` as `User` everywhere, so handlers, policies and views agree on its shape.

The table, in a migration:

<!-- snippet -->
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
import { auth } from 'mimar/auth'
import { type HttpRequest, rateLimit } from 'mimar/http'
import { anyone, input, v, ValidationError } from 'mimar/validation'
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

**On success**, it signs the user in:

- **A new session id.** A session id planted before sign-in is worth nothing after it.
- **A rehash.** When `HASH_COST` changed since the password was stored, the password is hashed again with the new cost.
- **"Remember me".** With `remember: true`, it sets a long-lived encrypted cookie that signs the user in again when the session has ended.

`v.password()` gives a [`Password`](hashing.md), which cannot be logged by accident. Its `min(1)` replaces the eight-character minimum that a new password needs.

Throttling is not hidden in the framework. The handler counts the tries itself with [`rateLimit`](rate-limiting.md), so you can see and change the limit.

`auth.redirectIntended(handler)` sends the user back to the page they asked for before they were sent to sign in. With no such page, it uses the handler you name.

`auth.login(user)` signs in a user you have already checked, such as one who just registered:

```ts
import { auth, verification } from 'mimar/auth'
import { type HttpRequest, redirect } from 'mimar/http'
import { anyone, input, v } from 'mimar/validation'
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

Without `auth.pages`:

- `authenticate()` answers 401.
- `guest()` redirects to `/`.
- `verified()` answers 403.

## Changing a password

<!-- snippet -->
```ts
await auth.updatePassword(user, form.password)        // a Password: hashed, saved, other devices signed out
await auth.logoutOtherDevices(form.currentPassword)   // checks the password, then signs out every other device
```

The session keeps a short digest of the password hash. When the password changes, every other session and every "remember me" cookie stops working at its next request, while the browser that made the change stays signed in. `logoutOtherDevices()` throws a validation error on `password` when the password given is wrong.

## API tokens

`authVia(resolve)` signs in whoever a request's token names, for that one request. You give it a function that finds the user, or returns `null`. Put it in front of `authenticate()`:

```ts
import { authenticate } from 'mimar/auth'
import { json } from 'mimar/http'
import type { Router } from 'mimar/routing'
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

Mimar has no token product. A personal access token takes a table, a model and a middleware, written as application code you can read and change. Here is a complete version.

The table keeps a short prefix, which finds the row, and the SHA-256 of the whole token, which checks it. The token itself is never stored:

<!-- snippet -->
```ts
await schema.create('api_tokens', (table) => {
    table.id()
    table.foreignId('user_id').constrained().cascadeOnDelete()
    table.string('name', 80)
    table.string('prefix', 12).unique()
    table.string('hash', 64)
    table.json('abilities')
    table.timestamp('last_used_at').nullable()
    table.timestamps()
})
```

The model makes tokens and finds the user one belongs to:

```ts
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { now } from 'mimar'
import { belongsTo, column, Model } from 'mimar/model'
import { User } from 'app/models/user'

const digest = (text: string) => createHash('sha256').update(text).digest('hex')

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

    /** A new token: the row, and the token itself, which is shown to the user once. */
    static async issue(user: User, name: string, abilities: string[] = ['*']): Promise<{ token: ApiToken; plain: string }> {
        const prefix = randomBytes(6).toString('hex')
        const plain = `${prefix}.${randomBytes(32).toString('base64url')}`
        const token = await ApiToken.create({ userId: user.id, name, prefix, hash: digest(plain), abilities })
        return { token, plain }
    }

    /** The user a token belongs to, when it is genuine and may do `ability`. Records when it was used. */
    static async findUser(plain: string, ability?: string): Promise<User | null> {
        const prefix = plain.split('.')[0] ?? ''
        if (!/^[0-9a-f]{12}$/.test(prefix)) return null
        const token = await ApiToken.query().with('user').where('prefix', prefix).first()
        if (token === null || !timingSafeEqual(Buffer.from(token.hash), Buffer.from(digest(plain)))) return null
        if (ability !== undefined && !token.can(ability)) return null
        await token.update({ lastUsedAt: now() })
        return token.user
    }

    can(ability: string): boolean {
        return this.abilities.includes('*') || this.abilities.includes(ability)
    }
}
```

The middleware reads `Authorization: Bearer …`:

```ts
import { authVia } from 'mimar/auth'
import { ApiToken } from 'app/models/api-token'

/** Signs in the token's user, for this request alone; with an ability, only a token that may do it. */
export function apiToken(ability?: string) {
    return authVia(async function apiToken(request) {
        const token = request.bearerToken()
        return token === null ? null : ApiToken.findUser(token, ability)
    })
}
```

A settings page makes tokens with `ApiToken.issue(auth.userOrFail(), form.name)`. It shows `plain` once, flashed for the next page, and lists the user's tokens by name, prefix and last use. To revoke a token, delete its row. Look it up through the user's own tokens, so that another user's token is a 404:

<!-- snippet -->
```ts
const token = await ApiToken.query().where('userId', auth.userOrFail().id).fromRoute(request, 'token')
await token.delete()
```

A missing, wrong or revoked token is a 401, the same as no token. A token without the route's ability is a 401 as well, because it does not sign anyone in there. The [blog example](https://github.com/mimarjs/examples/tree/main/blog) has the whole flow, with its tests.

## Testing

<!-- snippet -->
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
| `HASH_COST` | `standard` | How hard passwords are to crack, and how long hashing takes: see [Hashing](hashing.md) |

## Reference

| Function | Does |
| --- | --- |
| `withAuth((auth) => …)` | `auth.session(User, { username })`, `auth.pages({ login, home, verificationNotice })`, `auth.mail({ reset, verify })` |
| `auth.attempt(credentials, { remember })` | Signs in when the password matches; validation error otherwise |
| `auth.login(user, { remember })` | Signs `user` in |
| `auth.logout()` | Signs out, with a new session |
| `auth.redirectIntended(handler, params?)` | A redirect to the page the user asked for, else to `handler` |
| `auth.updatePassword(user, password)` | Saves a new password; other devices are signed out |
| `auth.logoutOtherDevices(password)` | Signs out every other device of the current user |
| `auth.actingAs(user, work)` | Runs `work` as `user`, outside a request |
| `authenticate()`, `guest()`, `verified()` | Route middleware |
| `authVia(resolve)` | Middleware that signs in the user a request's token names |
| `AuthenticationError` | 401, or the login page for a browser |

## Coming from Laravel

| Laravel | Mimar |
| --- | --- |
| `config/auth.php`, guards and providers | `withAuth((auth) => auth.session(User))` |
| `Auth::attempt($credentials, $remember)` | `auth.attempt(credentials, { remember })` |
| `Auth::user()`, `Auth::id()`, `Auth::check()` | `auth.user()`, `auth.id()`, `auth.check()` |
| `Auth::logout()` with `$request->session()->invalidate()` | `auth.logout()`, which does both |
| `redirect()->intended(route('dashboard'))` | `auth.redirectIntended(dashboard.show)` |
| `Auth::logoutOtherDevices($password)` | `auth.logoutOtherDevices(password)` |
| `middleware('auth')`, `guest`, `verified` | `authenticate()`, `guest()`, `verified()` |
| Sanctum personal access tokens | The recipe above, with `authVia()` |
| Breeze's controllers | Your handlers, as in the [blog example](https://github.com/mimarjs/examples/tree/main/blog) |

The `password()` column replaces the `hashed` cast. `v.password()` replaces the `Password` rule and the `password` field, and it hands your handler a value that cannot be logged.

## What it does not do

- **No pages or routes are generated.** You write them, as above. The blog example has the whole set to copy.
- **There is one session guard.** Named guards and several user tables are not supported. An API authenticates through `authVia()`, alongside the session.
- **No token product.** API tokens are the recipe above.
- **Not yet available:** auth events, password confirmation, two-factor authentication, and sign-in with GitHub or Google.
