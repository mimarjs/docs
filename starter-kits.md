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

The three kits have the same server, and CI checks that too: a handler, a test, a migration or an agent skill outside the frontend is the same file in each kit.

Options such as teams and two-factor authentication are planned.

## Coming from Laravel

The choice is `laravel new`'s: None is `laravel/laravel`, and React, Vue and Svelte are `laravel/react-starter-kit`, `laravel/vue-starter-kit` and `laravel/svelte-starter-kit`. As in Laravel 12, a kit is a repository the installer copies, not a package such as Breeze or Jetstream that publishes files into an existing application. The base application differs from `laravel/laravel` in having Inertia and React set up already, with a welcome page and an error page, as Laravel Rust's application has. The kits have no shadcn/ui (nor its Vue and Svelte ports) and no WorkOS variant, and their pages are under `resources/js/pages/Auth/` and `Settings/`.
