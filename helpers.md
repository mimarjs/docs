# Helpers

Small functions you reach for in every application: turning text into a slug or a class name, reading the time in a way a test can move, and running work that may fail, hang or need to run many times at once. They come from three imports: `mimarjs/str` for text, `mimarjs/time` for the clock and durations, and `mimarjs/task` for retries, timeouts, limited concurrency and repeating work.

```ts
import { slug } from 'mimarjs/str'
import { retry } from 'mimarjs/task'
import { ago, now } from 'mimarjs/time'

export async function publish(title: string, send: (path: string) => Promise<void>) {
    const path = `/posts/${slug(title)}`
    await retry({ times: 3, backoff: '1s' }, () => send(path))
    return `${path} published ${ago(now())}`
}
```

## Strings

```ts
import { camel, kebab, limit, matches, snake, studly, title } from 'mimarjs/str'

snake('publishedAt') // 'published_at'
kebab('published_at') // 'published-at'
camel('published_at') // 'publishedAt'
studly('blog_post') // 'BlogPost'
title('the quick brown fox') // 'The Quick Brown Fox'
limit('A long headline for a short card', 15) // 'A long headline…'
matches('admin/*', 'admin/users/4') // true
```

The case helpers split text into words at anything that is not a letter or a digit and at a lower-to-upper change (`publishedAt` is two words), then join them again. Accents are removed, so `'Crème brûlée'` becomes `'creme-brulee'`. There is no pluralizer: nothing in Mimar derives a name by pluralizing, so you never need one to follow a convention.

### Slugs

`slug(text)` gives the lower-case, hyphenated form for a URL. Give a second argument for another separator: `slug('Hello World!', '_')` is `'hello_world'`.

```ts
import { slug } from 'mimarjs/str'

slug('Hello World!') // 'hello-world'
slug('Crème brûlée, 2 ways') // 'creme-brulee-2-ways'
```

### Shortening and hiding text

`limit(text, length, end)` cuts to `length` characters (the ending does not count) and adds `end`, which is `…` unless you pass another. Text that already fits comes back unchanged. It counts characters, not bytes, so an emoji is one.

`mask(text, character, start, length)` replaces characters from `start`; a negative `start` counts from the end, and without `length` it runs to the end of the text.

```ts
import { limit, mask } from 'mimarjs/str'

limit('Mimar is a web framework', 10, '...') // 'Mimar is a...'
mask('4242424242424242', '*', 0, 12) // '************4242'
mask('ada@example.com', '*', -11) // 'ada@***********'
mask('ada@example.com', '*', 3) // 'ada************'
```

### Identifiers

```ts
import { random, ulid, uuid } from 'mimarjs/str'

const token = random() // 32 URL-safe characters
const short = random(8)
const id = uuid() // version 7 UUID
const sortable = ulid() // 26 characters
```

`random(length)` is made from the system's secure random source, so it is fit for a token. `uuid()` and `ulid()` start with the time, so rows inserted later sort later, which keeps a database index compact. Pass a millisecond timestamp to make one for a given moment: `uuid(post.createdAtMs)`.

These three read the system's random source, so a workflow's code may not call them outside a step; make the value inside a step, so a replay sees the same one (see [Workflows](workflows.md)).

### Matching

`matches(pattern, value)` tests `value` against a pattern in which `*` stands for any run of characters. Give an array to match any of several patterns.

```ts
import { matches } from 'mimarjs/str'

matches('admin/*', 'admin/users') // true
matches(['posts.*', 'comments.*'], 'comments.index') // true
matches('*.png', 'logo.svg') // false
```

### Escaping HTML

`escapeHtml(text)` replaces `&`, `<`, `>`, `"` and `'` so text can sit inside HTML or an attribute. Views escape for you; use this when you build HTML by hand, in an email body or a response written as a string.

```ts
import { escapeHtml } from 'mimarjs/str'

escapeHtml('<b>"Tom & Jerry"</b>') // '&lt;b&gt;&quot;Tom &amp; Jerry&quot;&lt;/b&gt;'
```

## Time

Mimar reads "now" from the application's clock, never from `Date`. In production that is the real time. In a test it is a clock the test can move, so code that depends on the time can be tested without waiting. Time values are `Temporal` objects (`Temporal.Instant`, `Temporal.PlainDate`, `Temporal.Duration`), which are built into Node.

