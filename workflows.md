# Workflows

A workflow is a process of several steps that may take seconds or days: charge a card, buy a shipping label, mark the order shipped, email the customer. It runs on the queue workers and keeps the result of each step, so a deploy, a crash or a step that fails for a while never makes it start over or do a step twice.

```ts
import { http } from 'mimarjs/http-client'
import { mail } from 'mimarjs/mail'
import { defineWorkflow } from 'mimarjs/workflow'
import { OrderShipped } from 'app/mail/order-shipped'
import { Order } from 'app/models/order'
import { User } from 'app/models/user'

export const ShipOrder = defineWorkflow('orders.ship', async (run, input: { orderId: number }) => {
    const label = await run.step('buy a shipping label', async (step) => {
        const response = await http.post('https://shipping.example.com/labels', {
            json: { order: input.orderId },
            headers: { 'Idempotency-Key': step.key },
        })
        return response.throw().json<{ trackingUrl: string }>()
    })
    await run.step('mark the order shipped', async () => {
        await Order.query().where('id', input.orderId).update({ status: 'shipped', trackingUrl: label.trackingUrl })
    })
    await run.step('email the customer', async () => {
        const order = await Order.findOrFail(input.orderId)
        const user = await User.findOrFail(order.userId)
        await mail.to(user).send(OrderShipped.with({ orderId: order.id, url: label.trackingUrl }))
    })
    return { trackingUrl: label.trackingUrl }
})
```

Start a run from anywhere, such as a route handler:

```ts
import { type HttpRequest, json } from 'mimarjs/http'
import { ShipOrder } from 'app/workflows/ship-order'

export async function ship(request: HttpRequest<{ order: string }>) {
    const { id } = await ShipOrder.start({ orderId: request.paramInt('order') })
    return json({ run: id }, 202)
}
```

`start` saves the run and queues its first **advance**, a job that a worker runs. An advance calls the workflow's function from the top. Each `run.step()` that has a saved result gives it back at once, without running its function again; the first step that has none runs, and its result is saved. If the shipping service is down, the step's attempt fails, the run waits, and a later advance tries the step again: the label is never bought twice, and no worker sits waiting in between.

## Code outside steps runs many times

Because every advance calls the function from the top, the rules are:

- **Code outside steps runs many times.** It must make the same `run.*` calls every time: decide only from the input and from what `run.*` calls return.
- **Everything with a side effect or a changing answer goes in a step**: queries, mail, jobs, HTTP calls, files, the time and random values.
- **Step names are unique within a run.** A step's name is the identity of its saved result.

The framework checks the first two. Outside a step, its database, cache writes, mail, queue, HTTP client, storage, `now()`, `today()`, `random()`, `uuid()` and `ulid()` throw, and the run fails with what to change:

```
Workflow `orders.ship` ran a database query outside a step. Code outside steps is replayed on every advance,
so it must not do I/O. Move it into run.step('name', () => ...).
```

Reading the cache is allowed. In `local` and `testing`, each advance is replayed once more after it ends, without running any step, and a run whose code made different `run.*` calls the second time fails with both lists. This catches what the framework cannot see, such as `Math.random()`, `Date.now()` or a module variable that changes:

```
The workflow "orders.ship" made different run.* calls when it was replayed, so its code outside steps is not deterministic.
  Advanced: step "buy a shipping label", returned
  Replayed: step "buy a label", waited
```

## Defining workflows

`defineWorkflow(name, handler, options)` makes a workflow. Workflows exported from files in `app/workflows/` are found when the application starts, and two workflows with one name stop it, naming both.

The name is stored with every run, and is how a run finds its workflow again on a later advance. Keep it when you rename the export or move the file: a run whose workflow no longer exists waits, and its advance fails until the workflow is back.

The handler receives the run and the input. The input is plain data, like a job's payload: pass a model's id, not the model. A handler that returns something gives the run its output, which is plain data too.

| Option | Is |
| --- | --- |
| `failed` | `(input, error) => …`, run once when a run fails for good, outside the rules of replay: it may query, send mail and dispatch jobs |
| `queue` | The queue of the runs' advances, unless `start` names another |
| `connection` | The queue connection of the runs' advances, unless `start` names another |

## Steps

`run.step(name, work, options)` runs `work` once and saves what it returns, then gives that value back on every later advance.

```ts
import { db, sql } from 'mimarjs/db'
import { defineWorkflow } from 'mimarjs/workflow'

export const CloseMonth = defineWorkflow('reports.close-month', async (run, input: { month: string }) => {
    const totals = await run.step('add up the invoices', async () => {
        const [row] = await db.select<{ total: number }>(sql`select sum(total) as total from invoices where month = ${input.month}`)
        return { total: Number(row?.total ?? 0) }
    })
    await run.step('notify finance', () => {
        // ... totals.total ...
    })
})
```

