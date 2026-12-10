# Console commands

`npx mimar <command>` runs a command inside your application, with its configuration and services. Commands in `app/console/commands/` are found automatically.

```ts
import { resolve } from 'mimarjs'
import { arg, defineCommand, flag } from 'mimarjs/console'

export class Mailer {
    async send(to: string): Promise<boolean> {
        return to.includes('@')
    }
}

export const sendWelcome = defineCommand({
    name: 'users:welcome',
    description: 'Send the welcome email again.',
    args: {
        email: arg.string('The address to write to.'),
    },
    flags: {
        force: flag.boolean('Send even if it was sent before.').short('f'),
        copies: flag.number('How many copies.').default(1),
    },
    async run({ args, flags, io }) {
        for (let copy = 0; copy < flags.copies; copy++) {
            if (!(await resolve(Mailer).send(args.email))) {
                io.error(`${args.email} is not an address.`)
                return 1
            }
        }
        io.success(`Sent to ${args.email}${flags.force ? ' (forced)' : ''}.`)
    },
})
```

`args.email` is a `string` and `flags.copies` a `number`, inferred from the definitions. `npx mimar users:welcome --help` prints help generated from the descriptions.

A command that runs until it is stopped, such as a consumer of another system's events, sets `longRunning: true`. It is then not [traced](tracing.md) as one span that never ends: the work it does starts traces of its own.

## Arguments and flags

| Definition | `run` receives |
| --- | --- |
| `arg.string(description)`, `arg.number`, `arg.enum([...], description)` | the value, required |
| `.optional()` | the value or `undefined` |
| `.default(value)` | the value or the default |
| `.variadic()` (last argument) | an array of the rest |
| `flag.boolean(description)` | `true` or `false`; `--no-name` turns it off |
| `flag.string`, `flag.number`, `flag.enum` | the value; required unless `.optional()` or `.default()` |
| `.repeatable()` | an array (`--tag a --tag b`) |
| `.short('f')` | also `-f` |

Unknown flags, missing arguments and wrong values print the problem and the usage, and exit with code 2. A command returns nothing (exit 0), a number (that exit code), or throws (the message is printed, the error is reported, exit 1).

## The io object

| Group | Methods |
| --- | --- |
| Output | `line`, `info`, `success`, `warn`, `error`, `debug` (with `--verbose`), `newLine`, `table`, `list`, `json`, `write` |
| Questions | `ask`, `secret`, `confirm`, `select`, `multiselect`, `search`, `textarea` |
| Long work | `progress(items, work)`, `spinner(label, work)` |
| Safety | `confirmInProduction(message)`: asks in production, skipped with `--force` |

Without a terminal, or with `--no-interaction`, a question takes its default or fails with a message naming it, so scripts never hang.

A command with `hidden: true` runs but is left out of `list`. Every command also takes `-q`/`--quiet` (only errors and JSON), `-v`/`--verbose`, `-n`/`--no-interaction` and `--no-color`.

## In tests

`app.command()` runs a command in the test's application and captures its output and exit code; `answers` answers questions by their text ([Testing](testing.md)):

```ts
import { test } from 'app/tests/setup'

test('the command sends the email', async (app) => {
    const result = await app.command('users:welcome', ['ada@example.com', '--force'])
    result.assertSuccessful()
})
```

## Built-in commands

