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

<!-- snippet -->
```ts
// {"time":"2026-12-04T10:15:30.123Z","level":"info","message":"Order placed","context":{"orderId":42,"total":1999},"request":{"id":"…","method":"POST","path":"/orders"}}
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

Values of keys named like secrets (`password`, `token`, `secret`, `authorization`, `cookie`) are replaced by `[redacted]` at any depth. Lines to `stderr` and `stdout` are written synchronously, so none is lost if the process crashes.

Each request writes one line with its method, path, status and duration. Reported errors are written at `error` with their stack and cause. With [tracing](tracing.md) on, every line written in a trace also carries `trace_id` and `span_id`.

## Your own channel

<!-- snippet -->
```ts
register(app) {
    app.log().extend('papertrail', () => ({ write: (record, line) => sendToPapertrail(line) }))
}
```

## In tests

`const logs = log.fake()` captures lines for the test's application: `logs.assertLogged('info', 'Order placed')`.