```ts
import { ago, now, today } from 'mimarjs/time'

export function describe() {
    const at = now() // Temporal.Instant
    const date = today() // Temporal.PlainDate in APP_TIMEZONE
    const tokyo = today('Asia/Tokyo')
    return { at: at.toString(), date: date.toString(), tokyo: tokyo.toString(), since: ago(at.subtract({ hours: 2 })) }
}
```

`now()` and `today()` need a running application: they work in a request, a job, a command or a test, and throw outside one. `today()` uses the zone in `APP_TIMEZONE` unless you pass one.

### Durations

Anywhere the framework takes a duration (a cache lifetime, a retry delay, a tick interval) you can write it as a string or pass a `Temporal.Duration`. The strings are a number and a unit, with or without a space: `'500ms'`, `'10s'`, `'5m'`, `'2h'`, `'1d'`, `'1w'`, `'5 minutes'`, `'1 hour'`. Days and weeks are exact multiples of 24 hours, never calendar days.

```ts
import { duration, milliseconds } from 'mimarjs/time'

const wait = duration('90s') // Temporal.Duration, PT1M30S
const ms = milliseconds('2 minutes') // 120000
const same = milliseconds(Temporal.Duration.from({ minutes: 2 })) // 120000
```

`duration()` and `milliseconds()` refuse a string they cannot read with `E_INVALID_DURATION`. A `Temporal.Duration` with months or years has no fixed length, so `milliseconds()` refuses it with `E_CALENDAR_DURATION`; use days or weeks.

### Saying it in words

`humanize()` turns a duration into the largest whole unit, rounded down. `{ exact: true }` lists every unit down to milliseconds. `ago()` describes a past or future instant relative to `now()`, or to a moment you give as the second argument.

```ts
import { ago, humanize, now } from 'mimarjs/time'

humanize('90s') // '1 minute'
humanize('500ms') // 'less than a second'
humanize('90s', { exact: true }) // '1 minute 30 seconds'
ago(now().subtract({ minutes: 5 })) // '5 minutes ago'
ago(now().add({ days: 2 })) // 'in 2 days'
ago(now()) // 'just now'
```

### Dates from libraries

Some libraries want a `Date` or hand you one. `toDate(instant)` and `fromDate(date)` convert, and `fromDate` throws `E_INVALID_DATE` for an invalid `Date`.

```ts
import { fromDate, now, toDate } from 'mimarjs/time'

const legacy: Date = toDate(now())
const instant = fromDate(new Date('2026-12-01T09:00:00Z'))
```

### Moving the clock in a test

A test's application has its own `TestClock`. You usually reach it through the test application, as `app.freezeTime()`, `app.travel('25 hours')` and `app.travelBack()`; [Testing](testing.md) shows them in a whole test. `now()`, `today()`, `ago()` and `task.sleep()` all follow it.

A `TestClock` can also be made on its own, which is how you test code that takes a clock:

```ts
import { clockIsFrozen, TestClock } from 'mimarjs/time'

const clock = new TestClock()
clock.freeze(Temporal.Instant.from('2026-12-01T09:00:00Z'))
clock.travel('25 hours')
clock.now().toString() // '2026-12-02T10:00:00Z'
clock.frozen // true
clock.travelTo(Temporal.Instant.from('2027-01-01T00:00:00Z')) // time runs on from here, unless frozen
clock.travelBack() // back to real time
```

`travel()` accepts a negative duration to go back. `clockIsFrozen()` tells code running in an application whether its clock is a frozen test clock, which is what makes `task.sleep()` return at once.

## Tasks

`mimarjs/task` has the helpers for work that waits, fails or runs in bulk. The four main ones are also on one object, `task`: `task.sleep`, `task.retry`, `task.timeout` and `task.map`.

### Waiting

```ts
import { task } from 'mimarjs/task'

await task.sleep('2s')
```

`sleep()` stops early, with the abort reason, when the unit of work it runs in ends (a request whose client left, a job that was cancelled), so a sleeping handler does not hold on after nobody needs it. Under a frozen test clock it returns at once and moves the clock forward by that time instead, so a test never waits.

### Retrying