`list`, `help`, `serve [--workers=…]` ([several processes](deployment.md#several-processes-on-one-machine)), `dev [--port=…] [--host=…] [--no-vite] [--no-queue] [--no-reverb]` ([developing](installation.md#developing)), `about [--json] [--only=…]` ([seeing the configuration](configuration.md#seeing-the-application)), `config:show <section> [--json]` ([seeing the values](configuration.md#seeing-the-values)), `config:publish [section] [--all] [--force]` ([publishing a section](configuration.md#publishing-a-section)), `route:list [--json] [--middleware]`, `types [--check] [--verbose]` ([typed links](inertia.md#links-in-the-browser)), `test [files…] [--filter=…] [--watch] [--coverage]` ([testing](testing.md#running-the-tests)), `env`, `key:generate`, `eval "<expression>"` (it may `await`, and import the application's files: `npx mimar eval "(await import('app/models/user')).User.query().count()"`), `docs [topic]`, `optimize [--except=…]` and `optimize:clear [--except=…]` ([optimization](deployment.md#optimization)), `down [--secret=…] [--retry=…]` and `up` ([maintenance mode](errors.md#maintenance-mode)), and the generators below. The [cache](cache.md#commands), [queue](queues.md#commands) and [schedule](scheduling.md#running-the-scheduler) commands are in their guides.

## Generators

A generator writes one file where it belongs and tells you what to add elsewhere. It never replaces a file (unless you pass `--force`) and never edits one:

```
$ npx mimar make:handler photos --resource
Created app/http/handlers/photos.ts
Add this to routes/web.ts:

    import * as photos from 'app/http/handlers/photos'
    route.resource('/photos', photos)
```

| Command | Writes |
| --- | --- |
| `make:handler photos` | `app/http/handlers/photos.ts` with an `index` page. `--resource` writes the seven resource actions; `--api` answers JSON (with `--resource`, the five without forms) and goes in `routes/api.ts`. `posts.comments` makes a nested resource, `/posts/{post}/comments`; `admin/users` a sub-folder. |
| `make:middleware ensure-team-member` | `app/http/middleware/ensure-team-member.ts` |
| `make:command send-emails` | `app/console/commands/send-emails.ts`, run as `npx mimar app:send-emails` (`--command=emails:send` names it) |
| `make:provider billing` | `app/providers/billing-service-provider.ts`, and the line for `.withProviders([...])` |
| `make:test posts` | `tests/feature/posts.test.ts`; with `--unit`, `tests/unit/posts.test.ts` |
| `make:job publish-post` | `app/jobs/publish-post.ts`, the job named `publish-post` (`--name=posts.publish` names it) |
| `make:workflow onboard-user` | `app/workflows/onboard-user.ts`, the workflow named `onboard-user` (`--name=users.onboard` names it) |
| `make:event order-placed` | `app/events/order-placed.ts`, the event named `order-placed` (`--name=orders.placed` names it) |
| `make:listener send-receipt --event=order-placed` | `app/listeners/send-receipt.ts`, listening to the event in `app/events/order-placed.ts`; `--queued` runs it on a worker |

Names can be typed in any case: `make:handler BlogPosts` writes `blog-posts.ts`, exported as `blogPosts`, with the parameter `{blog_post}`. The generated files pass `tsc` and `biome check` as they are.

`install:api` adds bearer tokens for the users. It writes the `ApiToken` model and its migration, the middleware, `routes/api.ts` with the routes that issue, use and revoke a token, and their tests. Unlike a generator, it also mounts `routes/api.ts` in `bootstrap/app.ts`. See [API tokens](authentication.md#api-tokens).

`reverb:install` sets the application up to broadcast through [the WebSocket server](websockets.md#setting-up): the server's credentials in `.env`, Echo, pusher-js and `ws` in `package.json`, Echo configured in the page script (`resources/js/app.tsx`, or `app.ts` with Vue or Svelte), and `routes/channels.ts` mounted in `bootstrap/app.ts`.

## Reference

From `mimarjs/console`:

| Name | What it does |
| --- | --- |
| `defineCommand({ name, description, args, flags, hidden, longRunning, run })` | Defines a command |
| `arg.string()`, `arg.number()`, `arg.enum()` | Positional arguments |
| `flag.boolean()`, `flag.string()`, `flag.number()`, `flag.enum()` | `--name` options |
| `isCommand(value)` | Whether a value was made by `defineCommand()`. The framework uses it to find commands; a package that loads definitions may too |
| `Io` | The `io` object a command receives; the methods are in [The io object](#the-io-object) |
| `PromptRequiredError` | What a question throws when there is no terminal and no default, naming the question |
| `ConsoleKernel` | Finds and runs commands: `register()`, `get()`, `all()`, `run(argv, options)`, `help()`, `listing()`. The `npx mimar` binary uses it; an application rarely does |
| `consoleCommandChannel` | The `mimar:console.command` diagnostics channel, with start, end and error events for every command (see [Tracing](tracing.md#the-channels)) |

| Type | Describes |
| --- | --- |
| `Arg<T>`, `Flag<T>` | An argument or flag definition; `T` is the type `run` receives |
| `CommandDefinition` | What `defineCommand()` returns |
| `AnyCommand` | A command of any argument and flag types, for code that holds a list of them |
| `CommandContext` | What `run` receives: `args`, `flags` and `io` |
| `Choice` | A choice of `select()` and `multiselect()` with a `label` and a `hint`: `{ value, label?, hint? }` |
| `IoOptions` | What builds an `Io`: output functions, `colors`, `interactive`, `verbosity`, `signal`, `answers`, `environment`, `force`. For tools and tests that run commands themselves |
| `Verbosity` | `'quiet'`, `'normal'` or `'verbose'` |
| `RunOptions` | The second argument of `ConsoleKernel.run()`: `stdout`, `stderr`, `answers`, `interactive`, `colors`, `environment`, `signal` |

## Coming from Laravel

`php artisan` is `npx mimar`, and a command is a value instead of a class with a `$signature` string: the arguments are typed from their definitions.
