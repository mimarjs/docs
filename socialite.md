# Social login

Users can sign in with an account they already have at GitHub, Google, Microsoft, Facebook, X, LinkedIn, GitLab, Bitbucket or Slack. `socialite.driver('github').redirect()` sends the browser to the provider. When the user approves, the provider sends them back to your callback route, where `socialite.driver('github').user()` checks the answer and returns who the user is. Your handler then finds or creates the user and signs them in with [`auth.login()`](authentication.md).

Other providers are added in a few lines: any OpenID Connect provider from its issuer, and any OAuth 2.0 provider from its URLs.

## Setting up a provider

Register an application with the provider, and give it your callback URL: `https://your-app.example/auth/github/callback`. The provider gives you a client ID and a client secret. Put them in `.env`:

```
GITHUB_CLIENT_ID=Iv1.8a61f9b3a7aba766
GITHUB_CLIENT_SECRET=1f4d3c…
```

| Provider | Variables | Register at |
| --- | --- | --- |
| `github` | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | GitHub: Settings, Developer settings, OAuth Apps |
| `google` | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google Cloud console: APIs & Services, Credentials |
| `microsoft` | `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, `MICROSOFT_TENANT` | Microsoft Entra admin center: App registrations |
| `facebook` | `FACEBOOK_CLIENT_ID`, `FACEBOOK_CLIENT_SECRET` | Meta for Developers: My Apps, with the Facebook Login product (the app ID and app secret) |
| `x` | `X_CLIENT_ID`, `X_CLIENT_SECRET` | X Developer Portal: your app's User authentication settings, as a Web App (the OAuth 2.0 client ID and secret) |
| `linkedin-openid` | `LINKEDIN_OPENID_CLIENT_ID`, `LINKEDIN_OPENID_CLIENT_SECRET` | LinkedIn Developers: My apps, with the Sign In with LinkedIn using OpenID Connect product |
| `gitlab` | `GITLAB_CLIENT_ID`, `GITLAB_CLIENT_SECRET`, `GITLAB_HOST` | GitLab: User settings, Applications, with the `openid`, `profile` and `email` scopes |
| `bitbucket` | `BITBUCKET_CLIENT_ID`, `BITBUCKET_CLIENT_SECRET` | Bitbucket: Workspace settings, OAuth consumers, with the Account: Email permission (the key and secret) |
| `slack-openid` | `SLACK_OPENID_CLIENT_ID`, `SLACK_OPENID_CLIENT_SECRET` | Slack API: Your Apps, with the `openid`, `profile` and `email` user scopes |

A provider without a client ID is not set up. Its routes answer 404, and the log says which variables to set.

The callback URL is `/auth/<provider>/callback` on the site the sign-in started from. To use another path, set `GITHUB_REDIRECT_URI=/login/github/callback` (each provider has its own `_REDIRECT_URI`). A full URL is allowed if it is on the site or on `APP_URL`'s host. A callback on another site is refused before the user leaves, so a provider never sends a sign-in's code elsewhere.

## The user model

A user who signs up with GitHub has no password, and the model needs to know which account at which provider is theirs. Make `password` nullable and add two columns:

<!-- setup
import { column, Model } from 'mimarjs/model'
-->
```ts
export class User extends Model('users', {
    id: column.id(),
    name: column.string(),
    email: column.string(),
    emailVerifiedAt: column.timestamp().nullable(),
    password: column.password().nullable(),
    rememberToken: column.string().nullable().hidden(),
    provider: column.string().nullable(),
    providerId: column.string().nullable(),
    ...column.timestamps(),
}) {}
```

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
    table.string('password').nullable()
    table.rememberToken()
    table.string('provider').nullable()
    table.string('provider_id').nullable()
    table.unique(['provider', 'provider_id'])
    table.timestamps()
})
```

A user without a password cannot sign in with one. `auth.attempt()` fails for them as for a wrong password, in the same time and with the same message. They can [reset](passwords.md) their way to a password, and setting one signs out their other sessions as any password change does.

## Routes and handlers

