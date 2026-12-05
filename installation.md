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
| `node main.ts` | Serves the application over HTTP (the same as `mimar serve`) |
| `mimar list` | Lists every command |
| `mimar route:list` | Lists the routes |
| `mimar types` | Writes the typed links browser code imports (see [Inertia](inertia.md#links-in-the-browser)) |
| `mimar about` | Describes the application: versions, environment, services, routes |
| `npm test` | Runs the tests |

`mimar <command>` and `node main.ts <command>` are the same thing: the `mimar` command only finds `main.ts` and runs it.

## Coming from Laravel

The skeleton has the folders you know (`app/`, `bootstrap/`, `config/`, `routes/`, `database/`, `resources/`, `storage/`, `tests/`), in lower case. `mimar` plays the part of `php artisan`.