`retry()` runs the work until it succeeds or `times` attempts have failed, and then throws the last error. `times` counts the first attempt. The work receives the attempt number, starting at 1.

```ts
import { retry } from 'mimarjs/task'

declare function callPaymentApi(attempt: number): Promise<{ id: string }>
declare class RateLimited extends Error {}

const payment = await retry(
    {
        times: 4,
        backoff: ['1s', '5s', '30s'], // one delay per retry; the last one repeats
        when: (error) => error instanceof RateLimited, // anything else fails at once
    },
    (attempt) => callPaymentApi(attempt),
)
```

`backoff` is one duration, or a list with one duration per retry. Without it, retries follow at once. Without `when`, every error is retried. `times` under 1 throws `E_INVALID_RETRY`. Retry only work that is safe to repeat; for a payment, send an idempotency key.

### Timeouts

`timeout(limit, work)` gives the work a signal that aborts after `limit`, and rejects with `TaskTimeoutError` (code `E_TASK_TIMEOUT`) if the work has not finished by then. Pass the signal on, to `fetch` for example, so the work really stops rather than carrying on unseen.

```ts
import { TaskTimeoutError, timeout } from 'mimarjs/task'

export async function fetchRates(): Promise<unknown> {
    try {
        return await timeout('3s', async (signal) => {
            const response = await fetch('https://rates.example.com/latest', { signal })
            return response.json()
        })
    } catch (error) {
        if (error instanceof TaskTimeoutError) return null
        throw error
    }
}
```

### Many at a time

`map(items, { concurrency }, work)` runs the work for every item, at most `concurrency` at a time, and returns the results in the items' order. The first failure stops new work from starting, aborts the signal given to the work still running, and is thrown. A `concurrency` under 1 throws `E_INVALID_CONCURRENCY`.

```ts
import { map } from 'mimarjs/task'

export async function pageSizes(urls: string[]): Promise<number[]> {
    return map(urls, { concurrency: 5 }, async (url, signal) => {
        const response = await fetch(url, { signal })
        return (await response.text()).length
    })
}
```

### Repeating work

`tick(name, interval, run, options)` describes a small job that repeats while the application runs, such as flushing buffered metrics. Add it in a provider with `app.add()`. Unlike a [schedule](scheduling.md), a tick has no calendar: it runs every `interval` after the last run finished, so it never overlaps itself, in each process that runs it. Each run is a scope of its own, and a failure is reported without stopping the loop.

```ts
import { tick } from 'mimarjs/task'

declare function flushMetrics(): Promise<void>

export const flush = tick('flush-metrics', '10s', flushMetrics, { on: 'server', runOnShutdown: true })
```

`on` chooses the processes that run it: `'server'`, `'worker'` or `'all'` (the default). `runOnShutdown` runs it once more during graceful shutdown, so buffered data is not lost. A bad `interval` throws when `tick()` is called, where the mistake is.

For a package that builds on this: `isTick(value)` tells a tick from other definitions, and `TickRunner` is what the server and the worker use to run an application's ticks (`new TickRunner(app, ticks, role)`, then `start()` and `stop()`). An application does not call it.

## Reference

From `mimarjs/str`:

| Name | What it does |
| --- | --- |
| `slug(text, separator?)` | Lower-case words joined by `-` (or `separator`), accents removed |
| `snake(text)` | `'publishedAt'` becomes `'published_at'` |
| `kebab(text)` | `'published_at'` becomes `'published-at'` |
| `camel(text)` | `'published_at'` becomes `'publishedAt'` |
| `studly(text)` | `'blog_post'` becomes `'BlogPost'` |
| `title(text)` | Capitalizes each word: `'The Quick Brown Fox'` |
| `limit(text, length, end?)` | Cuts to `length` characters and adds `end` (default `…`) when it cut |
| `mask(text, character, start, length?)` | Replaces characters from `start` (negative counts from the end) |
| `random(length?)` | A random string of URL-safe characters, 32 by default |
| `uuid(timestamp?)` | A version 7 UUID, time-ordered |
| `ulid(timestamp?)` | A 26-character ULID, time-ordered |
| `matches(pattern, value)` | Whether `value` fits a pattern (or any of an array) where `*` matches any run of characters |
| `escapeHtml(text)` | Escapes `&`, `<`, `>`, `"` and `'` |