```ts
import { auth } from 'mimarjs/auth'
import { type HttpRequest, redirect } from 'mimarjs/http'
import { AccessDeniedError, type SocialUser, socialite } from 'mimarjs/socialite'
import { User } from 'app/models/user'
import * as dashboard from 'app/http/handlers/dashboard'

/** Sends the user to the provider. */
export function create(request: HttpRequest<{ provider: string }>) {
    return socialite.driver(request.param('provider')).redirect()
}

/** Where the provider sends the user back. */
export async function store(request: HttpRequest<{ provider: string }>) {
    const provider = request.param('provider')
    let account: SocialUser
    try {
        account = await socialite.driver(provider).user()
    } catch (error) {
        if (error instanceof AccessDeniedError) return redirect('/login').with('status', 'The sign-in was cancelled.')
        throw error
    }
    const user = (await User.query().where('provider', provider).where('providerId', account.id).first()) ?? (await signUp(provider, account))
    if (user === null) {
        return redirect('/login').with('status', 'Your account there has no verified email address. Sign up with your email instead.')
    }
    await auth.login(user, { remember: true })
    return auth.redirectIntended(dashboard.show)
}

/** The user with the account's verified address, linked to it; or a new user. */
async function signUp(provider: string, account: SocialUser): Promise<User | null> {
    const email = account.verifiedEmail()
    if (email === null) return null
    const existing = await User.query().where('email', email).first()
    if (existing !== null) {
        if (existing.provider === null) await existing.update({ provider, providerId: account.id })
        return existing
    }
    return User.create({
        name: account.name ?? account.nickname ?? email,
        email,
        emailVerifiedAt: Temporal.Now.instant(),
        password: null,
        provider,
        providerId: account.id,
    })
}
```

<!-- setup
import { guest } from 'mimarjs/auth'
import type { Router } from 'mimarjs/routing'
import * as socialLogin from 'app/http/handlers/auth/social-login'
declare const route: Router
-->
```ts
route.group({ middleware: [guest()] }, (group) => {
    group.get('/auth/{provider}/redirect', socialLogin.create)
    group.get('/auth/{provider}/callback', socialLogin.store)
})
```

Put the routes in `routes/web.ts`: the sign-in keeps its state in the session. A sign-in link is a plain link to `/auth/github/redirect`. With [Inertia](inertia.md), `redirect()` answers an Inertia visit with a 409 that sends the whole window to the provider, so a `<Link>` works too.

Link an existing user only by `verifiedEmail()`. `email` is whatever address the account shows, and anyone can type someone else's address into a new GitHub or Microsoft account. `verifiedEmail()` is that address only when the provider says the user proved they own it, and `null` otherwise.

## What the callback checks

`user()` throws unless every check passes:

- **The state.** `redirect()` puts a random state in the session and in the authorization URL. The callback must bring back the same one, and it is used once. A sign-in started in another browser, a replayed callback, or a forged one is an `InvalidStateError`, 403: "This sign-in has expired or was started elsewhere. Please try again." Starting a new sign-in with the same provider replaces the old one.
- **PKCE.** The token exchange sends the verifier of the challenge `redirect()` sent, so a code stolen from the callback URL is worthless in another sign-in. Facebook, LinkedIn and Bitbucket are the exceptions: they document no PKCE for their sign-in (Meta only for an OpenID Connect flow it marks as still in testing), so theirs relies on the state alone.
- **The redirect URI.** The exchange sends the callback URL that `redirect()` used, which the provider compares with the one it approved.
- **The ID token,** for OpenID Connect providers (Google, Microsoft, GitLab, Slack, and those added with `socialite.oidc()`): its issuer, its audience (your client ID, and its `azp` when it has one), its expiry, with a minute's leeway, the nonce `redirect()` sent, and a subject. The token comes straight from the provider's token endpoint over TLS, so, as OpenID Connect allows, its signature is not checked.
- **The size and time of the provider's answers.** Each answer may be at most 1 MB, and each request takes at most 15 seconds.

A user who declines at the provider comes back with an error, and `user()` throws `AccessDeniedError`, 403: "The sign-in was cancelled." The state is checked first, so a decline that belongs to another sign-in is an invalid state. Any other failure is a `ProviderError`, 502, whose message says what the provider did. It is reported, and in production the user sees "Server Error".

## The user

| Property | Is |
| --- | --- |
| `id` | The user's ID at the provider, as a string |
| `nickname` | The username at GitHub, X, GitLab and Bitbucket; `null` for the other built-in providers |
| `name` | The display name, or `null` |
| `email` | The address the provider shows, verified or not, or `null` |
| `verifiedEmail()` | `email` when the provider verified it, else `null` |
| `avatar` | A picture URL, or `null` |
| `token`, `refreshToken`, `expiresIn` | The access token, the refresh token and its lifetime in seconds |
| `approvedScopes` | The scopes the user granted |
| `raw` | The provider's own fields |
| `provider` | The provider's name |

