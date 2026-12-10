# Application setup and lifecycle

`bootstrap/app.ts` sets the application up, the way `bootstrap/app.php` does in Laravel. It records what you ask for; nothing runs until the application boots.

```ts
import { Application, defineProvider } from 'mimarjs'
import { cors } from 'mimarjs/http'
import type { Router } from 'mimarjs/routing'

const web = (route: Router) => {
    route.redirect('/home', '/')
}

const AppServiceProvider = defineProvider({ name: 'app' })

export const app = Application.configure({ basePath: `${import.meta.dirname}/..` })
    .withRouting((routing) => {
        routing.web(web).health('/up')
    })
    .withMiddleware((middleware) => {
        middleware.global.remove(cors) // this application serves no other site
    })
    .withExceptions((exceptions) => {
        exceptions.dontFlash('cardNumber')
    })
    .withProviders([AppServiceProvider])
    .create()
```

`main.ts` runs it:

```ts
import { app } from 'app/bootstrap/app'

await app.run()
```

## The builder

| Method | Purpose |
| --- | --- |
| `Application.configure({ basePath })` | Starts the setup. Paths resolve from `basePath`. |
| `.withRouting((routing) => …)` | Route files: `routing.web(file)`, `.api(file)`, `.routes(file)`, `.health(path, checks)` ([Health checks](health.md)); `.channels(file)` for [broadcasting](broadcasting.md) |
| `.withMiddleware((middleware) => …)` | The `global`, `web` and `api` stacks: `append`, `prepend`, `remove`, `replace`, `before`, `after` |
| `.withExceptions((exceptions) => …)` | Error reporting and rendering: `report`, `dontReport`, `render`, `dontFlash` |
| `.withAuth((auth) => …)` | The session guard and the pages the framework sends people to: `auth.session(User)`, `auth.pages({ login, home })` ([Authentication](authentication.md)) |
| `.withProviders([...])` | Service providers, packages first and your own last |
| `.withDiscovery({ … })` | Moves a convention folder (`models: 'src/models'`) or switches one off (`jobs: false`). Rarely needed. |
| `.create()` | The application. No file or variable has been read yet. |

Every callback also receives the final configuration as its second argument.

## Booting

`app.run()`, `app.fetch()` and the test harness boot the application once, in this order:

1. **Environment.** `.env` (or `.env.testing` when `APP_ENV=testing`), then the process environment.
2. **Configuration.** Framework defaults from the environment, then each provider's `config` hook, then your `config/` files. The result is frozen.
3. **Providers register** their bindings, routes and commands.
4. **Discovery** finds the commands in `app/console/commands/`. With `APP_ENV=production`, the files listed by [`mimar optimize`](deployment.md#optimization) are imported instead of walking the folders.
5. **Your setup callbacks** run, after every provider, so they have the last word.
6. **Startup checks.** Everything that can be checked without connecting to anything is checked, and every problem is reported at once.
7. Services are built on first use.
8. **Providers boot**, inside a scope, and may run their own checks.

A failed check stops the application before it serves a request:

```text
Mimar could not start. 2 problems were found:

  1. SERVER_PORT is "eighty", which is not a number.
  2. APP_KEY is missing. Generate one with: npx mimar key:generate
```

## One program, several roles

| You run | The application |
| --- | --- |
| `node main.ts` or `npx mimar serve` | Serves HTTP until it gets SIGTERM or Ctrl+C, then stops gracefully: no new connections, requests in flight finish (up to `SERVER_SHUTDOWN_TIMEOUT`), services close. `--workers=<n|auto>` serves from [several processes](deployment.md#several-processes-on-one-machine) |
| `npx mimar <command>` | Runs one console command and exits with its code |

## Reference

From `mimarjs`:

| Name | What it does |
| --- | --- |
| `Application.configure({ basePath })` | Starts the setup and returns an `ApplicationBuilder` |
| `ApplicationBuilder` | The builder above: its `with…` methods record the setup, `create()` makes the application |
| `app.run(argv?)` | Boots, then serves HTTP, or runs the command named in the arguments, and sets `process.exitCode`: what `main.ts` calls |
| `app.fetch(request)` | Answers a web `Request` with a `Response`: to embed the application in another server or runtime, and in tests |
| `app.command(line)` | Runs a console command and gives a `CommandResult`: its `exitCode`, `output` and `errorOutput`, with `assertSuccessful()` and the other assertions for tests |
| `app.fresh(overrides?)` | A new, independent, unbooted application with the same setup; the test harness makes one per test |
| `app.close()` | Stops the application's timers and closes every service it opened (database pools, log files), newest first |
| `Exceptions` | What `withExceptions` and a provider's `app.exceptions()` give: `report(hook)`, `dontReport(...classes)`, `render(class, render)`, `dontFlash(...fields)` |
| `StartupError` | Thrown when the application cannot start; its `problems` are every problem found, and its message lists them |

| Type | Describes |
| --- | --- |
| `AppOverrides` | What a fresh copy changes: `env` values, a `register(app)` that runs after every provider, the `host` and the `clock` |
| `StartupProblem` | One problem found while starting: its `code`, `message`, and the `file` and `fix` when known |

## Coming from Laravel

The builder has Laravel's method names. Container bindings and drivers are not builder methods; they go in a service provider, as they do in Laravel. See [Service providers](providers.md). Scheduled tasks, which Laravel can also add with `withSchedule()`, go in `app/console/schedule.ts`: see [Task scheduling](scheduling.md).
