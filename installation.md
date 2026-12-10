# Installation

Mimar is a web framework for Node.js, written in TypeScript. It gives you one way to build a complete application: routing and validation, models and migrations on SQLite, PostgreSQL, MySQL or MariaDB, authentication with social login, React, Vue or Svelte pages through Inertia, console commands and tests, a cache, queues, events and scheduled tasks, mail and notifications, file storage, an HTTP client, broadcasting with its own WebSocket server, durable workflows and feature flags.

> Mimar is in alpha: every release is 0.0.x, and any release may change an API. The [upgrade guide](upgrade.md) says what changed in each.

## Requirements

- Node.js 26.14 or newer. Mimar runs your TypeScript files directly with Node's type stripping, so there is no build step for the server.
- A package manager: npm, pnpm, yarn or bun.

## Creating an application

A new application is one command:

```bash
npx create-mimar@latest my-app
```

`npm create mimar@latest my-app` does the same. So do `pnpm create mimar my-app`, `yarn create mimar my-app` and `bun create mimar my-app`, which install the application with that package manager. The installer asks which starter kit and which database the application uses, then:

- downloads the latest release of the base application, [mimarjs/mimar](https://github.com/mimarjs/mimar), or of the starter kit you chose, into `my-app`;
- writes `.env` with the application's name (`My App`), a new `APP_KEY` and the database: SQLite in `database/database.sqlite`, or a `DATABASE_URL` for PostgreSQL, MySQL or MariaDB on this machine (see [database](database.md));
- installs the dependencies and runs the migrations (for a database server, if you say so: the database must exist);
- makes a Git repository with a first commit, unless the folder is inside one already.

Then:

```bash
cd my-app
npm run dev
```

### Starter kits

The first question is the starter kit:

- **None**, the default, is the base application: Inertia, React, Vite and Tailwind CSS with a welcome page and an error page, the `users` table and model, and no sign-in pages.
- **React** is the React starter kit: the base application with registration, sign-in, email verification, password reset, a dashboard and settings.
- **Vue** and **Svelte** are the same kit with its pages in Vue or Svelte. The server is the React kit's, file for file.

With a kit, the installer then asks whether to add teams, two-factor authentication and social login, each off unless you say yes ([options](starter-kits.md#options)).

[Starter kits](starter-kits.md) describes what each gives you. Each one takes `npx mimar install:api` for an API with bearer tokens.

### Unattended

For scripts and CI, flags answer the questions: `--starter react` (or `vue`, `svelte`, `none`), `--teams`, `--two-factor` and `--social` for a kit's options, `--db pgsql`, `--pm pnpm`, `--no-git`, `--no-install`, `--no-migrate`, and `--no-interaction` to ask nothing. They follow the folder: `npx create-mimar@latest my-app --db pgsql`, and `npx create-mimar@latest --help` lists them all. With `npm create`, flags go after `--`: `npm create mimar@latest my-app -- --db pgsql`.

## Running it

| Command | Does |
| --- | --- |
| `npm run dev` | Runs the application for development: the server, a queue worker, the WebSocket server, Vite and the typed links (`mimar dev`, below) |
| `node main.ts` | Serves the application over HTTP (the same as `npx mimar serve`) |
| `npx mimar list` | Lists every command |
| `npx mimar route:list` | Lists the routes |
| `npx mimar types` | Writes the typed links browser code imports (see [Inertia](inertia.md#links-in-the-browser)) |
| `npx mimar about` | Describes the application: versions, environment, services, routes |
| `npm test` | Runs the tests |

`npx mimar <command>` and `node main.ts <command>` are the same thing: the `mimar` command only finds `main.ts` and runs it. `npx` runs it from the application's `node_modules`. In the scripts of `package.json` plain `mimar` works, since npm puts those commands on the PATH: that is why `npm run dev` runs `mimar dev`.

To type `mimar migrate` instead of `npx mimar migrate`, install the command once for your user:

```bash
npm install --global mimarjs
```

The global command still runs each application with the Mimar version in its own `node_modules`: it only finds the application's `main.ts`, which imports the framework from there. So one global install serves applications on different versions, and updating it changes none of them. The guides keep writing `npx mimar`, which needs no global install.

## Developing

`npm run dev` runs `mimar dev`, which starts what development needs in one terminal. Each line of output carries the name of the process that wrote it:

```text
server | Mimar is serving Blog at http://127.0.0.1:8000 (Ctrl+C to stop)
queue  | Working the queue "default" on the database connection (Ctrl+C to stop).
reverb | The WebSocket server listens on 0.0.0.0:8080 for 482915 (Ctrl+C to stop).
vite   |   ➜  Local:   http://localhost:5173/
types  | wrote .mimar/routes.ts
```

- **server** is `mimar serve`. It restarts when one of the server's files changes: a file under `app/`, `bootstrap/`, `config/`, `database/`, `lang/`, `routes/` or `resources/views/`, or `main.ts` or `.env`. Only code, JSON and `.env` files count, so writes to the SQLite database in `database/` restart nothing. Files saved together restart it once.
- **queue** is `mimar queue:work`, a [queue worker](queues.md#running-workers), when `QUEUE_CONNECTION` is not `sync`. Jobs are server files, so it starts again with the server and runs the jobs' code as it is now. The worker finishes the jobs it is running before it stops.
- **reverb** is `mimar reverb:start`, [the WebSocket server](websockets.md#in-development), when `BROADCAST_CONNECTION=reverb`. It runs none of the server's files, so it keeps running, and the browsers stay connected, while the server restarts.
- **vite** is [Vite's development server](vite.md#running-it-in-development), when the application has a `vite.config.ts`. A change to browser code updates the page in place. After the server restarts, the `mimar()` plugin reloads the page once the server answers.
- **types** is `mimar types`, at the start and after a change to a handler, a route file or `bootstrap/`. It writes a line only when it rewrote `.mimar/routes.ts` for the [typed links](inertia.md#links-in-the-browser), or when it failed.

A process that stops on its own is reported (`server | exited with code 1; starting it again in 1 s`) and started again, and the others keep running. One that keeps failing as it starts waits longer each time, up to 30 seconds. A change to a server file starts the server at once. Ctrl+C stops every process, giving each 5 seconds before it is ended. When `mimar dev` itself is killed, or its terminal is closed, the processes it started stop too.

| Flag | Does |
| --- | --- |
| `--port=<n>` | The server's port, in place of `SERVER_PORT` |
| `--host=<address>` | The server's address, in place of `SERVER_HOST` |
| `--no-vite` | Leaves Vite out |
| `--no-queue` | Leaves the queue worker out |
| `--no-reverb` | Leaves the WebSocket server out |

The processes it starts have `MIMAR_DEV=1` in their environment.

## Next steps

The [tutorial](tutorial.md) builds a blog on the React starter kit, from `npm create mimar` to its tests. If you know another framework, [Coming from Laravel](coming-from-laravel.md), [Coming from Express or Fastify](coming-from-express.md) and [Coming from NestJS or AdonisJS](coming-from-nestjs.md) map what you know to Mimar. [Directory structure](structure.md) says where each kind of file goes.

## Coming from Laravel

The skeleton has the folders you know (`app/`, `bootstrap/`, `config/`, `routes/`, `database/`, `resources/`, `storage/`, `tests/`), in lower case. `npx create-mimar@latest` is `laravel new`, and like the Laravel installer it asks for a starter kit and the database and runs the first migrations. None, the default without a prompt, is `laravel/laravel` with Inertia and React already set up, and React, Vue and Svelte are `laravel/react-starter-kit`, `laravel/vue-starter-kit` and `laravel/svelte-starter-kit` (see [starter kits](starter-kits.md)). `npx mimar` plays the part of `php artisan`. `npm run dev` is `composer run dev`. It runs the server, a queue worker and Vite as Laravel's does, and the WebSocket server too when broadcasts go through it, and it restarts the server and the worker when their code changes, since a Node process keeps its code loaded: the worker plays the part of `queue:listen`.
