# Console commands

`mimar <command>` runs a command inside your application, with its configuration and services. Commands in `app/console/commands/` are found automatically.

```ts
import { resolve } from 'mimar'
import { arg, defineCommand, flag } from 'mimar/console'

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

`args.email` is a `string` and `flags.copies` a `number`, inferred from the definitions. `mimar users:welcome --help` prints help generated from the descriptions.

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

## Built-in commands

`list`, `help`, `serve`, `about [--json]`, `route:list [--json] [--middleware]`, `env`, `key:generate`, `eval "<expression>"`, `docs [topic]`.

## Coming from Laravel

`php artisan` is `mimar`, and a command is a value instead of a class with a `$signature` string: the arguments are typed from their definitions.