The user is frozen. Its JSON leaves out the tokens, so logging it or returning it from a handler does not leak them.

GitHub's address comes from its emails API: the primary address, verified when GitHub says so. Google's is verified when its `email_verified` claim is true. Microsoft verifies the addresses of personal accounts. A work or school account's address is verified only when the token has the `xms_edov` claim, which an Entra administrator adds as an optional claim.

Facebook's Graph API does not say whether it verified the address, so a Facebook user's `verifiedEmail()` is always `null`, and the handler above turns away a new Facebook user. To accept them, either let a signed-in user connect Facebook from their settings page, which links the account to that user, or ask the new user for an address and [verify it](verification.md) before you create the account. The user comes from Graph API v27.0. Its reads carry an `appsecret_proof`, so the app setting "Require App Secret" can stay on.

X gives an address only with the `users.email` scope, which the app must be allowed in its X settings; it is X's confirmed address, so it is verified. LinkedIn, GitLab and Slack verify the address when their `email_verified` claim is true. Bitbucket's is the primary address from its emails API, verified when Bitbucket says it is confirmed.

## Scopes and parameters

<!-- setup
import { socialite } from 'mimarjs/socialite'
async function main() {
/* sample */
}
void main
-->
```ts
socialite.driver('github').scopes(['read:org']).redirect()          // user:email and read:org
socialite.driver('github').setScopes(['read:user']).redirect()      // only read:user
socialite.driver('google').with({ prompt: 'select_account' }).redirect()
socialite.driver('github').redirectUrl('/settings/github/callback').redirect()
```

Each call returns a new driver, so a configured one can be kept in a variable. `with()` cannot set the parameters the sign-in sets itself (`state`, `redirect_uri`, `scope`, `nonce` and the others): it says to use `scopes()` or `redirectUrl()` instead.

`stateless()` keeps nothing in the session: no state, no PKCE, no nonce. Use it only on a route without a session, such as an API route that a mobile application's web view opens, and only where the callback protects itself in another way. The ID token is still checked. A sign-in that keeps state on a route without a session is refused with a message that says so.

The default scopes are `user:email` for GitHub, `email` for Facebook and Bitbucket, `users.read tweet.read` for X, and `openid profile email` for the others. X requires PKCE, so it cannot be used `stateless()`.

## Configuration

Each provider is in the framework's `services` section, read from the variables above. To change it in code, edit `config/services.ts`, which sets every provider from its variables and keeps your own settings below it:

```ts
import { defineConfig } from 'mimarjs'

export default defineConfig('services', (services, env) => {
    services.github.redirect = '/login/github/callback'
    services.discord = {
        clientId: env.string('DISCORD_CLIENT_ID') || null,
        clientSecret: env.string('DISCORD_CLIENT_SECRET') || null,
        redirect: null,
    }
})
```

| Variable | Default | Meaning |
| --- | --- | --- |
| `<PROVIDER>_CLIENT_ID` | none | The client ID; without it the provider is not set up |
| `<PROVIDER>_CLIENT_SECRET` | none | The client secret |
| `<PROVIDER>_REDIRECT_URI` | `/auth/<provider>/callback` | The callback: a path, or a URL on the site |
| `MICROSOFT_TENANT` | `common` | `common`, `organizations`, `consumers`, or your tenant's ID or domain |
| `GITLAB_HOST` | `https://gitlab.com` | A self-managed GitLab instance: `https://gitlab.example.com` |

With `MICROSOFT_TENANT` set to a tenant ID, tokens from any other tenant are refused.

## Adding a provider

A provider is added in a [service provider](providers.md), under the name its routes use. An OpenID Connect provider needs its issuer, and reads the rest from the issuer's discovery document:

```ts
import { defineProvider } from 'mimarjs'
import { socialite } from 'mimarjs/socialite'

export default defineProvider({
    name: 'keycloak-login',
    register(app) {
        app.socialite().extend('keycloak', () =>
            socialite.oidc({ issuer: 'https://sso.example.com/realms/main', label: 'Keycloak' }),
        )
    },
})
```

The issuer must be written exactly as the provider writes it, since the discovery document must name the same one. The discovery document is read on the first sign-in and again after an hour.

