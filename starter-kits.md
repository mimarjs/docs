# Starter kits

A new application starts from the base application or from a starter kit. `npx create-mimar@latest my-app` asks which, as `laravel new` does:

| Choice | Repository | What you get |
| --- | --- | --- |
| None (the default) | [mimarjs/mimar](https://github.com/mimarjs/mimar) | The base application: Inertia, React, Vite and Tailwind CSS with a welcome page and an error page, and no sign-in |
| React | [mimarjs/react-starter-kit](https://github.com/mimarjs/react-starter-kit) | The base application plus registration, sign-in, email verification, password reset, a dashboard and settings |
| Vue | [mimarjs/vue-starter-kit](https://github.com/mimarjs/vue-starter-kit) | The React kit with its pages in Vue |
| Svelte | [mimarjs/svelte-starter-kit](https://github.com/mimarjs/svelte-starter-kit) | The React kit with its pages in Svelte |

`--starter none`, `react`, `vue` or `svelte` answers the question. Without a terminal, or with `--no-interaction`, the answer is `none`.

A kit is not a package. Its files are copied into your application, which owns them from then on: change the pages, the handlers and the tests as you like. Upgrading Mimar upgrades the `mimarjs` package, never the files a kit gave you. The [upgrade guide](upgrade.md) says when a change in a new release calls for one in them.

## The base application

The base application has the frontend set up and two pages, so the first page you add is the only thing to write:

- `resources/js/pages/Welcome.tsx`, rendered by `app/http/handlers/welcome.ts` on `/`;
- `resources/js/pages/Error.tsx`, the page every error renders outside debug mode (see [Inertia](inertia.md#error-pages));
- `app/http/middleware/handle-inertia-requests.ts`, which shares the application's name, the signed-in user and the flashed status with every page (see [Inertia](inertia.md#shared-props));
- Vite with React and Tailwind CSS 4 ([Vite](vite.md)), and [server-side rendering](inertia.md#server-side-rendering) of the pages;
- the `users` table, the `User` model and its factory, and session authentication of that model in `bootstrap/app.ts`, with no pages yet;
- `config/`, `.env.example`, a `Dockerfile` and `compose.yaml` (see [deployment](deployment.md));
- `AGENTS.md` and the agent skills in `.agents/skills/`, which point coding agents at the guides for the installed version;
- tests for the welcome page, the error page and the health route `/up`.

From there:

- `npx mimar install:api` adds an API with bearer tokens: `routes/api.ts` under `/api`, the `api_tokens` table and their tests (see [authentication](authentication.md#api-tokens)).
- Sign-in pages are yours to write ([authentication](authentication.md)), or start from a kit, which has them.

## The React starter kit

The React kit is the base application with these added:

| Pages | Routes | Handlers |
| --- | --- | --- |
| `Auth/Register`, `Auth/Login` | `/register`, `/login`, `DELETE /logout` | `app/http/handlers/auth/register.ts`, `auth/login.ts` |
| `Auth/ForgotPassword`, `Auth/ResetPassword` | `/forgot-password`, `/reset-password/{token}` | `auth/password.ts` |
| `Auth/VerifyEmail` | `/verify-email`, `/verify-email/{id}/{hash}` | `auth/verification.ts` |
| `Dashboard` | `/dashboard`, for users whose address is verified | `dashboard.ts` |
| `Settings/Profile`, `Settings/Password` | `/settings/profile`, `/settings/password` | `settings/profile.ts`, `settings/password.ts` |

With them come the layouts in `resources/js/layouts/` (one for signing in, one for the signed-in application, one for settings), the form components in `resources/js/components/`, the shared email input in `app/http/inputs/email.ts`, and a feature test for each flow in `tests/feature/`.

Some of its choices:

- **Sign-in is limited** as Laravel's is: five failed attempts a minute for one email address from one IP address, then the form says how long to wait. Sending a reset link, sending a verification link again and changing the password are limited to six a minute.
- **Settings need a signed-in user, not a verified one**, so someone who mistyped their address can correct it. Changing the address sends a new verification link. Only the dashboard, standing for the rest of the application, needs a verified address.
- **Mail goes to the log** until a mailer is set in `.env`, so the verification and reset links show in the output of `npm run dev`.
- **No component library**: the components are Tailwind CSS and a few lines each.

## The Vue and Svelte starter kits

The Vue and Svelte kits are the React kit with its pages written in Vue 3 or Svelte 5. The server is the same, file for file: the routes, the handlers, the middleware, `bootstrap/app.ts` and the tests. So are the pages, layouts and components, under the same names, as `.vue` or `.svelte` files: `inertia.render('Auth/Login')` renders `resources/js/pages/Auth/Login.vue` in one and `Login.svelte` in the other. Vite, Tailwind CSS and [server-side rendering](inertia.md#server-side-rendering) are set up as in the React kit. What differs is the frontend's own:

| | Vue | Svelte |
| --- | --- | --- |
| Inertia | `@inertiajs/vue3` | `@inertiajs/svelte` |
| Entry points | `resources/js/app.ts`, `ssr.ts` | `resources/js/app.ts`, `ssr.ts` |
| Pages checked by | `vue-tsc`, in `npm run check` | `svelte-check`, in `npm run check` |
| The page title | Inertia's `<Head>` | The kit's `Head` component, as Inertia's Svelte adapter has none |
| Broadcasting (`reverb:install`) | `@laravel/echo-vue` | `@laravel/echo-svelte` |

A Svelte page types its props from the handler as a React page does:

```svelte
<script lang="ts">
    import type { PageProps } from 'mimarjs/client'
    import type { show } from 'app/http/handlers/dashboard'

    let { auth }: PageProps<typeof show> = $props()
</script>
```

Vue's compiler needs the names of a component's props when it compiles it, and it cannot work them out of `PageProps<typeof show>`, so a Vue page names the props it uses and types each one from it. `vue-tsc` then checks them against the handler all the same:

```vue
<script setup lang="ts">
import type { PageProps } from 'mimarjs/client'
import type { show } from 'app/http/handlers/dashboard'

type Props = PageProps<typeof show>
const { auth } = defineProps<{ auth: Props['auth'] }>()
</script>
```

`vue-tsc` and `svelte-check` do not run on TypeScript 7 yet, so these two kits use TypeScript 6, for the server too; the base application and the React kit use TypeScript 7. The server code type-checks under both.

## What a kit shares with the base application

A kit is the base application plus files of its own. The code they share (the models, the migrations, the middleware, `config/`, the tests of the welcome page) is the same file in each, as Laravel's kits copy the same skeleton, and the framework's CI checks that the copies match. What a kit changes is its routes, its welcome page, `bootstrap/app.ts` (where signing in sends a guest), its `README.md`, and the agent skills on authentication, the frontend and testing, which point at its own files. The Vue and Svelte kits also replace the base application's React files: `resources/js/`, `resources/views/app.ts`, `vite.config.ts`, `biome.json`, `AGENTS.md` and the packages for the pages in `package.json`.

The three kits have the same server, and CI checks that too: a handler, a test, a migration or an agent skill outside the frontend is the same file in each kit. A kit is compared with the base application without its [options](#options), as the installer makes it with none.

## Options

After the kit, the installer asks whether to add three options. Each one is off unless you say yes:

| Option | Flag | What it adds |
| --- | --- | --- |
| Teams | `--teams` | A personal team for each user, more teams, members with roles, and invitations by email |
| Two-factor authentication | `--two-factor` | A code from an authenticator app after the password, with recovery codes |
| Social login | `--social` | "Continue with GitHub", Google, Microsoft and the other providers whose client ID is in `.env` |

```bash
npx create-mimar@latest my-app --starter react --teams --two-factor
```

Without a terminal, or with `--no-interaction`, an option you do not name with its flag is left out. The base application has none: they build on the kits' sign-in. Each option comes with its migrations, pages, handlers, routes and feature tests, and works with the others: a user who signs in with GitHub still gets a personal team, and still answers the two-factor challenge.

A kit's repository holds every option. Its `create-mimar.json` lists each option's own files, and the lines an option adds to a shared file sit between comments such as `// @teams` and `// @end`. The installer deletes the files and lines of the options you left out, then every such comment and the list itself, so your application reads as if it had been written for the options it has. Add an option later by copying its files and lines from the kit's repository.

### Teams

Teams work as Jetstream's do. Every user gets a personal team when they sign up, and works in one team at a time: `users.current_team_id`, read with `currentTeam(user)` from `app/actions/teams.ts`. The URLs stay the same whichever team the user works in; the menu at the top of the signed-in pages switches it, and every page gets the user's teams in the shared `teams` prop.

| Pages | Routes | Handlers |
| --- | --- | --- |
| `Settings/Teams`, `Settings/Team` | `/settings/teams`, `/settings/teams/{team}` | `settings/teams.ts` |
| | `PATCH` and `DELETE /settings/teams/{team}/members/{user}` | `settings/team-members.ts` |
| | `POST /settings/teams/{team}/invitations`, `DELETE …/invitations/{invitation}`, `/team-invitations/{invitation}` | `settings/team-invitations.ts` |
| The team menu in the layout | `PUT /current-team` | `current-team.ts` |

- **Roles** are `owner`, `admin` and `member`, on the `memberships` table. `TeamPolicy` in `app/policies/team-policy.ts` lets anyone on a team see it, the owner and admins rename it, invite people, change roles and remove members, and only the owner delete it. A personal team cannot be deleted, and the owner can neither leave nor lose the role. Someone who is not on a team gets a 404 for it, not a 403.
- **Invitations** are mailed (`app/mail/team-invitation.ts`) with a [signed link](routing.md#signed-links) that lasts seven days. The link works once, for a signed-in user with a verified address that is the one invited.
- **Deleting a team** moves its members who worked in it back to their personal team. Deleting an account deletes the teams it owns.
- **Your own records** belong to a team through a `team_id` column. Load them through `currentTeam(user)`, and make their policy answer `denyAsNotFound()` for a user who is not on the record's team ([authorization](authorization.md)).

### Two-factor authentication

The settings get a Two-factor authentication page, behind [`confirmPassword()`](authentication.md#confirming-the-password), so it asks for the password again once three hours have passed. Turning it on shows a QR code and a setup key for the authenticator app, and waits for a code from it before it counts; then the page shows eight recovery codes, and can make new ones. Signing in with the password then goes to `/two-factor-challenge`, which takes a code from the app or a recovery code, five tries a minute, before the user is signed in.

The secret and the recovery codes are encrypted in `users` (`two_factor_secret`, `two_factor_recovery_codes`, with `two_factor_confirmed_at`). The code is the kit's, built on the framework's `twoFactor` helpers ([authentication](authentication.md#two-factor-authentication)). The `withTwoFactor` state in `database/factories/user.ts` makes a user with it on, for tests. `npx mimar install:api`, run in such an application, asks for the code at `POST /api/tokens` too ([API tokens and two-factor authentication](authentication.md#tokens-and-two-factor-authentication)).

### Social login

The sign-in and registration pages get a "Continue with …" button for each provider whose client ID is in `.env`, and none when there is none. Set `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` for GitHub, and the same for the other providers in `config/services.ts` ([social login](socialite.md)). The routes are `/auth/{provider}/redirect` and `/auth/{provider}/callback`, in `app/http/handlers/auth/social-login.ts`; the `social_accounts` table keeps which provider account belongs to which user.

When the provider sends the user back:

- an account seen before signs its user in;
- a new account is linked to the user with its email address only when both the provider and the application have verified that address;
- a new account whose address no user has makes a new user, verified, with no password;
- anything else is refused with a message, as the address may not be the person's own: a provider that has not verified it, or a user here who has not.

A user who signed up with a provider has no password (the `password` column is nullable with this option). Settings → Password lets them set one, so they can sign in with their address too, and deleting their account asks for no password while they have none.

## Coming from Laravel

The choice is `laravel new`'s: None is `laravel/laravel`, and React, Vue and Svelte are `laravel/react-starter-kit`, `laravel/vue-starter-kit` and `laravel/svelte-starter-kit`. As in Laravel 12, a kit is a repository the installer copies, not a package such as Breeze or Jetstream that publishes files into an existing application. The base application differs from `laravel/laravel` in having Inertia and React set up already, with a welcome page and an error page, as Laravel Rust's application has. The kits have no shadcn/ui (nor its Vue and Svelte ports) and no WorkOS variant, and their pages are under `resources/js/pages/Auth/` and `Settings/`. The options bring back what Jetstream had, teams and two-factor authentication as Fortify does it, and add the social login that Laravel leaves to Socialite; the installer asks for them, as it asked which Jetstream features to install.
