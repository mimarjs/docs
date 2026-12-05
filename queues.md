# Queues

A queue runs work later, on another process: sending mail, calling a slow service, processing an upload. A request dispatches a job and answers at once; a worker takes the job from the queue and runs it, retrying it if it fails.

A job is a value made by `defineJob`, in a file of `app/jobs/`, where it is found automatically:

```ts
// app/jobs/publish-post.ts
import { now } from 'mimar'
import { defineJob } from 'mimar/queue'
import { Post } from 'app/models/post'

export const PublishPost = defineJob({
    name: 'posts.publish',
    tries: 3,
    backoff: ['10s', '1 minute'],
    async handle(payload: { postId: number }) {
        const post = await Post.findOrFail(payload.postId)
        await post.update({ publishedAt: now() })
    },
})
```

Dispatch it with its payload. The payload's type is the one `handle` declares, and every dispatch is checked against it:

```ts
import { redirect, type HttpRequest } from 'mimar/http'
import { PublishPost } from 'app/jobs/publish-post'
import { Post } from 'app/models/post'

export async function publish(request: HttpRequest<{ post: string }>) {
    const post = await Post.fromRoute(request, 'post')
    await PublishPost.dispatch({ postId: post.id })
    return redirect(`/posts/${post.slug}`)
}
```

`await PublishPost.dispatch(…)` gives the job's id. Then run a worker: `npx mimar queue:work`.

Until a database is configured, and in tests, `QUEUE_CONNECTION` is `sync`: a dispatch runs the job at once, in the same process, so it works before there is anything to run a worker on.

## Defining jobs