A step returns plain data: strings, numbers, booleans, null, arrays and objects of them, and Temporal values. A model, a `Date`, a `Map` or an object with methods is a type error, and at run time it fails the step at once, without retries: return the model's id or the columns the workflow needs. A step that returns nothing gives `undefined` on every advance.

`work` receives the step's details:

| Field | Is |
| --- | --- |
| `name` | The step's name |
| `attempt` | This attempt's number, from 1 |
| `runId` | The run's id |
| `key` | `<run id>:<step name>`, the same on every attempt: send it as the idempotency key to payment gateways and other APIs, so a retried attempt is not charged twice |
| `signal` | Aborted at the step's timeout and when the worker stops: pass it to work that can be cancelled |

### Retries and failures

A step's attempt that throws is tried again after a backoff, on a later advance. In between, the run waits and the worker is free.

| Option | Default | Is |
| --- | --- | --- |
| `tries` | `3` | Attempts in all |
| `backoff` | `['10s', '1 minute']` | The wait before each retry: one duration, or one per retry, the last repeating |
| `timeout` | `'60s'` | How long one attempt may run before it fails |

```ts
import { http } from 'mimarjs/http-client'
import { defineWorkflow, PermanentFailure } from 'mimarjs/workflow'

export const ChargeOrder = defineWorkflow('orders.charge', async (run, input: { orderId: number; amount: number }) => {
    const charge = await run.step(
        'charge the card',
        async (step) => {
            const response = await http.post('https://payments.example.com/charges', {
                json: { order: input.orderId, amount: input.amount },
                headers: { 'Idempotency-Key': step.key },
            })
            if (response.status === 402) throw new PermanentFailure('The card was declined.')
            return response.throw().json<{ chargeId: string }>()
        },
        { tries: 5, backoff: ['10s', '1 minute', '10 minutes'], timeout: '30s' },
    )
    return charge
})
```

Throw `PermanentFailure` when another try cannot help, such as a declined card: the step fails at once. When a step's tries run out, `run.step()` throws `StepFailedError`, now and on every later advance. Not caught, it fails the run, and the workflow's `failed` hook runs. Caught, the workflow decides what comes next, such as a step that undoes what was done:

<!-- snippet -->
```ts
try {
    await run.step('charge the card', () => charge(input.orderId))
} catch (error) {
    if (!(error instanceof StepFailedError)) throw error
    await run.step('release the stock', () => releaseStock(input.orderId))
    throw error
}
```

An attempt that outlasts its `timeout` fails with `StepTimeoutError`, and its `signal` aborts.

### Steps side by side

Steps of one `Promise.all` run at the same time, in one advance:

<!-- snippet -->
```ts
const [invoice, label] = await Promise.all([
    run.step('make the invoice', () => makeInvoice(input.orderId)),
    run.step('buy a shipping label', () => buyLabel(input.orderId)),
])
```

The framework refuses, failing the run with a message that says what to change:

- the same step name twice in one run;
- a `run.*` call inside a step's function: steps do not nest;
- `Promise.race()` over `run.*` calls, or returning before every `run.*` call has finished;
- awaiting anything that is not a `run.*` call outside a step, such as a timer or a promise of your own.

## Values that are read once

`run.now()`, `run.random()` and `run.uuid()` are read once and saved, so every later advance gets the same answer. Use them instead of `now()`, `Math.random()` and `uuid()` in code outside steps:

<!-- snippet -->
```ts
const startedAt = await run.now()
const variant = (await run.random()) < 0.5 ? 'a' : 'b'
```

