# Logging

Log lines are structured: a message plus a context object, never interpolated. Every line written inside a request, job or command carries where it came from.

```ts
import { log } from 'mimarjs/log'

export function recordOrder(orderId: number, total: number) {
    log.info('Order placed', { orderId, total })
    if (total > 10_000) log.channel('audit').warning('Large order', { orderId })
}
```

In production (`LOG_FORMAT=json`) that is one JSON object per line:

```json
{"time":"2026-12-04T10:15:30.123Z","level":"info","message":"Order placed","context":{"orderId":42,"total":1999},"request":{"id":"…","method":"POST","path":"/orders"}}
```

## Levels and channels

Levels, lowest first: `debug`, `info`, `notice`, `warning`, `error`, `critical`.

| Variable | Default | Meaning |
| --- | --- | --- |
| `LOG_CHANNEL` | `stderr` | Comma-separated channels: `stderr`, `stdout`, `daily`, `null`, or one a provider registered |
| `LOG_LEVEL` | `info` (`debug` in local) | The lowest level written |
| `LOG_<CHANNEL>_LEVEL` | `LOG_LEVEL` | A channel's own lowest level, such as `LOG_DAILY_LEVEL` |
| `LOG_FORMAT` | `json` (`text` in local) | `json` for machines, `text` for people |
| `LOG_DAILY_DAYS` | `14` | How many days of `storage/logs/mimar-YYYY-MM-DD.log` files are kept |
| `LOG_REDACT` | empty | More context keys to hide, in addition to the built-in list |

Values of keys named like secrets (`password`, `passwordConfirmation`, `token`, `secret`, `authorization`, `cookie`) are replaced by `[redacted]` at any depth. Lines to `stderr` and `stdout` are written synchronously, so none is lost if the process crashes.

Each request writes one line with its method, path, status and duration. Reported errors are written at `error` with their stack and cause. With [tracing](tracing.md) on, every line written in a trace also carries `trace_id` and `span_id`.

## Your own channel

A channel is an object with a `write(record, line)` method: `record` is the `LogRecord`, `line` the text already formatted. A provider registers it by name, and `LOG_CHANNEL=papertrail` turns it on. `flush()` and `close()` are optional and run on shutdown.

```ts
import { defineProvider } from 'mimarjs'
import type { LogChannel } from 'mimarjs/log'

declare function sendToPapertrail(line: string): void

export const PapertrailServiceProvider = defineProvider({
    name: 'papertrail',
    register(app) {
        app.log().extend('papertrail', (): LogChannel => ({ write: (record, line) => sendToPapertrail(line) }))
    },
})
```

The factory also receives `{ name, basePath, clock }`. Built-in channels you can build on are `StreamChannel` (a file descriptor, written synchronously), `DailyChannel` (one file a day) and `NullChannel`.

## In tests

`log.fake()` captures lines for the test's application instead of writing them:

```ts
import { log } from 'mimarjs/log'

export function check() {
    const logs = log.fake()
    log.info('Order placed', { orderId: 42 })
    logs.assertLogged('info', 'Order placed')
    logs.assertLogged('info', /placed/)
    logs.assertLogged('info', (record) => record.context.orderId === 42)
    logs.assertNotLogged('error', /./)
    return logs.records.length
}
```

A match is the message text, a regular expression or a function of the record. `assertNothingLogged()` fails if anything was captured.

## Reference

From `mimarjs/log`:

| Name | What it does |
| --- | --- |
| `log` | The application's logger: `debug`, `info`, `notice`, `warning`, `error`, `critical`, plus `channel(name)` and `fake()` |
| `LogManager` | The class behind `log`, one per application, built at boot from the `log` section. Channels open on first use. `channel(name)`, `fake()`, `flush()` and `close()` are what an application may use |
| `LogFake` | What `log.fake()` returns: `records`, `assertLogged()`, `assertNotLogged()`, `assertNothingLogged()` |
| `StreamChannel` | The `stderr` and `stdout` channels: writes each line synchronously to a file descriptor (1 or 2) |
| `DailyChannel` | The `daily` channel: one file a day in a directory, dated in UTC, flushed every second and on shutdown. Files older than the kept days are removed |
| `NullChannel` | The `null` channel: drops everything |
| `logFields` | Fields a kernel attaches to every line in its scope (`request`, `job`, `command`). For a package that adds its own kind of work; an application rarely needs it |
| `formatJson(record)` | A record as one JSON line, the `json` format |
| `formatText(record, colors)` | A record as an aligned line for people, the `text` format; colour when `colors` is true |
| `redact(value, names)` | Replaces the values of keys in the set `names` (lower case) with `[redacted]`, at any depth |
| `serializeError(error)` | An error as plain data: its name, message, code, status, context and cause chain |

| Type | Describes |
| --- | --- |
| `Logger` | What `log` and `log.channel(name)` give: the six level methods |
| `LogRecord` | One line before formatting: `time`, `level`, `message`, `context`, `scope`, `channel` |
| `LogChannel` | A destination: `write(record, line)`, optional `flush()` and `close()` |
| `LogChannelFactory` | What `app.log().extend()` takes: a function of `{ name, basePath, clock }` that returns a `LogChannel` |
| `LogManagerOptions` | The options to build a `LogManager` by hand: `config`, `basePath`, `clock`, `custom`, `colors`. For tests of the framework itself and tools that run outside an application |

## Coming from Laravel

`Log::info($message, $context)` is `log.info(message, context)`, and `Log::channel('audit')` is `log.channel('audit')`. Levels run from `debug` to `critical`; there is no `alert` or `emergency`. Channels are named in `LOG_CHANNEL` instead of `config/logging.php`, `Log::extend()` is `app.log().extend()` in a provider, and `Log::fake()` and its assertions are `log.fake()`.