From `mimarjs/time`:

| Name | What it does |
| --- | --- |
| `now()` | The current `Temporal.Instant`, from the application's clock |
| `today(timeZone?)` | Today's `Temporal.PlainDate` in `timeZone` or `APP_TIMEZONE` |
| `duration(input)` | A duration string or `Temporal.Duration` as a `Temporal.Duration` |
| `milliseconds(input)` | A duration's length in milliseconds; refuses months and years |
| `humanize(input, options?)` | `'2 hours'`; with `{ exact: true }`, every unit |
| `ago(instant, from?)` | `'5 minutes ago'`, `'in 2 days'` or `'just now'`, measured from `now()` |
| `toDate(instant)` | A `Date`, for libraries that need one |
| `fromDate(date)` | A `Temporal.Instant` from a `Date` |
| `TestClock` | A clock a test can move: `travel()`, `travelTo()`, `freeze()`, `travelBack()`, `frozen` |
| `clockIsFrozen()` | Whether the current application's clock is a frozen test clock |

| Type | Describes |
| --- | --- |
| `DurationInput` | A duration as the helpers take it: `'500ms'`, `'5 minutes'` or a `Temporal.Duration` |
| `DurationUnit` | The short units: `'ms'`, `'s'`, `'m'`, `'h'`, `'d'`, `'w'` |
| `DurationWord` | The long units: `'millisecond'`, `'second'`, `'minute'`, `'hour'`, `'day'`, `'week'` |
| `SizeInput` | A size in bytes: a number, or `'512kb'`, `'2mb'`, `'1gb'` |

From `mimarjs/task`:

| Name | What it does |
| --- | --- |
| `task` | The four helpers as one object: `task.sleep`, `task.retry`, `task.timeout`, `task.map` |
| `sleep(time)` | Waits; ends early when the unit of work ends; returns at once under a frozen test clock |
| `retry(options, work)` | Runs the work until it succeeds or `times` attempts have failed |
| `timeout(limit, work)` | Aborts the work's signal after `limit` and rejects with `TaskTimeoutError` |
| `map(items, { concurrency }, work)` | Runs the work for every item, a few at a time, results in order |
| `tick(name, interval, run, options?)` | A small repeating task, added with `app.add()` |
| `TaskTimeoutError` | What `timeout()` rejects with (code `E_TASK_TIMEOUT`) |
| `isTick(value)` | Whether a value is a tick definition |
| `TickRunner` | Runs ticks for one application in one role. For the server and worker; an application does not call it |

| Type | Describes |
| --- | --- |
| `RetryOptions` | The first argument of `retry()`: `times`, `backoff`, `when` |
| `TickOptions` | The last argument of `tick()`: `on`, `runOnShutdown` |
| `TickDefinition` | What `tick()` returns |

## Coming from Laravel

`Str` becomes plain functions: `Str::slug()`, `Str::snake()`, `Str::camel()`, `Str::studly()`, `Str::title()`, `Str::limit()`, `Str::mask()`, `Str::random()`, `Str::uuid()`, `Str::ulid()` and `Str::is()` are `slug`, `snake`, `camel`, `studly`, `title`, `limit`, `mask`, `random`, `uuid`, `ulid` and `matches`, imported from `mimarjs/str`. There is no fluent `Str::of()` chain and no `Str::plural()`; call the functions one inside the next. `e()` is `escapeHtml`.

Where Laravel uses Carbon, Mimar uses the standard `Temporal` types, and `now()` and `today()` return those: `now()` is an instant, not a mutable object, and you add time with `now().add({ days: 2 })`. `Carbon::setTestNow()` and `travel()` are the test clock (`app.freezeTime()`, `app.travel()`), which belongs to one test's application, so tests do not affect each other. `diffForHumans()` is `ago()`, and `CarbonInterval` is a duration string or a `Temporal.Duration`.

`retry()` and `sleep()` are the same idea as Laravel's `retry()` and `Sleep::for()`. `Sleep::fake()` has no counterpart because the frozen test clock already makes `task.sleep()` instant. `Concurrency::run` is closest to `task.map()`, `Http::timeout()` to `timeout()`, and a `tick` to a schedule entry that runs every few seconds.
