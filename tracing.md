# Tracing

The framework traces its own work. Each request, query, cache call, job attempt, outgoing request and mail is a span, and the spans of one request make one trace, with the jobs it dispatched included, even when a worker on another machine runs them. Traces go to any OpenTelemetry collector as OTLP over HTTP: Jaeger, Grafana Tempo, Honeycomb, the Datadog Agent, and others.

Nothing is traced until you set an endpoint. Without one, the framework only publishes its tracing channels, which cost nothing when no one listens.

## Turning it on

Set OpenTelemetry's standard variables in `.env`:

```ini
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318
OTEL_SERVICE_NAME=shop
```

To see traces on your machine, run Jaeger and open http://localhost:16686:

```bash
docker run --rm -p 16686:16686 -p 4318:4318 jaegertracing/jaeger
```

| Variable | Default | Meaning |
| --- | --- | --- |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | none | The collector's address; spans go to its `/v1/traces` |
| `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` | none | The full traces URL, used as it is, instead of the one above |
| `OTEL_EXPORTER_OTLP_HEADERS` | none | Headers for each export, `api-key=abc,x-team=shop` (`…_TRACES_HEADERS` adds to them) |
| `OTEL_SERVICE_NAME` | `APP_NAME` | The service the spans belong to |
| `OTEL_RESOURCE_ATTRIBUTES` | none | More about the service, such as `deployment.environment.name=staging` |
| `OTEL_TRACES_SAMPLER` | `parentbased_traceidratio` | Which traces are kept: see [Sampling](#sampling) |
| `OTEL_TRACES_SAMPLER_ARG` | `1` | The share of traces the ratio samplers keep, from 0 to 1 |
| `OTEL_SDK_DISABLED` | `false` | `true` traces nothing, whatever else is set |
| `OTEL_BSP_SCHEDULE_DELAY` | `5000` | Milliseconds between exports |
| `OTEL_BSP_MAX_EXPORT_BATCH_SIZE` | `512` | Spans per export |
| `OTEL_BSP_MAX_QUEUE_SIZE` | `2048` | Spans kept while they wait for an export |
| `OTEL_EXPORTER_OTLP_TIMEOUT` | `10000` | Milliseconds an export may take |

Spans are sent as JSON. `OTEL_EXPORTER_OTLP_PROTOCOL=grpc` stops the application at startup with the fix: point the endpoint at the collector's HTTP port, 4318.

## What is traced

| Span | Kind | What it records |
| --- | --- | --- |
| `GET /orders/{id}`: a request, named by its route | server | `http.request.method`, `http.route`, `url.path`, `http.response.status_code`; a 5xx answer fails it |
| `SELECT orders`: a query, named by its operation and table | client | `db.system.name`, `db.operation.name`, `db.collection.name`, `db.query.text` with every value as `?`, rows returned |
| `cache.get`, `cache.put`, `cache.lock.acquire`, … | client | the store, the key, and for reads whether it hit |
| `orders.fulfil`: a job attempt, named by its job | consumer | the queue, the job's id, the attempt and how it ended; a child of the span that dispatched it |
| `GET`: an outgoing request | client | `url.full` with its query values hidden, `server.address`, the status; a 4xx or 5xx answer fails it |
| `reports:send`: a command | internal | its exit code |
| `sitemap.build`: a scheduled task | internal | how it ended: `ran`, `skipped` or `failed` |
| `mail.send`, `notification.send` | client, internal | the mailer and mailable; the notification and channel |
| `view.render` | internal | the Inertia page rendered on the server |
| `storage.put`, `storage.get`, … | client | the disk and the path |
| `broadcast.publish` | producer | the connection, the event and the channels |
| `workflow onboard-user`, `step send-welcome` | internal | the workflow, the run, the step and its attempt |

A request's queries, cache calls and outgoing requests are its children; so are a job's. Work outside a request, job, command, task or span of your own, such as a query while the application boots, is not traced.

Two kinds of work are never traced: the health route, which a load balancer calls every few seconds, and commands that run until they are stopped (`serve`, `dev`, `queue:work`, `schedule:work`, `reverb:start`). The jobs a worker runs and the tasks `schedule:work` starts are traced, each starting a trace of its own or continuing the one that dispatched it. A command of yours that runs until it is stopped says so with `longRunning: true` ([Console commands](console.md)).

## Across services and jobs

Traces follow the W3C trace context:

- **In.** A request with a `traceparent` header continues the caller's trace: its span is the child of the caller's, and `tracestate` is kept.
- **Out.** The [HTTP client](http-client.md) adds `traceparent` (and `tracestate`) to every request, so the service you call joins the trace.
- **Jobs.** A dispatched job carries the trace in its payload. Its attempt is the child of the span that dispatched it, on whatever worker runs it; a chain's next job is the child of the job before it.

To pass the trace to something the framework does not call, such as a child process, give it `tracing.traceparent()`:

```ts
import { execFile } from 'node:child_process'
import { tracing } from 'mimarjs/tracing'

export function convert(path: string) {
    execFile('convert', [path, `${path}.webp`], { env: { ...process.env, TRACEPARENT: tracing.traceparent() ?? '' } })
}
```

## Your own spans

`tracing.span()` runs a function in a span of its own, the child of the current one. The queries and calls it makes are its children. Outside a trace it starts one.

```ts
import { tracing } from 'mimarjs/tracing'

export async function importRows(rows: readonly string[]) {
    return tracing.span('import rows', { rows: rows.length }, async (span) => {
        let imported = 0
        for (const row of rows) if (row.trim() !== '') imported++
        span.setAttribute('imported', imported)
        return imported
    })
}
```

The span records the attributes it is given and set on it, nothing more. A function that throws fails its span with the error's message, and the error is thrown on. `tracing.current()` gives the current trace and span ids, or null outside a trace.

## Sampling

A sampled trace is recorded and exported; one that is not still passes its ids on, so the services after yours make the same choice.

| `OTEL_TRACES_SAMPLER` | Keeps |
| --- | --- |
| `parentbased_traceidratio` (the default) | What the caller chose; a trace that starts here, the share `OTEL_TRACES_SAMPLER_ARG` says (all of them by default) |
| `parentbased_always_on`, `parentbased_always_off` | What the caller chose; a trace that starts here, all or none |
| `traceidratio` | The share `OTEL_TRACES_SAMPLER_ARG` says, whatever the caller chose |
| `always_on`, `always_off` | All, or none |

The ratio samplers decide by trace id, so every service that uses the same ratio keeps the same traces. `OTEL_TRACES_SAMPLER_ARG=0.1` keeps a tenth.

## What spans leave out

Spans leave your application for a tracing service, so they hold no data your users gave you: no query values (`where email = ?`), no query-string values (`?card=REDACTED`), no user names or passwords in URLs, no email addresses, subjects or bodies, no request or response bodies. A failure of the framework's own work is described without its message, which could quote data: `database error 23505`, `HTTP 404`. A failure in your own code, a job, command, task, workflow step or span of yours, keeps its message.

Cache keys and storage paths are recorded as they are: keep personal data out of them, as you would out of a URL.

## Logs

Every log line written in a trace carries its ids, as `trace_id` and `span_id`, the names log tools look for to join a line to its trace.

## When the collector is slow or down

Spans are exported in the background, in batches. The application never waits for them. Past `OTEL_BSP_MAX_QUEUE_SIZE` waiting spans, the oldest are dropped. When exports fail, their spans are dropped. Each of these writes one warning to the log until things are well again. When the application stops, the spans still waiting are sent.

## The OpenTelemetry SDK

A team that already runs the OpenTelemetry SDK can have the framework's spans go through it instead, with the SDK's exporters, sampler and other instrumentations. A provider adds the bridge and turns the framework's exporter off:

```ts
import * as otel from '@opentelemetry/api'
import { defineProvider } from 'mimarjs'
import { openTelemetry } from 'mimarjs/tracing'

export const telemetry = defineProvider({
    name: 'telemetry',
    register(app) {
        app.tracing().withoutExporter().processor(openTelemetry(otel))
    },
})
```

Each of the framework's spans becomes a span of the SDK's tracer, under its parent's, with the SDK's ids: the ids that pass to other services and into log lines are the ones the SDK exports. Start the SDK before the application, as its guide says, with `node --import`. The framework does not depend on the SDK.

## Your own processor

A span processor receives every sampled span as it starts and ends. Register it in a provider with `app.tracing().processor(…)`, beside the exporter:

```ts
import { defineProvider } from 'mimarjs'
import { log } from 'mimarjs/log'

export const slowSpans = defineProvider({
    name: 'slow-spans',
    register(app) {
        app.tracing().processor({
            onEnd(span) {
                const milliseconds = (span.endTime ?? span.startTime) - span.startTime
                if (milliseconds > 1000) log.warning('Slow span', { name: span.name, milliseconds })
            },
        })
    },
})
```

`onStart`, `flush()` and `close()` are optional. A processor that throws is reported, and the traced work goes on.

## The channels

The framework publishes its work on Node's `diagnostics_channel` tracing channels. The tracer reads them, and so can an APM agent or your own code. Their names and what they carry are part of the public API.

| Channel | Published for | Carries |
| --- | --- | --- |
| `mimar:http.request` | each request but the health route | `request`; at the end `result`, the response |
| `mimar:db.query` | each statement | `connection`, `driver`, `operation`, `sql`, `bindings` (a count), `inTransaction`, `rows`, `durationMs`; `values` only with `APP_DEBUG` |
| `mimar:cache.operation` | each cache call | `store`, `operation`, `key`; `hit` for reads |
| `mimar:queue.job` | each job attempt | `connection`, `queue`, `name`, `id`, `attempt`, `traceparent`; at the end `outcome`, and `failure` when it failed |
| `mimar:httpClient.request` | each attempt of an outgoing request | `method`, `url`, `headers` (a `start` subscriber may add one), `attempt`; at the end `status` |
| `mimar:console.command` | each command but long-running ones | `name`, `argv`; at the end `result`, the exit code |
| `mimar:schedule.task` | each due task | `task`; at the end `outcome`, and `failure` when it failed |
| `mimar:mail.send` | each message sent | `mailer`, `message` |
| `mimar:notification.send` | each delivery | `notification`, `channel`, `recipient`, `id` |
| `mimar:view.render` | each page rendered on the server | `name`, `renderer`, `via` |
| `mimar:storage.operation` | each disk operation | `disk`, `operation`, `path` |
| `mimar:broadcast.publish` | each broadcast sent | `connection`, `event`, `channels` |
| `mimar:workflow.advance` | each advance of a run | `run`, `workflow`; at the end `outcome` |
| `mimar:workflow.step` | each step attempt | `run`, `workflow`, `step`, `attempt`; at the end `outcome` |
| `mimar:tracing.span` | each `tracing.span()` | `name`, `attributes` |

A call that throws publishes `error` with the error. Jobs, scheduled tasks and workflows handle their own failures, so theirs show in `outcome` instead, and a request's in its status.

## Testing

A processor collects the spans of a test's application:

```ts
import type { Application } from 'mimarjs'
import { createTestApp } from 'mimarjs/testing'
import type { ReadableSpan } from 'mimarjs/tracing'

export async function tracedApp(app: Application) {
    const spans: ReadableSpan[] = []
    const test = await createTestApp(app, {
        register: (registrar) => void registrar.tracing().processor({ onEnd: (span) => void spans.push(span) }),
    })
    return { test, spans }
}
```

## Reading and writing `traceparent`

`parseTraceparent(header, tracestate?)` reads a header into a `RemoteContext` (`traceId`, `spanId`, `sampled`, `traceState`), or gives `null` when the header is missing or not valid. `formatTraceparent(span)` writes one for a span. They are for code that passes a trace across something the framework does not see, such as a message broker:

```ts
import { formatTraceparent, parseTraceparent, type RemoteContext } from 'mimarjs/tracing'

export function readParent(headers: Record<string, string | undefined>): RemoteContext | null {
    return parseTraceparent(headers.traceparent, headers.tracestate)
}

export function ids(remote: RemoteContext): string {
    return formatTraceparent({ traceId: remote.traceId, spanId: remote.spanId, sampled: remote.sampled, traceState: remote.traceState })
}
```

For the current trace, `tracing.traceparent()` is the shorter way.

## Making data safe for a span

Two helpers are what the framework uses to keep data out of spans, and they work on your own attributes too. `redactedUrl(url)` removes a URL's user name, password and fragment and replaces its query values with `REDACTED`. `sanitizedSql(sql)` replaces every literal in a statement with `?`.

```ts
import { redactedUrl, sanitizedSql } from 'mimarjs/tracing'

redactedUrl('https://ada:secret@example.com/pay?card=4242#top') // 'https://example.com/pay?card=REDACTED'
sanitizedSql("select * from users where email = 'ada@example.com' and id = 7") // 'select * from users where email = ? and id = ?'
```

## Subscribing to your spans

Each `tracing.span()` is also published on `tracingSpanChannel`, with `name` and `attributes` (a `TracingSpanEvent`). A subscriber sees spans of your own code without a processor:

```ts
import { tracingSpanChannel } from 'mimarjs/tracing'

tracingSpanChannel.subscribe({
    start: () => {},
    end: () => {},
    asyncStart: () => {},
    asyncEnd: () => {},
    error: () => {},
})
```

## Sending spans yourself

The framework builds an `OtlpExporter` from the `OTEL_` variables. A package or a test that needs one of its own makes it, adds it as a processor and sends with `flush()`. `encodeSpans(resource, scope, spans)` gives the JSON body an export sends.

```ts
import { defineProvider } from 'mimarjs'
import { OtlpExporter } from 'mimarjs/tracing'

export const archive = defineProvider({
    name: 'span-archive',
    register(app) {
        app.tracing().processor(
            new OtlpExporter({
                endpoint: 'http://collector.internal:4318/v1/traces',
                headers: { 'x-team': 'shop' },
                resource: { 'service.name': 'shop' },
                scope: { name: 'shop', version: '1.0.0' },
                delay: 2000,
            }),
        )
    },
})
```

An exporter counts `exported`, `dropped` and `waiting` spans.

## What it does not do

- No metrics exporter yet: the log, the spans and `queue:monitor` give the numbers.
- No OTLP over gRPC or protobuf: collectors take JSON on their HTTP port.
- No spans for the framework's own bookkeeping, such as a worker polling its queue.

## Reference

From `mimarjs/tracing`:

| Name | What it does |
| --- | --- |
| `tracing.span(name, attributes?, work)` | Runs work in a span of your own |
| `tracing.current()` | The current trace's ids and whether it is sampled, or `null` |
| `tracing.traceparent()` | The current span's `traceparent`, or `null` |
| `tracingSpanChannel` | The `mimar:tracing.span` channel, published for each `tracing.span()` |
| `openTelemetry(api, tracer?)` | A processor that hands the framework's spans to the OpenTelemetry SDK |
| `OtlpExporter` | A processor that sends ended spans to an OTLP/HTTP collector, as JSON, in batches |
| `encodeSpans(resource, scope, spans)` | The OTLP/JSON body of an export |
| `parseTraceparent(header, tracestate?)`, `formatTraceparent(span)` | Read and write a `traceparent` header |
| `redactedUrl(url)`, `sanitizedSql(sql)` | A URL or a statement with its data removed |
| `Tracer` | Makes the application's spans from the framework's channels. The application builds one at startup; a test may build one by hand |
| `Span` | A span the tracer made: what processors receive and `tracing.span()` hands on as a `SpanHandle` |

| Type | Describes |
| --- | --- |
| `SpanHandle` | The span `tracing.span()` gives its work: `traceId`, `spanId`, `setAttribute()`, `setAttributes()` |
| `ReadableSpan` | A span as a processor reads it: name, kind, ids, times, attributes, status |
| `SpanProcessor` | A processor: `onStart?`, `onEnd`, `flush?`, `close?` |
| `SpanKind` | `'internal'`, `'server'`, `'client'`, `'producer'` or `'consumer'` |
| `SpanStatus` | How a span ended: `code` `'error'` or `'unset'`, and a short `message` |
| `Attributes`, `AttributeValue` | A span's attributes; a value is a string, number, boolean or an array of one of them |
| `RemoteContext` | A trace's position in another process: `traceId`, `spanId`, `sampled`, `traceState` |
| `TracingSpanEvent` | What `tracingSpanChannel` carries: `name` and `attributes` |
| `OtlpExporterOptions` | The options of `OtlpExporter`: `endpoint`, `headers`, `resource`, `scope`, `delay`, `maxQueue`, `maxBatch`, `timeout`, `warn`, `fetch` |
| `TracerOptions` | The options of `Tracer`: `app`, `processors`, `sampler`, `ratio`, `report` |
| `OpenTelemetryApi`, `OpenTelemetryTracer`, `OpenTelemetrySpan` | The parts of `@opentelemetry/api` the bridge uses, so the framework needs no dependency on it. You pass `@opentelemetry/api` itself |

## Coming from Laravel

Laravel leaves tracing to packages and services. Here it is built in, with OpenTelemetry's variables and names, and turned on by setting an endpoint. The spans cover what Telescope's watchers show (requests, queries, cache, jobs, mail, notifications, outgoing requests, commands, scheduled tasks), as spans a collector keeps rather than rows in your database.