| Option | Default | Meaning |
| --- | --- | --- |
| `name` | required | The job's identity, stored with each queued job. Renaming it orphans the jobs already queued, so it is written out, never taken from the file name. Two jobs with one name stop the application at startup. |
| `queue`, `connection` | the connection's queue (`default`), `QUEUE_CONNECTION` | Where it goes unless the dispatch says otherwise |
| `tries` | `1` | Attempts in all |
| `backoff` | none | The wait before each retry: one duration, or one per retry (`['10s', '1 minute']`), the last repeating |
| `timeout` | `60s` | How long an attempt may run; see [Timeouts](#timeouts) |
| `retryUntil` | none | Gives up this long after the first dispatch, whatever `tries` says |
| `maxExceptions` | `tries` | Fails after this many errors, even with attempts left |
| `uniqueFor`, `uniqueBy(payload)` | none | Skips a dispatch while a job like it is queued; see [Unique jobs](#unique-jobs) |
| `middleware` | `[]` | Run around `handle`; see [Job middleware](#job-middleware) |
| `handle(payload, job)` | required | The work |
| `failed(payload, error)` | none | Runs once, when the job fails for good |

`job`, the second argument of `handle`, has the attempt: `id`, `name`, `attempt` (from 1), `maxTries`, `queue`, `connection`, `signal`, `release(delay)` and `fail(error)`.

The options belong to the definition, not to the queued job: a deploy that changes `tries` or `backoff` changes them for the jobs already waiting too.

`uniqueBy`, `middleware` and `failed` get the payload's type from `handle` when they come after it; before it, annotate their parameter.

## Dispatching

<!-- snippet -->
```ts
await PublishPost.dispatch({ postId: 1 })                                  // the job's id
await PublishPost.dispatch({ postId: 1 }).delay('10 minutes')              // not before 10 minutes from now
await PublishPost.dispatch({ postId: 1 }).onQueue('high').onConnection('database')
await PublishPost.dispatchSync({ postId: 1 })                              // now, in this process; its error is thrown
```

The chained calls apply before the job is sent, which happens once the current code yields. A job with no payload, or a `null` one, is dispatched with none: `Cleanup.dispatch()`.

**Inside a database transaction, the job is queued when the transaction commits, and dropped if it rolls back**, on every connection. A worker never sees a row its dispatcher had not committed, and a job is never queued for work that was undone. `.beforeCommit()` queues it at once instead, for the rare job that must go regardless.

A job the application has not registered (not in `app/jobs/`, not added with `app.add()`) is refused at dispatch, since no worker would know it.

## Payloads

A payload is plain data, stored as JSON: `null`, booleans, numbers, strings, arrays, plain objects, and `Temporal` values, which come back as the same kind of value. Anything else is refused at dispatch, with the path to it:

```text
The payload of the job "posts.publish" is not plain data: `post` is a Post model. Job payloads must be plain
data. Pass `post.id` and load the model inside the job.
```

A model is refused because the job should see the row as it is when it runs, not as it was when it was dispatched; and a row deleted in between becomes an explicit `findOrFail` failure. Functions and class instances are refused too, since a worker cannot rebuild them.

## What a job runs in

Each attempt runs in a scope of its own (kind `job`), like a request: the context values the dispatching code set with `context.set()` are restored, and those set with `context.setHidden()` too (they travel encrypted with `APP_KEY`). There is no signed-in user: pass the user's id in the payload.

## Retries and failures

Throwing from `handle` ends the attempt. While attempts are left, the job goes back on its queue and runs again after its `backoff`; then it fails for good.

<!-- snippet -->
```ts
async handle(payload: { url: string }, job) {
    const response = await fetch(payload.url, { signal: job.signal })
    if (response.status === 429) return job.release('1 minute')   // again later: an attempt, not an error
    if (response.status === 410) return job.fail(new Error('Gone')) // fails for good now, without retries
    ...
}
```

A job fails for good when its attempts run out, when it has thrown `maxExceptions` errors, when `retryUntil` has passed, or when it calls `job.fail()`. Then its `failed` hook runs once, and it is recorded in the `failed_jobs` table with its payload and the error, for `queue:failed` and `queue:retry`. Every error is also [reported](errors.md).

A job whose name no worker knows (renamed, or dispatched by a newer release) fails for good too, with a message naming the version the worker runs; it is never dropped silently. Deploy the code that defines it, then `queue:retry` it.

## Timeouts

JavaScript cannot stop running code from outside, so a timeout has two layers:

1. At `timeout`, `job.signal` aborts. The framework's database queries in the job stop with it, and so does anything else given the signal, like `fetch` above. The attempt is recorded as timed out and retried like any error.
2. If the handler still has not returned `QUEUE_TIMEOUT_GRACE` (`10s`) later, it is hung: the worker records the attempt as failed, gives its other jobs the grace to finish, and exits with code 1 for its supervisor to restart it.

When the job blocks the event loop itself, with a tight CPU loop, no timer can run. A watchdog on a separate thread sees that the loop has stopped past the job's timeout and the grace, and kills the process; the job is then retried after `QUEUE_RETRY_AFTER`. CPU-heavy work belongs on a queue of its own with `--concurrency=1`, or in a `worker_threads` task the job starts.

## Unique jobs

<!-- snippet -->
```ts
export const SyncAccount = defineJob({
    name: 'accounts.sync',
    uniqueFor: '1 hour',
    async handle(payload: { accountId: number }) { … },
    uniqueBy: (payload) => payload.accountId,
})

await SyncAccount.dispatch({ accountId: 7 })   // the job's id
await SyncAccount.dispatch({ accountId: 7 })   // null: one is already queued
```

A unique job takes a [cache lock](cache.md#locks) when it is dispatched, and frees it when it is done or fails for good; `uniqueFor` is how long the lock lasts if its worker dies. The lock is in the default cache store, so the store must be one that every process sees (`file`, `database`, `redis`) for jobs dispatched from several processes.

## Connections and drivers

| `QUEUE_CONNECTION` | Keeps jobs |
| --- | --- |
| `sync` | Nowhere: runs the job inside `dispatch`, once, and throws its error to the dispatcher after its `failed` hook. Default with no database, and in tests. |
| `database` | In the `jobs` table. Default once a database is configured. |
| `null` | Nowhere: discards the job |

Make the database driver's tables in a [migration](migrations.md):

```ts
import { queue } from 'mimar/queue'
import { defineMigration } from 'mimar/schema'

export default defineMigration(async () => {
    await queue.createTables()
})
```

`queue.createTables()` makes `jobs` (`DB_QUEUE_TABLE`), `failed_jobs` (`QUEUE_FAILED_TABLE`) and `job_batches` on `DB_QUEUE_CONNECTION`, or on the migration's connection when that is unset.

A worker reserves jobs in one short transaction: it selects due jobs with `for update skip locked` on PostgreSQL and MySQL, so two workers never take one job, or under SQLite's write lock; then it marks them reserved. A reserved job that is neither finished nor put back within `QUEUE_RETRY_AFTER` (`90s`) is taken to be lost, its worker dead, and is reserved again. So `QUEUE_RETRY_AFTER` must be longer than any job's timeout plus the grace: the application refuses to start when a job's `timeout` would outlast it.

## Running workers

```bash
npx mimar queue:work [connection] [--queue=high,default] [--concurrency=4] [--sleep=3] [--max-jobs=1000] [--max-time=3600] [--stop-when-empty]
```

A worker is one process running up to `--concurrency` jobs at once, as async tasks. It takes jobs from the queues in the order given, so `high` is emptied before `default`. With nothing to do it waits `--sleep` seconds before looking again. It also runs the application's ticks meant for workers (`tick(name, interval, run, { on: 'worker' })`).

- **Stopping.** On `SIGTERM` or Ctrl+C a worker takes no more jobs, and gives the ones running `SERVER_SHUTDOWN_TIMEOUT` (`20s`) to finish. Past that their `job.signal` aborts and they go back on the queue without using an attempt.
- **Deploying.** `npx mimar queue:restart` asks every worker to stop after its current jobs; its supervisor starts it again on the new code. The signal is kept in the default cache store, so it reaches workers in other processes only with a store they share.
- **Supervising.** Run workers under systemd, Supervisor, a container orchestrator, or anything that restarts a process that exits. `--max-jobs` and `--max-time` make a worker exit and be restarted from time to time, which bounds slow memory growth.

`npx mimar dev` does not start a worker yet: run `queue:work` next to it, or keep `QUEUE_CONNECTION=sync` in development.

## Commands

| Command | Does |
| --- | --- |
| `npx mimar queue:work` | Runs jobs; see above |
| `npx mimar queue:restart` | Asks every worker to stop after its current jobs |
| `npx mimar queue:failed [--json]` | Lists the jobs that failed for good, the most recent first |
| `npx mimar queue:retry <id,…\|all>` | Queues failed jobs again, with their errors forgotten |
| `npx mimar queue:forget <id>` | Deletes one failed job's record |
| `npx mimar queue:flush` | Deletes every failed job's record |
| `npx mimar queue:prune-failed [--hours=24]` | Deletes the records older than that |
| `npx mimar queue:clear [queue] [--connection=…]` | Deletes the jobs waiting on a queue; jobs running finish |
| `npx mimar queue:pause [queue]`, `queue:continue [queue]` | Stops workers taking jobs from a queue, and lets them again. Dispatching to a paused queue still works. |
| `npx mimar queue:monitor [queues] [--json]` | How many jobs each queue holds, and whether it is paused; `connection:queue` names another connection |

`queue:flush` and `queue:clear` ask before running in production; `--force` runs them without asking. The same operations are on the `queue` helper: `queue.size(name?)`, `queue.clear(name?)`, `queue.pause(name?)`, `queue.resume(name?)`, `queue.restart()`, `queue.failed()` and `queue.retry(id)`.

## Job middleware

Middleware runs around `handle`. It calls `next()` to run the job, or returns without calling it to skip this attempt, usually after `job.release(delay)`:

```ts
import { defineJob, rateLimited, throttlesExceptions, withoutOverlapping } from 'mimar/queue'

export const SyncInvoices = defineJob({
    name: 'invoices.sync',
    tries: 25,
    retryUntil: '1 hour',
    async handle(payload: { customerId: number }) {
        void payload
    },
    middleware: [
        withoutOverlapping((payload) => payload.customerId, { releaseAfter: '30s' }),
        rateLimited('billing-api', { perMinute: 60 }),
        throttlesExceptions(5, '10 minutes'),
    ],
})
```

| Middleware | Does |
| --- | --- |
| `withoutOverlapping(key?, { releaseAfter, expireAfter })` | Runs one job of its kind at a time, per key when given. A job that finds another running is released for `releaseAfter` (`0s`). The lock frees itself after `expireAfter` (`1 hour`) if its worker dies. |
| `rateLimited(key, limit)` | Runs at most `limit` jobs on `key` (`{ perMinute: 60 }`, as in [rate limiting](rate-limiting.md)); a job over it is released until an attempt is free |
| `throttlesExceptions(max, period)` | After `max` errors within `period`, as when the service the job calls is down, releases the job until the period ends instead of running it. A success forgets the errors. |

A released attempt counts against `tries`, so a job with middleware like this needs enough `tries`, or a `retryUntil`. Each keeps its state in the default cache store, so it holds across workers when the store is shared.

Your own middleware is a function `(job, next, payload) => Promise<void>`.

## Settings

| Variable | Default | Meaning |
| --- | --- | --- |
| `QUEUE_CONNECTION` | `database` once a database is configured, else `sync`; `sync` in tests | The default connection |
| `QUEUE_RETRY_AFTER` | `90s` | How long a reserved job may go unfinished before it is taken to be lost and reserved again |
| `QUEUE_TIMEOUT_GRACE` | `10s` | How long past its timeout a job may run before it is hung |
| `DB_QUEUE_CONNECTION` | the default connection | The `database` driver's connection, and the failed jobs' |
| `DB_QUEUE_TABLE` | `jobs` | The `database` driver's table |
| `QUEUE_FAILED_TABLE` | `failed_jobs` | Where failed jobs are recorded |

An unknown `QUEUE_CONNECTION` or driver, a `DB_QUEUE_CONNECTION` that is not a database connection, and a job whose timeout outlasts `QUEUE_RETRY_AFTER` each stop the application at startup, saying what to change.

## Your own driver

A package adds a driver from its service provider. The driver implements `QueueDriver` from `mimar/queue`: it stores, reserves, acknowledges and releases jobs; the worker owns retries, backoff, timeouts and failure records.

<!-- snippet -->
```ts
app.queue().extend('rabbitmq', (context) => new RabbitQueueDriver(context.config, context.clock))
```

Check it with the conformance suite, which runs the `database` driver on SQLite, PostgreSQL and MySQL through the same tests, eight workers reserving at once among them:

<!-- snippet -->
```ts
import { testQueueDriver } from 'mimar/testing/conformance'

testQueueDriver('rabbitmq', (context) => new RabbitQueueDriver(context.config, context.clock))
```

## Watching jobs

Every attempt is traced on the diagnostics channel `mimar:queue.job`, with the connection, queue, job name, id and attempt, and once it ends, its outcome: `done`, `released`, `failed`, `timed-out` or `hung`.

<!-- snippet -->
```ts
import diagnostics from 'node:diagnostics_channel'

diagnostics.tracingChannel('mimar:queue.job').subscribe({
    asyncEnd: (event) => console.log(event.name, event.attempt, event.outcome),
})
```

## Testing

Tests run on the `sync` connection, so a feature test that dispatches a job runs it, and most tests need nothing more. To check what was dispatched without running it, fake the queue:

<!-- snippet -->
```ts
import { queue } from 'mimar/queue'
import { PublishPost } from 'app/jobs/publish-post'
import { test } from 'app/tests/setup'

test('publishing queues the job', async (app) => {
    const queued = queue.fake()             // or queue.fake([PublishPost]) to fake only some
    await app.post('/posts/hello/publish')
    queued.assertDispatched(PublishPost, (payload) => payload.postId === 1)
    queued.assertDispatchedTimes(PublishPost, 1)
})
```

`assertNotDispatched(job, check?)` and `assertNothingDispatched()` check the opposite; `queued.dispatched(job)` lists the dispatches, each with its payload, connection, queue and delay. The fake belongs to the test's application and ends with it.

To test the worker itself, set `QUEUE_CONNECTION=database` in the test's environment and run it until the queue is empty: `await app.work({ stopWhenEmpty: true })`. Move time with `app.travel('10 minutes')` to reach a delayed job or a backoff.

## What it does not do

- Only the `sync`, `database` and `null` drivers in this version: no Redis or SQS driver yet, and no job chains or batches.
- No queue events (`JobProcessing`, `JobFailed`…) to listen to; the diagnostics channel above is the way to watch jobs.
- No closures as jobs: a job is a definition with a name, so a worker can find it.
- No dashboard like Horizon. `queue:monitor --json` gives the sizes to a monitoring tool.

## Coming from Laravel

A job is `defineJob({ name, handle })` instead of a class, and its payload is plain data instead of serialized models: pass ids and load the rows in the job. The options keep Laravel's names (`tries`, `backoff`, `timeout`, `retryUntil`, `maxExceptions`, `uniqueFor`), with durations instead of seconds. Dispatching inside a transaction always waits for the commit, as Laravel's `after_commit` does. A worker runs several jobs at once with `--concurrency` instead of one per process, and since a timeout cannot kill a running function, a job past its timeout and the grace ends its worker. The commands have Laravel's names.
