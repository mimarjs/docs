# Installation

Mimar is a web framework for Node.js, written in TypeScript. It gives you one way to build a complete application: routes, configuration, services, console commands and tests, with more (validation, a database layer, queues, mail) arriving release by release.

> Mimar is pre-alpha. Nothing is published to npm yet, and every API may change.

## Requirements

- Node.js 26.14 or newer. Mimar runs your TypeScript files directly with Node's type stripping, so there is no build step for the server.
- A package manager: npm, pnpm, yarn or bun.

## Creating an application

Once the first alpha is published, a new application is one command:

<!-- snippet -->
```ts
// in a terminal: npm create mimar@latest my-app
```

The installer copies the application skeleton, writes `.env` with a fresh `APP_KEY`, and installs the dependencies.

## Running it

| Command | Does |
| --- | --- |
| `npm run dev` | Runs the application for development: the server, Vite and the typed links (`mimar dev`, below) |
| `node main.ts` | Serves the application over HTTP (the same as `mimar serve`) |
| `mimar list` | Lists every command |
| `mimar route:list` | Lists the routes |
| `mimar types` | Writes the typed links browser code imports (see [Inertia](inertia.md#links-in-the-browser)) |
| `mimar about` | Describes the application: versions, environment, services, routes |
| `npm test` | Runs the tests |

`mimar <command>` and `node main.ts <command>` are the same thing: the `mimar` command only finds `main.ts` and runs it.

## Developing

`npm run dev` runs `mimar dev`, which starts what development needs in one terminal. Each line of output carries the name of the process that wrote it:

```text
server | Mimar is serving Blog at http://127.0.0.1:8000 (Ctrl+C to stop)
vite   |   ➜  Local:   http://localhost:5173/
types  | wrote .mimar/routes.ts
```

- **server** is `mimar serve`. It restarts when one of the server's files changes: a file under `app/`, `bootstrap/`, `config/`, `database/`, `lang/`, `routes/` or `resources/views/`, or `main.ts` or `.env`. Only code, JSON and `.env` files count, so writes to the SQLite database in `database/` restart nothing. Files saved together restart it once.
- **vite** is [Vite's development server](vite.md#running-it-in-development), when the application has a `vite.config.ts`. A change to browser code updates the page in place. After the server restarts, the `mimar()` plugin reloads the page once the server answers.
- **types** is `mimar types`, at the start and after a change to a handler, a route file or `bootstrap/`. It writes a line only when it rewrote `.mimar/routes.ts` for the [typed links](inertia.md#links-in-the-browser), or when it failed.

A process that stops on its own is reported (`server | exited with code 1; starting it again in 1 s`) and started again, and the others keep running. One that keeps failing as it starts waits longer each time, up to 30 seconds. A change to a server file starts the server at once. Ctrl+C stops every process, giving each 5 seconds before it is ended. When `mimar dev` itself is killed, or its terminal is closed, the processes it started stop too.

| Flag | Does |
| --- | --- |
| `--port=<n>` | The server's port, in place of `SERVER_PORT` |
| `--host=<address>` | The server's address, in place of `SERVER_HOST` |
| `--no-vite` | Leaves Vite out |

The processes it starts have `MIMAR_DEV=1` in their environment.

## Coming from Laravel

The skeleton has the folders you know (`app/`, `bootstrap/`, `config/`, `routes/`, `database/`, `resources/`, `storage/`, `tests/`), in lower case. `mimar` plays the part of `php artisan`. `npm run dev` is `composer run dev`. It runs the server and Vite as Laravel's does, and it restarts the server when its code changes, since a Node server keeps its code loaded.