The run also has `run.id`, `run.name` (the workflow's), `run.startedAt` and `run.attempt`.

## Attributes

Attributes are short labels to find runs by: strings, finite numbers or booleans, under names of up to 64 characters. Give them at the start, or set them as the run goes; they merge with the ones the run has:

<!-- snippet -->
```ts
await ShipOrder.start({ orderId: order.id }, { attributes: { customer: order.userId, express: true } })

await run.setAttributes({ carrier: 'dhl' })
```

## Starting runs

`Workflow.start(input, options)` saves a run and queues its first advance. It resolves to:

| Field | Is |
| --- | --- |
| `id` | The run's id, a ULID |
| `existing` | True when `unique` found an unfinished run, whose id `id` is: no run was started |
| `pending` | True when the start waits for the open database transaction to commit |

| Option | Is |
| --- | --- |
| `unique` | A key of up to 255 characters: the run starts only if no unfinished run holds it. A finished run frees it |
| `delay` | Starts the run no sooner than this: `'10 minutes'` |
| `queue`, `connection` | Where the run's advances go, for its whole life. Default: the workflow's, else the connection's |
| `attributes` | The run's first [attributes](#attributes) |

A start inside a database transaction waits for it to commit, like a job dispatched there: the run starts at the commit, and never if the transaction rolls back. Its `unique` key is checked at the commit too.

The context values of the code that starts a run, set with `context.set()` and `context.setHidden()`, are saved with the run and restored on every advance. There is no signed-in user: pass the user's id in the input.

`ShipOrder.with(input)` gives the workflow with its input, to start later, from a schedule or a test: `await ShipOrder.with({ orderId: 1 }).start()`. A workflow that starts another does it in a step.

## The queue

Each advance is a job named `workflow:advance`, on the run's queue and connection. Runs need a connection that can delay jobs: `database`, `redis` or `sqs`. On `sync`, a run advances inline as it starts, and a step that waits to be tried again stays waiting: nothing queues the next advance.

An advance holds its run's lease, 60 seconds renewed every 20 while it runs, so two advances of one run never run together: a second delivery of an advance finds the lease taken and stops. So an advance, which runs steps one after another, may run for longer than `QUEUE_RETRY_AFTER`, up to an hour. A worker that is stopping starts no new step; the run waits, due at once, for its next advance.

## Reading a run

`workflow.find(id)` gives a run with its steps, or null:

<!-- snippet -->
```ts
import { workflow } from 'mimarjs/workflow'

const run = await workflow.find(id)
run?.status                 // 'pending' | 'running' | 'waiting' | 'completed' | 'failed' | 'cancelled'
run?.steps.map((step) => [step.name, step.status, step.tries])
```

| Field | Is |
| --- | --- |
| `id`, `name`, `status` | The run, its workflow's name, and where it stands |
| `input`, `output`, `error` | What it was given, what it returned, and why it failed |
| `attributes` | Its labels |
| `attempt` | How many times it has been started, from 1 |
| `wakeAt` | When it next has something to do |
| `startedAt`, `finishedAt` | When it started and ended |
| `steps` | Each step's `name`, `status` (`pending`, `completed` or `failed`), `tries`, `output`, `error`, `wakeAt` (its next try), `startedAt` and `finishedAt` |

## Stores and configuration

| `WORKFLOW_STORE` | Keeps runs |
| --- | --- |
| `database` | In the `workflow_runs`, `workflow_steps` and `workflow_attributes` tables, shared by every worker. The default when a database is configured, outside tests. |
| `memory` | In this process, until it exits: for tests. The default otherwise. |

| Variable | Default | Is |
| --- | --- | --- |
| `WORKFLOW_STORE` | See above | The store |
| `DB_WORKFLOW_CONNECTION` | The default connection | The database connection the `database` store uses |

An unknown `WORKFLOW_STORE` and a `DB_WORKFLOW_CONNECTION` that is not a database connection each stop the application at startup, saying what to change.

The `database` store's tables are made in a migration:

```ts
import { defineMigration } from 'mimarjs/schema'
import { workflow } from 'mimarjs/workflow'

export default defineMigration(async () => {
    await workflow.createTables()
})
```

| Table | Holds |
| --- | --- |
| `workflow_runs` | One row per run: its id, workflow name, input, context, queue and connection, status, output, error, next wake time, lease and `unique_key` (unique) |
| `workflow_steps` | Each saved result: the run, the kind (`step`, `now`, `random`, `uuid`), the name, tries, output and error; unique on run, kind and name |
| `workflow_attributes` | The runs' labels, by run and key |

Times are stored as milliseconds since 1970, in UTC.

### Your own store

A package adds a store from its service provider. The store implements `WorkflowStore` from `mimarjs/workflow`: creating runs (once per `unique` key), claiming a run's lease only when it is free or has run out, saving a step result under the lease, releasing the lease with how the advance ended, and finding and listing runs.

<!-- snippet -->
```ts
app.workflow().extend('dynamo', (context) => new DynamoWorkflowStore(context.name))
```

Check it with the conformance suite, which runs the built-in stores through the same tests:

<!-- snippet -->
```ts
import { testWorkflowStore } from 'mimarjs/testing/conformance'

testWorkflowStore('dynamo', () => new DynamoWorkflowStore('dynamo'))
```

## Watching runs

Every advance is traced on the diagnostics channel `mimar:workflow.advance`, with the run's id and workflow name, and once it ends, its outcome: `waiting`, `completed`, `failed` or `lost` (its lease ran out meanwhile). Every step attempt is traced on `mimar:workflow.step`, with the run, workflow, step and attempt, and its outcome: `completed`, `retrying` or `failed`.

<!-- snippet -->
```ts
import diagnostics from 'node:diagnostics_channel'

diagnostics.tracingChannel('mimar:workflow.step').subscribe({
    asyncEnd: (event) => console.log(event.workflow, event.step, event.attempt, event.outcome),
})
```

## Testing

Tests use the `memory` store and the `sync` queue, so a test that starts a run advances it inline, until it completes, fails or waits for a step's retry:

<!-- snippet -->
```ts
import { workflow } from 'mimarjs/workflow'
import { ShipOrder } from 'app/workflows/ship-order'
import { test } from 'app/tests/setup'

test('shipping an order completes its workflow', async () => {
    const { id } = await ShipOrder.start({ orderId: 1 })
    const run = await workflow.find(id)
    // run?.status === 'completed'
})
```

Each advance in a test is replayed a second time, so a workflow whose code outside steps is not deterministic fails its test.