An OAuth 2.0 provider that is not OpenID Connect needs its URLs and a function that reads the user with the access token:

```ts
import { defineProvider } from 'mimarjs'
import { http } from 'mimarjs/http-client'
import { socialite } from 'mimarjs/socialite'

interface DiscordUser {
    id: string
    username: string
    global_name: string | null
    email: string | null
    verified: boolean
}

export default defineProvider({
    name: 'discord-login',
    register(app) {
        app.socialite().extend('discord', () =>
            socialite.oauth2({
                label: 'Discord',
                authorizeUrl: 'https://discord.com/oauth2/authorize',
                tokenUrl: 'https://discord.com/api/oauth2/token',
                scopes: ['identify', 'email'],
                user: async (token) => {
                    const user = await (await http.withToken(token).get('https://discord.com/api/users/@me')).json<DiscordUser>()
                    return { id: user.id, nickname: user.username, name: user.global_name, email: user.email, emailVerified: user.verified }
                },
            }),
        )
    },
})
```

Set `emailVerified` only from a field in which the provider says the user owns the address. A provider that refuses PKCE takes `pkce: false`: the state still ties the callback to the browser, but a code stolen from a callback URL could then be used in another sign-in. A provider whose token endpoint takes the client in an `Authorization: Basic` header, as X's and Bitbucket's do, takes `basicAuth: true`. Its client is `services.discord`, which you add in `config/services.ts` as above. A [package](packages.md) adds providers the same way, from its own service provider.

The factory you pass to `extend()` receives `{ name, config }`: the name the provider is registered under, and its client from `config/services.ts` (`null` when there is none). A factory registered under a built-in provider's name replaces that provider, for a different scope list or a self-hosted variant.

`socialite.oidc(options)` takes:

| Option | Meaning |
| --- | --- |
| `issuer` | The issuer, exactly as the provider writes it. Required |
| `scopes` | Scopes asked for on every sign-in. Default `openid`, `profile` and `email` |
| `label` | The provider's name in messages. Default: the name it is registered under |

`socialite.oauth2(options)` takes:

| Option | Meaning |
| --- | --- |
| `authorizeUrl` | Where the user approves the application. It may carry query parameters of its own. Required |
| `tokenUrl` | Where the callback's code is traded for tokens. Required |
| `user` | Reads the user from the provider's API with the access token, and returns the `SocialUserData`: `id`, and optionally `nickname`, `name`, `email`, `emailVerified`, `avatar` and `raw`. Required |
| `scopes` | Scopes asked for on every sign-in. Default none |
| `label` | The provider's name in messages |
| `pkce` | `false` for a provider that refuses PKCE. Default `true` |
| `basicAuth` | `true` when the token endpoint takes the client in an `Authorization: Basic` header. Default `false` |

Both return a `SocialiteProvider`, which is what the factory returns. The state, PKCE and nonce checks belong to the framework, whatever the provider does.

## Testing

`socialite.fake()` skips the provider. `redirect()` goes to `https://socialite.fake/<provider>/authorize`, and `user()` returns the user you give, without a state to check:

<!-- setup
import { AccessDeniedError, socialite } from 'mimarjs/socialite'
import { test } from 'app/tests/setup'
-->
```ts
test('a new GitHub user is signed up and signed in', async (app) => {
    socialite.fake('github', { id: 583231, name: 'Ada', email: 'ada@example.com', emailVerified: true })
    ;(await app.get('/auth/github/redirect')).assertRedirect('https://socialite.fake/github/authorize')
    ;(await app.get('/auth/github/callback')).assertRedirect('/dashboard')
    await app.assertAuthenticated()
    await app.assertDatabaseHas('users', { email: 'ada@example.com', provider: 'github', provider_id: '583231' })
})

test('a declined sign-in goes back to the login page', async (app) => {
    socialite.fake('github', new AccessDeniedError('github'))
    ;(await app.get('/auth/github/callback')).assertRedirect('/login')
})
```

A faked provider needs no client ID. Faked users have the token `fake-token` unless you give one. The user you pass to `fake()` is the same fields as `SocialUserData`, plus the tokens when a test needs them: `token`, `refreshToken`, `expiresIn` and `approvedScopes`.

## Reference

