# Queues

A queue runs work later, on another process: sending mail, calling a slow service, processing an upload. A request dispatches a job and answers at once; a worker takes the job from the queue and runs it, retrying it if it fails.

A job is a value made by `defineJob`, in a file of `app/jobs/`, where it is found automatically:

```ts
// app/jobs/publish-post.ts
import { now } from 'mimarjs'
import { defineJob } from 'mimarjs/queue'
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

`npx mimar make:job publish-post --name=posts.publish` writes such a file. Dispatch it with its payload. The payload's type is the one `handle` declares, and every dispatch is checked against it:

```ts
import { redirect, type HttpRequest } from 'mimarjs/http'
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

`job`, the second argument of `handle`, has the attempt: `id`, `name`, `attempt` (from 1), `maxTries`, `queue`, `connection`, `batchId` (see [Batches](#batches)), `signal`, `release(delay)` and `fail(error)`.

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

`PublishPost.with({ postId: 1 })` pairs a job with its payload, checked as a dispatch is, without dispatching it. [Chains](#chains), [batches](#batches) and `queue.bulk()` take these pairs. `queue.bulk()` queues many jobs in one write per queue, and gives their ids:

<!-- snippet -->
```ts
const ids = await queue.bulk(posts.map((post) => PublishPost.with({ postId: post.id })))
```

## Payloads

A payload is plain data, stored as JSON: `null`, booleans, numbers, strings, arrays, plain objects, and `Temporal` values, which come back as the same kind of value. Anything else is refused at dispatch, with the path to it:

```text
The payload of the job "posts.publish" is not plain data: `post` is a Post model. Job payloads must be plain
data. Pass `post.id` and load the model inside the job.
```

A model is refused because the job should see the row as it is when it runs, not as it was when it was dispatched; and a row deleted in between becomes an explicit `findOrFail` failure. Functions and class instances are refused too, since a worker cannot rebuild them.

A stored job takes at most 16 MB, its payload and context included. A larger one is refused when it is dispatched, inside a transaction too, with `JobTooLargeError` (`E_JOB_TOO_LARGE`) naming the job and its size, and nothing is queued: pass ids, and load the records inside the job. The `sync` and `null` connections and `queue.fake()` store nothing, so they take any size.

## What a job runs in

Each attempt runs in a scope of its own (kind `job`), like a request: the context values the dispatching code set with `context.set()` are restored, and those set with `context.setHidden()` too (they travel encrypted with `APP_KEY`). There is no signed-in user: pass the user's id in the payload.

Stored jobs are not signed or encrypted as a whole. Whoever can write to the queue's store (the jobs table, the Redis list, the SQS queue) can run any job the application registers, with any payload and any plain context values. So the store must be writable by the application alone, and a job treats its payload as input: check that the ids it is given may be acted on. Context values set with `context.set()` travel readable and unsigned; only those set with `context.setHidden()` are encrypted, and so cannot be changed on the way. The framework decides nothing from a context value: in a job it writes the plain ones into each log line, under `extra`, and passes them on to the jobs and workflow runs the job starts. The signed-in user and the locale are not context values. A value your own code decides access by, such as a tenant's id, belongs in `context.setHidden()`.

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

A unique job takes a [cache lock](cache.md#locks) when it is dispatched, and frees it when it is done or fails for good; `uniqueFor` is how long the lock lasts if its worker dies. The worker works the lock's key out again from the job's `uniqueBy` and payload, so a job frees only its own lock. After a deploy that changes `uniqueBy`, the locks of jobs queued before it no longer match, and expire after `uniqueFor`. The lock is in the default cache store, so the store must be one that every process sees (`file`, `database`, `redis`) for jobs dispatched from several processes.

## Chains

A chain runs jobs one after another, each queued once the one before it is done:

<!-- snippet -->
```ts
await queue
    .chain([TranscodeVideo.with({ videoId }), PublishVideo.with({ videoId }), NotifySubscribers.with({ videoId })])
    .catch(ReportFailedVideo.with({ videoId }))
    .dispatch()
```

When a job of the chain fails for good, the jobs after it are dropped and the `catch` job is dispatched. Each job runs in the dispatcher's context, as a single job does. `.onQueue()` and `.onConnection()` apply to every job of the chain, and `.delay()` to its first. Without them, each job goes where it would go on its own. `dispatch()` gives the first job's id. The rest of the chain travels with the job, so a chain needs no table and works on every driver.

On the `sync` connection the chain runs at once. A failure runs the `catch` job, then is thrown to the dispatcher.

## Batches

A batch runs jobs side by side and keeps count of them. Use it for work split into many pieces, like the rows of an import:

<!-- snippet -->
```ts
const batch = await queue
    .batch(rows.map((row) => ImportRow.with({ importId, row })))
    .name('import')
    .then(ImportDone.with({ importId }))        // every job succeeded
    .catch(ImportFailed.with({ importId }))     // the first job that failed for good
    .finally(CleanUpImport.with({ importId }))  // every job ran, whatever happened
    .dispatch()

const now = await queue.findBatch(batch.id)    // later, from a progress page: null once pruned
now?.progress                                  // 0 to 100
```

`then`, `catch` and `finally` are jobs, not functions, so any worker can run them. They are dispatched in the context of the job that set them off, and `job.batchId` gives them the batch's id, as it does the batch's own jobs.

**The first job that fails for good cancels the batch.** The jobs that have not started are skipped, `catch` is dispatched, and `finally` comes once every job is accounted for. With `.allowFailures()` the other jobs run on instead. Either way, `then` is dispatched only when every job has succeeded. A failed job that succeeds after `queue:retry` counts as done, and can complete the batch.

A `Batch` has `id`, `name`, `total`, `pending`, `failed`, `processed`, `progress`, `failedJobIds`, `finished`, `cancelled`, `hasFailures`, `createdAt`, `cancelledAt` and `finishedAt`. `await batch.cancel()` stops it: jobs that have not started are skipped, and a running job can check `(await queue.findBatch(job.batchId))?.cancelled` to stop early.

Batches are recorded in the `job_batches` table on `DB_QUEUE_CONNECTION`, so they need a database whatever driver runs their jobs. Each job updates its batch's row under a row lock, so workers on many machines count correctly. The records stay until `queue:prune-batches` deletes them. Batched jobs ignore `uniqueFor`, since a skipped job would leave its batch waiting for ever. On the `sync` connection the batch runs at once, and its jobs' failures are reported, not thrown.

## Connections and drivers

| `QUEUE_CONNECTION` | Keeps jobs |
| --- | --- |
| `sync` | Nowhere: runs the job inside `dispatch`, once, and throws its error to the dispatcher after its `failed` hook. Default with no database, and in tests. |
| `database` | In the `jobs` table. Default once a database is configured. |
| `redis` | In Redis, on the Redis connection `REDIS_QUEUE_CONNECTION`; see [Redis](#redis) |
| `sqs` | In Amazon SQS; see [SQS](#sqs) |
| `null` | Nowhere: discards the job |

Make the database driver's tables in a [migration](migrations.md):

```ts
import { queue } from 'mimarjs/queue'
import { defineMigration } from 'mimarjs/schema'

export default defineMigration(async () => {
    await queue.createTables()
})
```

`queue.createTables()` makes `jobs` (`DB_QUEUE_TABLE`), `failed_jobs` (`QUEUE_FAILED_TABLE`) and `job_batches` on `DB_QUEUE_CONNECTION`, or on the migration's connection when that is unset.

A worker reserves jobs in one short transaction: it selects due jobs with `for update skip locked` on PostgreSQL and MySQL, so two workers never take one job, or under SQLite's write lock; then it marks them reserved. A reserved job that is neither finished nor put back within `QUEUE_RETRY_AFTER` (`90s`) is taken to be lost, its worker dead, and is reserved again. So `QUEUE_RETRY_AFTER` must be longer than any job's timeout plus the grace: the application refuses to start when a job's `timeout` would outlast it.

### Redis

```bash
npm install redis
```

Set `QUEUE_CONNECTION=redis`, with the [Redis connection](redis.md) configured. Each queue is a Redis list under the application's prefix (`blog-queues:default` for `APP_NAME=Blog`), with its delayed and reserved jobs in sorted sets. Lua scripts move jobs between them, so two workers never take one job. A reserved job not finished within `QUEUE_RETRY_AFTER` is reserved again, as with the database driver.

An idle worker looks for jobs every `--sleep` seconds. With `REDIS_QUEUE_BLOCK_FOR=5s`, it waits on Redis instead, and a job starts as soon as it is dispatched; the wait holds one more Redis connection per worker.

Redis must keep what it is given: turn on persistence (AOF), and set `maxmemory-policy noeviction` so that Redis never evicts jobs to free memory.

### SQS

```bash
QUEUE_CONNECTION=sqs
SQS_PREFIX=https://sqs.us-east-1.amazonaws.com/123456789012
SQS_QUEUE=default
AWS_DEFAULT_REGION=us-east-1
AWS_ACCESS_KEY_ID=…
AWS_SECRET_ACCESS_KEY=…
```

The driver calls SQS's API with `fetch` and signs its requests itself, so there is no AWS SDK to install. The keys come from these variables (with `AWS_SESSION_TOKEN` for temporary ones), not from an instance role or `~/.aws`. The queues must exist already. A queue's URL is `SQS_PREFIX`, then the queue's name with `SQS_SUFFIX` added: with `SQS_SUFFIX=-production`, `emails` is `emails-production` and `orders.fifo` is `orders-production.fifo`. The application refuses to start without `SQS_PREFIX` or the keys, and a queue that does not exist or keys that SQS refuses fail with a message naming the variables to check.

SQS has limits of its own, and the driver works within them:

- A worker on one queue waits up to `SQS_WAIT` (`20s`) for a job (long polling); a worker on several queues polls them in turn.
- A job's visibility timeout is `QUEUE_RETRY_AFTER`: SQS gives a job that was not finished within it to another worker.
- A delay longer than SQS's 15 minutes is spent in hops. The job comes back every 15 minutes until it is due, without using an attempt.
- A job over SQS's 256 KB limit (and within the 16 MB every stored job keeps to) is kept in the default cache store, and the message carries its key, so the store must be one that every process shares. The driver reads only keys it wrote itself: a message that names any other key is recorded as a failed job, and that key is neither read nor removed.
- `queue:clear` purges the queue, which removes the jobs running too, and SQS allows one purge a minute.
- A FIFO queue (`.fifo`) runs its jobs one at a time, in order. It refuses a dispatch delay, and a retry goes to the back of the queue without its backoff.
- `queue.size()` and `queue:monitor` show SQS's approximate counts.

In development, an SQS emulator such as ElasticMQ works: `SQS_PREFIX=http://localhost:9324/000000000000`.

## Running workers

```bash
npx mimar queue:work [connection] [--queue=high,default] [--concurrency=4] [--sleep=3] [--max-jobs=1000] [--max-time=3600] [--stop-when-empty]
```

A worker is one process running up to `--concurrency` jobs at once, as async tasks. It takes jobs from the queues in the order given, so `high` is emptied before `default`. With nothing to do it waits `--sleep` seconds before looking again. It also runs the application's ticks meant for workers (`tick(name, interval, run, { on: 'worker' })`).

- **Stopping.** On `SIGTERM` or Ctrl+C a worker takes no more jobs, and gives the ones running `SERVER_SHUTDOWN_TIMEOUT` (`20s`) to finish. Past that their `job.signal` aborts and they go back on the queue without using an attempt.
- **Deploying.** `npx mimar queue:restart` asks every worker to stop after its current jobs; its supervisor starts it again on the new code. The signal is kept in the default cache store, so it reaches workers in other processes only with a store they share.
- **Supervising.** Run workers under systemd, Supervisor, a container orchestrator, or anything that restarts a process that exits. `--max-jobs` and `--max-time` make a worker exit and be restarted from time to time, which bounds slow memory growth.

`npx mimar dev` runs a worker beside the server when `QUEUE_CONNECTION` is not `sync`, and starts it again when a server file changes, so it runs the jobs' code as it is now. `--no-queue` leaves it out.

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
| `npx mimar queue:prune-batches [--hours=24] [--unfinished=72] [--cancelled=72]` | Deletes the records of batches finished more than `--hours` ago, and with the other flags, of unfinished or cancelled batches created more than that many hours ago |
| `npx mimar queue:clear [queue] [--connection=…]` | Deletes the jobs waiting on a queue; jobs running finish |
| `npx mimar queue:pause [queue]`, `queue:continue [queue]` | Stops workers taking jobs from a queue, and lets them again. Dispatching to a paused queue still works. |
| `npx mimar queue:monitor [queues] [--json]` | How many jobs each queue holds, and whether it is paused; `connection:queue` names another connection |

`queue:flush` and `queue:clear` ask before running in production; `--force` runs them without asking. The same operations are on the `queue` helper: `queue.size(name?)`, `queue.clear(name?)`, `queue.pause(name?)`, `queue.resume(name?)`, `queue.restart()`, `queue.failed()` and `queue.retry(id)`.

## Job middleware

Middleware runs around `handle`. It calls `next()` to run the job, or returns without calling it to skip this attempt, usually after `job.release(delay)`:

```ts
import { defineJob, rateLimited, throttlesExceptions, withoutOverlapping } from 'mimarjs/queue'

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
| `REDIS_QUEUE` | `default` | The `redis` connection's queue |
| `REDIS_QUEUE_CONNECTION` | `default` | The Redis connection the `redis` driver uses |
| `REDIS_QUEUE_BLOCK_FOR` | unset | How long an idle worker waits on Redis for a job; unset, it looks every `--sleep` seconds |
| `SQS_PREFIX` | none | The URL of the account's queues |
| `SQS_QUEUE` | `default` | The `sqs` connection's queue |
| `SQS_SUFFIX` | none | Added to every queue's name, before `.fifo` |
| `SQS_WAIT` | `20s` | How long a worker on one queue waits on SQS for a job, up to `20s` |
| `AWS_DEFAULT_REGION` | `us-east-1` | The region of the queues |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_SESSION_TOKEN` | none | The keys the requests to SQS are signed with |

These each stop the application at startup, saying what to change: an unknown `QUEUE_CONNECTION` or driver; a `DB_QUEUE_CONNECTION` that is not a database connection; a `redis` connection in use without the `redis` package or with a Redis connection that is not configured; an `sqs` connection in use without `SQS_PREFIX` or the keys; and a job whose timeout outlasts `QUEUE_RETRY_AFTER`.

## Your own driver

A package adds a driver from its service provider. The driver implements `QueueDriver` from `mimarjs/queue`: it stores, reserves, acknowledges and releases jobs; the worker owns retries, backoff, timeouts, chains, batches and failure records. A worker with nothing running asks `pop(queues, count, { wait, signal })` to wait for a job when the driver can, and aborts `signal` when it stops. The context gives the driver the application's `config`, `clock`, `redis(name)` connections and `cache()`.

<!-- snippet -->
```ts
app.queue().extend('rabbitmq', (context) => new RabbitQueueDriver(context.config, context.clock))
```

Check it with the conformance suite. The suite runs the same tests against the `database` driver on SQLite, PostgreSQL and MySQL, eight workers reserving at once among them, and against the `redis` and `sqs` drivers:

<!-- snippet -->
```ts
import { testQueueDriver } from 'mimarjs/testing/conformance'

testQueueDriver('rabbitmq', (context) => new RabbitQueueDriver(context.config, context.clock))
```

## Watching jobs

Every attempt is traced on the diagnostics channel `mimar:queue.job`, with the connection, queue, job name, id, attempt and the trace it was dispatched in (`traceparent`), and once it ends, its outcome: `done`, `released`, `failed`, `fail`, `timed-out` or `hung`, with `failure` when it failed. With [tracing](tracing.md) on, the attempt is a span in the trace that dispatched the job.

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
import { queue } from 'mimarjs/queue'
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

Chains and batches are caught whole, without queuing their jobs:

<!-- snippet -->
```ts
queued.assertChained([TranscodeVideo, PublishVideo.with({ videoId: 1 })])  // a job, or a job with its payload
queued.assertBatched((batch) => batch.name === 'import' && batch.jobs.length === 3)
```

`queued.chains` and `queued.batches` list them, each with its jobs and their payloads.

To test the worker itself, set `QUEUE_CONNECTION=database` in the test's environment and run it until the queue is empty: `await app.work({ stopWhenEmpty: true })`. Move time with `app.travel('10 minutes')` to reach a delayed job or a backoff.

## What it does not do

- No queue events (`JobProcessing`, `JobFailed`…) to listen to; the diagnostics channel above is the way to watch jobs.
- No closures as jobs, nor as a batch's callbacks: a job is a definition with a name, so a worker can find it.
- No dashboard like Horizon. `queue:monitor --json` gives the sizes to a monitoring tool.

## Coming from Laravel

A job is `defineJob({ name, handle })` instead of a class, and its payload is plain data instead of serialized models: pass ids and load the rows in the job. The options keep Laravel's names (`tries`, `backoff`, `timeout`, `retryUntil`, `maxExceptions`, `uniqueFor`), with durations instead of seconds. Dispatching inside a transaction always waits for the commit, as Laravel's `after_commit` does. A worker runs several jobs at once with `--concurrency` instead of one per process, and since a timeout cannot kill a running function, a job past its timeout and the grace ends its worker. `Bus::chain([...])` is `queue.chain([...])` and `Bus::batch([...])` is `queue.batch([...])`, with jobs given as `Job.with(payload)`, and a batch's `then`, `catch` and `finally` are jobs instead of closures. The commands and the `redis` and `sqs` settings have Laravel's names.
