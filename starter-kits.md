# Starter kits

A new application starts from the base application or from a starter kit. `npx create-mimar@latest my-app` asks which, as `laravel new` does:

| Choice | Repository | What you get |
| --- | --- | --- |
| None (the default) | [mimarjs/mimar](https://github.com/mimarjs/mimar) | The base application: Inertia, React, Vite and Tailwind CSS with a welcome page and an error page, and no sign-in |
| React | [mimarjs/react-starter-kit](https://github.com/mimarjs/react-starter-kit) | The base application plus registration, sign-in, email verification, password reset, a dashboard and settings |

`--starter none` or `--starter react` answers the question. Without a terminal, or with `--no-interaction`, the answer is `none`.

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
- Sign-in pages are yours to write ([authentication](authentication.md)), or start from the React kit, which has them.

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

## What a kit shares with the base application

A kit is the base application plus files of its own. The code they share (the models, the migrations, the middleware, `config/`, the tests of the welcome page) is the same file in each, as Laravel's kits copy the same skeleton, and the framework's CI checks that the copies match. What a kit changes is its routes, its welcome page, `bootstrap/app.ts` (where signing in sends a guest), its `README.md`, and the agent skills on authentication, the frontend and testing, which point at its own files.

Vue and Svelte kits, and options such as teams and two-factor authentication, are planned. Until then the React kit's server code works under any frontend Inertia supports.

## Coming from Laravel

The choice is `laravel new`'s: None is `laravel/laravel`, and React is `laravel/react-starter-kit`. As in Laravel 12, a kit is a repository the installer copies, not a package such as Breeze or Jetstream that publishes files into an existing application. The base application differs from `laravel/laravel` in having Inertia and React set up already, with a welcome page and an error page, as Laravel Rust's application has. The React kit has no shadcn/ui and no WorkOS variant, and its pages are under `resources/js/pages/Auth/` and `Settings/`.