| Function | Does |
| --- | --- |
| `socialite.driver(name)` | A provider's sign-in (`github`, `google`, `microsoft`, `facebook`, or one you add); an unknown or unconfigured provider is a 404 |
| `.redirect()` | The redirect to the provider |
| `.user()` | Checks the callback and returns the `SocialUser` |
| `.scopes(scopes)`, `.setScopes(scopes)` | Adds scopes, or replaces them |
| `.with(parameters)` | Adds parameters to the authorization URL |
| `.redirectUrl(url)` | The callback URL for this sign-in |
| `.stateless()` | Keeps nothing in the session |
| `socialite.fake(name, user or error)` | In tests: skips the provider |
| `socialite.oidc(options)`, `socialite.oauth2(options)` | A provider, for `app.socialite().extend(name, factory)` |
| `SocialUser` | What `user()` returns, as in [The user](#the-user) |
| `SocialiteDriver` | What `socialite.driver(name)` returns: one provider's sign-in, with the methods above |
| `SocialiteProvider` | A provider as `socialite.oidc()` and `socialite.oauth2()` make it |
| `SocialiteManager` | The framework's service behind `socialite`, which keeps the providers and the fakes. An application does not use it |
| `InvalidStateError`, `AccessDeniedError` | 403 for a callback that is not this browser's sign-in, and for a declined one |
| `ProviderError` | 502 for a provider's answer that does not check out |

| Type | Describes |
| --- | --- |
| `SocialiteProviderName` | A provider's name: the nine built-in ones, or any string for a provider you added |
| `SocialiteProviderFactory` | The function `extend()` takes: it receives a `SocialiteProviderContext` and returns a `SocialiteProvider` |
| `SocialiteProviderContext` | What the factory receives: the provider's `name` and its `config` client |
| `OidcProviderOptions` | The options of `socialite.oidc()`, as in [Adding a provider](#adding-a-provider) |
| `OAuth2ProviderOptions` | The options of `socialite.oauth2()` |
| `SocialUserData` | What a provider says about a user: what the `user` function of `oauth2()` returns, and what `fake()` takes |
| `SocialToken` | The tokens of a sign-in: `token`, `refreshToken`, `expiresIn`, `approvedScopes` |
| `FakeSocialUser` | The user `fake()` takes: a `SocialUserData`, and optionally the tokens |
| `ResolvedProvider` | A provider ready for a sign-in, with its client. Used inside the framework; an application does not need it |
| `SocialiteManagerOptions` | What the framework builds `SocialiteManager` from: the added providers and the `services` section. An application does not need it |

## Coming from Laravel

| Laravel | Mimar |
| --- | --- |
| `Socialite::driver('github')->redirect()` | `socialite.driver('github').redirect()` |
| `Socialite::driver('github')->user()` | `await socialite.driver('github').user()` |
| `->scopes()`, `->setScopes()`, `->with()`, `->stateless()`, `->redirectUrl()` | The same methods |
| `config/services.php`, `'github' => [...]` | `GITHUB_CLIENT_ID` and the others, or `services.github` in `config/services.ts` |
| SocialiteProviders packages | `app.socialite().extend()` with `socialite.oidc()` or `socialite.oauth2()` |
| `$user->getId()`, `getEmail()`… | `user.id`, `user.email`… |

`user.id` is always a string, so it compares with a string column. `verifiedEmail()` has no Laravel counterpart: use it, not `email`, to link accounts. Mimar sends PKCE with every provider that documents it, checks OpenID Connect ID tokens and their nonce, and keeps the callback on your site. Laravel's providers are built in under the same names, and Microsoft too, where Laravel needs a community provider; `GITLAB_HOST` is Laravel's `host`. Laravel's older `linkedin` and `slack` drivers are not: LinkedIn and Slack replaced that sign-in with `linkedin-openid` and `slack-openid`, and Slack bot tokens are not a sign-in.

## What it does not do

- **No sign-in buttons are generated by the framework.** The starter kits' social login option (`--social`) has the routes, the handlers, the buttons and the rule for linking accounts ([starter kits](starter-kits.md#social-login)). Without it, add the handlers and routes above, and a link to `/auth/<provider>/redirect` on your login page.
- **No OAuth 1.0** providers, and no `userFromToken()` for a token a mobile application already has.
- **No token refresh.** The refresh token is on the user; refresh it with the [HTTP client](http-client.md) if you call the provider's API later.
- **No ID token signature check,** for the reason above. An ID token that reaches the application any other way must not be trusted.
