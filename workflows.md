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

The framework checks the first two. Outside a step, its database, cache writes, mail, queue, HTTP client, storage, `now()`, `today()`, `random()`, `uuid()` and `ulid()`, starting, resuming and cancelling runs throw, and the run fails with what to change:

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

`defineWorkflow(name, handler, options)` makes a workflow. Workflows exported from files in `app/workflows/` are found when the application starts, and two workflows with one name stop it, naming both. `npx mimar make:workflow onboard-user` writes `app/workflows/onboard-user.ts`, the workflow named `onboard-user` (`--name=users.onboard` names it).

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

## Sleeping

`run.sleep(duration)` suspends the run, and `run.sleepUntil(time)` suspends it until a `Temporal.Instant` or a `Temporal.ZonedDateTime`. No worker holds the run meanwhile: its wake time is saved with it, on the application's clock, so a sleep survives deploys and restarts, and the advance queued for that time goes on with it.

<!-- snippet -->
```ts
await run.step('send the welcome email', () => sendWelcome(input.userId))
await run.sleep('3 days')
await run.step('send the tips', () => sendTips(input.userId))
```

A time that has passed goes on at once, and a `try/catch` around a sleep does not wake it. Sleeps are numbered in the order the run reaches them; name one that runs beside other calls in a `Promise.all`, or one you may move later: `await run.sleep('1 hour', 'cooling off')`.

## Waiting for a signal

`run.waitFor(token)` suspends the run until `workflow.resume(token, value)` gives the token a value, and gives the value. A token is a string such as `expenses.42.decided`, made from a record's id so that the code that resumes the run can make it too. `defineToken` makes tokens that carry the type of their value:

```ts
import { mail } from 'mimarjs/mail'
import { defineToken, defineWorkflow, workflow } from 'mimarjs/workflow'
import { ExpenseApproval } from 'app/mail/expense-approval'

export const expenseDecided = defineToken<{ approved: boolean }>('expenses.decided')

export const ApproveExpense = defineWorkflow('expenses.approve', async (run, input: { expenseId: number; manager: string }) => {
    const decided = expenseDecided(input.expenseId)
    await run.step('ask the manager', async () => {
        await mail.to(input.manager).send(
            ExpenseApproval.with({
                expenseId: input.expenseId,
                approveUrl: workflow.resumeUrl(decided, { approved: true }, { expires: '7 days' }),
                rejectUrl: workflow.resumeUrl(decided, { approved: false }, { expires: '7 days' }),
            }),
        )
    })
    const decision = await run.waitFor(decided, { timeout: '7 days' })
    if (decision === null) return { status: 'expired' }
    return { status: decision.approved ? 'approved' : 'rejected' }
})
```

`expenseDecided(42)` is the token `expenses.decided.42`. Resume it from anywhere, such as a route handler:

```ts
import { type HttpRequest, json } from 'mimarjs/http'
import { workflow } from 'mimarjs/workflow'
import { expenseDecided } from 'app/workflows/approve-expense'

export async function approve(request: HttpRequest<{ expense: string }>) {
    const resumed = await workflow.resume(expenseDecided(request.paramInt('expense')), { approved: true })
    return json({ resumed })
}
```

A value of the wrong type for the token is a type error. `workflow.resume()` resolves to:

| Value | Is |
| --- | --- |
| `'delivered'` | The run was waiting for the value: its next advance is queued |
| `'buffered'` | The run that owns the token keeps the value for a later wait |
| `'not-found'` | No unfinished run owns the token, and nothing is kept |
| `'pending'` | The resume waits for the open database transaction to commit, like a start there, and never happens if it rolls back |

A run **owns** a token from its first wait for it until it completes, fails or is cancelled, and only the owner gets the token's values. Another unfinished run that waits for the same token fails, naming the owner, so give each run a token of its own. A run waits for each token once and takes its first value: a second resume, such as a link clicked twice, is kept and never read. With `timeout`, the wait gives null when the time passes first.

`workflow.waitingFor(token)` gives the unfinished run that waits for a token now, or null.

### Values that arrive early

A resume that arrives before the run first waits for its token finds no owner, and keeps nothing. When the value may come first, such as a payment provider's callback that can beat the run to its wait, claim the token as the run starts: the run owns it from the start, and keeps the values that arrive before it waits.

<!-- snippet -->
```ts
await ChargeOrder.start({ orderId: order.id }, { claim: [paymentSettled(order.id)] })
```

A start that claims a token another unfinished run owns throws `TokenTakenError`.

### Inboxes

`run.inbox(token)` takes many values, which `next()` reads in the order they arrived. `next()` takes a `timeout` too:

<!-- snippet -->
```ts
const votes = run.inbox(expenseVoted(input.expenseId))
const approvers = new Set<number>()
while (approvers.size < 2) {
    const vote = await votes.next({ timeout: '5 days' })
    if (vote === null || !vote.approve) return { approved: false }
    approvers.add(vote.userId)
}
return { approved: true }
```

The first read claims the token, as a wait does. Values that arrive while the run is busy are kept for its next reads, and a value that arrives after a read timed out goes to the next read. Read an inbox one value at a time: await each `next()` before the next one.

### Resume URLs

`workflow.resumeUrl(token, value, { expires, run })` gives a signed URL that resumes the token with the value when it is requested, with GET or POST: the links of the email above. `workflow.webhookUrl(token, { expires, run })` gives one that resumes the token with the JSON body POSTed to it, for a service that calls back when it is done; a request without a body resumes it with null.

| Response | When |
| --- | --- |
| `202` | The value was delivered or kept: `{ "resumed": "delivered" }` |
| `404` | The run the URL is for no longer owns the token, such as after it went on; for a URL with no run, no unfinished run owns it |
| `403` | The URL was changed, or has expired |
| `400` | A webhook's body is not JSON |

The URLs point at `/_workflow/resume`, which the application answers when it has workflows, outside the `web` and `api` middleware. They are signed with `APP_KEY`, so nobody can change the token, the value or the run. `expires` is a duration from now or a `Temporal.Instant`; without it, a URL works for as long as its run owns the token. Making a URL saves nothing, so it may be made outside a step.

A URL made inside a workflow, in a step or in the workflow's own code, is for that run: it resumes the run only while the run owns the token, and answers 404 after it, even when a later run waits on the same token. Last month's link cannot approve this month's request. Outside a workflow, `{ run: id }` binds a URL to a run the same way. Without it, or with `{ run: null }`, a URL is for whichever run owns the token when it is requested. A job or a mail that a step dispatches runs outside the workflow, so a URL it builds itself is not bound: build the URL in the step and pass it along, or pass `{ run: run.id }`.

Mail scanners may open the links in an email. For a decision that must be the reader's own, link to a page of yours whose button posts a form, and resume the run in its handler.

A resume URL is a bearer token: whoever holds it can resume its run, and can request it as many times as they like while the run waits. For `run.waitFor()` the extra values are only kept, but for `run.inbox()` every request is a new value, so give inbox values an identity of their own and let the workflow ignore repeats. A URL with no run names only the token, and without `expires` it has no expiry: it resumes any later run that waits on the same token. Make URLs inside the workflow, or pass `run`, and give them an `expires`. Signed URLs do not include the host, so two applications that share an `APP_KEY`, such as a staging copy of production, accept each other's URLs.

## Cancelling runs

`workflow.cancel(id, { reason })` ends an unfinished run as `cancelled`, with the reason as its `error`. No further step starts; a step that is running finishes, and its result is not saved. The run gives up its `unique` key, its tokens and the values it kept, and [`RunCancelled`](#events) is dispatched. A cancelled [child](#child-workflows) throws in its parent. It resolves to false when the run does not exist or has ended. `npx mimar workflow:cancel` does the same from the command line.

<!-- snippet -->
```ts
await workflow.cancel(run.id, { reason: 'The order was withdrawn.' })
```

## Retrying failed runs

`workflow.retry(id)` makes a failed run go on from the step that failed. The steps it passed keep their results and do not run again; the step that failed starts again with all its tries; the run's `attempt` goes up by one, and its next advance is queued. It resolves to false when the run does not exist or has not failed. Fix the cause first, such as a bug in a step or a service that was down, then retry:

<!-- snippet -->
```ts
await workflow.retry(run.id)
```

`npx mimar workflow:retry 01JD…,01JE…` retries runs by id. A failed run keeps the values resumed for its tokens, so a retried run reads them again. It does not take back its `unique` key, which another run may hold by then.

## Changing a workflow with runs in flight

A run may sleep or wait for days, so a deploy often changes a workflow while runs of it are in flight. The next advance of such a run calls the new code, and finds each step's saved result by the step's name:

| Change | Effect on a run in flight |
| --- | --- |
| Add a step | Runs when reached |
| Remove a step | Its stored result is ignored |
| Rename a step | Treated as a new step: runs again |
| Change a step's return type | Old stored values must still be valid for the new code |
| Reorder steps, change branching | Allowed if every step still means the same thing |
| A different process altogether | Define a new workflow under a new name; let old runs finish |

A step's saved result comes back as it was saved, whatever type the step now declares: TypeScript's types are not checked when a run reads it. A run that started before a step's result changed shape gets the old shape, so make the new code accept both, until the old runs have finished:

<!-- snippet -->
```ts
// The step used to return { name }, and now returns { first, last }.
const customer: { first?: string; name?: string } = await run.step('load the customer', () => loadCustomer(input.customerId))
const first = customer.first ?? customer.name
```

A run that failed because of such a change goes on with `workflow:retry` once the fix is deployed.

The workflow's name, `defineWorkflow('orders.ship', …)`, is the identity its runs are saved under, never the file or the export. A run whose workflow the application no longer defines (it was renamed or removed while the run was in flight) waits while its advance job has tries left, since a deploy may still be reaching that worker, and fails at the last try:

```
The run 01JD… is of the workflow "orders.ship", which this application does not register: was it renamed or
removed while the run was in flight? Define it again under that name and retry the run
(npx mimar workflow:retry 01JD…), or cancel it.
```

So keep the old workflow until its runs have finished, and define the new process under a new name.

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
| `claim` | Tokens the run owns from its start: see [values that arrive early](#values-that-arrive-early) |

A start inside a database transaction waits for it to commit, like a job dispatched there: the run starts at the commit, and never if the transaction rolls back. Its `unique` key is checked at the commit too.

The context values of the code that starts a run, set with `context.set()` and `context.setHidden()`, are saved with the run and restored on every advance. There is no signed-in user: pass the user's id in the input.

`ShipOrder.with(input)` gives the workflow with its input, to start later, from a schedule or a test: `await ShipOrder.with({ orderId: 1 }).start()`. A workflow that needs what another returns runs it as a [child](#child-workflows); one that only starts another does it in a step.

## Child workflows

`run.child(Workflow, input)` starts a run of another workflow, waits for it to end, and gives what it returned, as a step gives its result:

```ts
import { mail } from 'mimarjs/mail'
import { defineWorkflow } from 'mimarjs/workflow'
import { OrderShipped } from 'app/mail/order-shipped'
import { ShipOrder } from 'app/workflows/ship-order'

export const FulfilOrder = defineWorkflow('orders.fulfil', async (run, input: { orderId: number; email: string }) => {
    const { trackingUrl } = await run.child(ShipOrder, { orderId: input.orderId })
    await run.step('email the tracking link', async () => {
        await mail.to(input.email).send(OrderShipped.with({ orderId: input.orderId, url: trackingUrl }))
    })
})
```

The child starts once: its id is saved in the parent's journal before the child is, so a replay finds it there and never starts a second. The parent waits without a worker, as for a signal, and the child's end queues the parent's next advance. The child is a run like any other, with its own steps, on its own workflow's queue and connection, and with the context values of its parent: `workflow.find()`, `workflow:show` and `workflow:cancel` take its id, which the parent's `child` entry keeps.

A child is named by its workflow, `orders.ship` above. A run that starts one workflow more than once names each call, as it names its steps: `` run.child(ShipOrder, { orderId }, `ship order ${orderId}`) ``.

A child that fails or is cancelled throws `ChildWorkflowError` in its parent, on that advance and on every later one. Uncaught, it fails the parent; caught, the parent can make up for it:

<!-- snippet -->
```ts
try {
    await run.child(ChargeCard, { orderId: input.orderId })
} catch (error) {
    if (!(error instanceof ChildWorkflowError)) throw error
    await run.step('release the stock', () => releaseStock(input.orderId))
    return { status: 'unpaid', reason: error.reason }
}
```

| Field | Is |
| --- | --- |
| `run` | The child's id |
| `workflow` | The child's workflow |
| `ended` | `'failed'` or `'cancelled'` |
| `reason` | The child's error, or the reason it was cancelled with (or null) |

A retried parent starts a new child in place of the one that failed, so retry the parent, not the child. Cancelling a parent does not cancel its children: they run on, and their end reaches nobody. Cancel the ones that should stop by their ids.

## The queue

Each advance is a job named `workflow:advance`, on the run's queue and connection. Runs need a connection that can delay jobs: `database`, `redis` or `sqs`. On `sync`, a run advances inline as it starts, and a sleep, a wait with a timeout or a step that waits to be tried again stays waiting: nothing queues the next advance. Outside tests, the application logs a warning at startup naming the workflows whose runs advance on a `sync` connection. A resume that delivers a value queues the run's next advance at once.

An advance holds its run's lease, 60 seconds renewed every 20 while it runs, so two advances of one run never run together: a second delivery of an advance finds the lease taken and stops. So an advance, which runs steps one after another, may run for longer than `QUEUE_RETRY_AFTER`, up to an hour. A worker that is stopping starts no new step; the run waits, due at once, for its next advance.

### Stranded runs

A worker that dies in the middle of an advance leaves the run's lease to run out, and a crash between saving a run and queueing its next advance, or a queue that was cleared, leaves a run with nothing queued to move it on. `npx mimar workflow:recover` queues an advance of every such run: pending and waiting runs whose wake time has passed, and running runs whose lease has run out. An extra advance does no harm: it finds nothing to do, or finds the lease taken and stops.

Schedule it, and `workflow:prune`, which deletes the runs that ended more than a day ago:

```ts
// app/console/schedule.ts
import { defineSchedule } from 'mimarjs/schedule'
import { workflowPrune, workflowRecover } from 'mimarjs/workflow'

export const schedule = defineSchedule((schedule) => {
    schedule.command(workflowRecover).everyFiveMinutes()
    schedule.command(workflowPrune, { args: ['--hours=72'] }).daily()
})
```

## Reading a run

`workflow.find(id)` gives a run with its steps, or null:

<!-- snippet -->
```ts
import { workflow } from 'mimarjs/workflow'

const run = await workflow.find(id)
run?.status                 // 'pending' | 'running' | 'waiting' | 'completed' | 'failed' | 'cancelled'
run?.steps.map((step) => [step.kind, step.name, step.status])
run?.waitingFor             // the tokens it waits for: ['expenses.decided.42']
```

| Field | Is |
| --- | --- |
| `id`, `name`, `status` | The run, its workflow's name, and where it stands |
| `input`, `output`, `error` | What it was given, what it returned, and why it failed |
| `attributes` | Its labels |
| `attempt` | How many times it has been started, from 1 |
| `wakeAt` | When it next has something to do |
| `startedAt`, `finishedAt` | When it started and ended |
| `steps` | Its steps, sleeps and waits, in the order it reached them: each one's `kind` (`step`, `sleep`, `wait`, `inbox` or `child`), `name`, `status` (`pending`, `completed` or `failed`), `tries`, `output`, `error`, `wakeAt` (a step's next try, a sleep's end, a wait's timeout), `startedAt` and `finishedAt`. A wait's name is its token, and an inbox read's is the token and the read's number: `expenses.voted.42 #2`. A child's output is `{ run, workflow, output }`, with the child's id |
| `waitingFor` | The tokens it waits for now |

`workflow.list(filter)` gives runs newest first, without their input, output and steps: their `id`, `name`, `status`, `error`, `attributes`, `attempt`, `wakeAt`, `startedAt` and `finishedAt`. The filter takes a `status`, a workflow `name`, `attributes` a run must all have, and a `limit`, 100 unless it says otherwise:

<!-- snippet -->
```ts
const failed = await workflow.list({ status: 'failed', name: 'orders.ship', attributes: { tenant: 'acme' }, limit: 20 })
```

An attribute matches its value of the same type: `{ seats: 5 }` does not find a run labelled `{ seats: '5' }`.

## Commands

| Command | Does |
| --- | --- |
| `npx mimar workflow:list [--status=failed] [--name=orders.ship] [--attribute=tenant=acme] [--limit=50] [--json]` | Lists runs, newest first |
| `npx mimar workflow:show <id> [--json]` | Shows a run: its input, status, attributes, output or error, and each step's kind, status, tries, time taken and error |
| `npx mimar workflow:retry <ids>` | Makes failed runs go on from the step that failed. Ids are separated by commas |
| `npx mimar workflow:cancel [<ids>] [--reason=…]` | Cancels unfinished runs by id; without ids, the unfinished runs `--status`, `--name` and `--attribute` select (at most `--limit`, 50), after asking, or at once with `--force` |
| `npx mimar workflow:recover` | Queues an advance of each [stranded run](#stranded-runs) |
| `npx mimar workflow:prune [--hours=24]` | Deletes the runs that ended more than that many hours ago, with their steps and values |

`--attribute` takes `name=value` pairs separated by commas. A value that reads as a number, `true` or `false` matches that value; to match text that looks like one, quote it: `--attribute=code='"42"'`. `--json` writes JSON for scripts and agents.

## Events

A run dispatches an [event](events.md) when it ends:

| Event | When | Payload |
| --- | --- | --- |
| `RunCompleted` | Its workflow returned | `runId`, `workflow` |
| `RunFailed` | It failed for good, after the workflow's `failed` hook | `runId`, `workflow`, `error` (the message) |
| `RunCancelled` | `workflow.cancel()` or `workflow:cancel` cancelled it | `runId`, `workflow`, `reason` (or null) |

```ts
// app/listeners/workflow-failures.ts
import { listen } from 'mimarjs/events'
import { log } from 'mimarjs/log'
import { RunFailed } from 'mimarjs/workflow'

export const logWorkflowFailures = listen(RunFailed, async ({ runId, workflow, error }) => {
    log.error('A workflow run failed', { run: runId, workflow, error })
})
```

The listeners of `RunCompleted` and `RunFailed` run with the context values the run started with, and an error they throw is reported, since the run has already ended. The listeners of `RunCancelled` run in the code that cancelled the run, like any event's. A failed run is also [reported](errors.md), as a failed job is.

## Stores and configuration

| `WORKFLOW_STORE` | Keeps runs |
| --- | --- |
| `database` | In the `workflow_*` tables, shared by every worker. The default when a database is configured, outside tests. |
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
| `workflow_steps` | Each saved result: the run, the kind (`step`, `sleep`, `wait`, `inbox`, `child`, `now`, `random`, `uuid`), the name, tries, output, error and wake time; unique on run, kind and name |
| `workflow_attributes` | The runs' labels, by run and key |
| `workflow_waits` | The token each unfinished run owns (unique), and the number of the value it waits for now |
| `workflow_resumes` | The values resumed for each run's tokens, numbered in the order they arrived |

Times are stored as milliseconds since 1970, in UTC.

### Your own store

A package adds a store from its service provider. The store implements `WorkflowStore` from `mimarjs/workflow`: creating runs (once per `unique` key), claiming a run's lease only when it is free or has run out, saving a step result under the lease, giving each token one owner and keeping the values resumed for it (`wait`, `stopWaiting`, `resume`, which keeps a value given for one run only while that run owns the token, `waiting`), releasing the lease with how the advance ended, and finding and listing runs. A `resume` that ignores its fourth argument, the run, lets a URL bound to one run resume another without any error; the conformance suite below checks it.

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

`app.runWorkflow(Workflow, input)` starts a run in the test's application and advances it in the test, without a queue or a worker, until it ends or waits. The test moves the clock or resumes a token, then advances the run again; the run's assertions check it as it stood after the last advance:

<!-- snippet -->
```ts
import { ApproveExpense, expenseDecided } from 'app/workflows/approve-expense'
import { test } from 'app/tests/setup'

test('an expense the manager approves is approved', async (app) => {
    app.freezeTime()
    const run = await app.runWorkflow(ApproveExpense, { expenseId: 42, manager: 'ada@example.com' })
    run.assertWaitingFor(expenseDecided(42)).assertStepRan('ask the manager')

    await run.resume(expenseDecided(42), { approved: true })
    run.assertCompleted({ status: 'approved' })
})

test('an expense nobody decides on expires after a week', async (app) => {
    app.freezeTime()
    const run = await app.runWorkflow(ApproveExpense, { expenseId: 42, manager: 'ada@example.com' })
    app.travel('7 days')
    await run.advance()
    run.assertCompleted({ status: 'expired' })
})
```

`run.advance()` advances the run once, as a worker does when the run wakes: a sleep ends, a wait times out and a step is tried again once the [test's clock](testing.md#time) has passed its time. `run.resume(token, value)` gives the value to the run's wait, then advances it.

| Assertion | Checks |
| --- | --- |
| `assertCompleted(output?)` | the run completed, and returned `output`, compared deeply |
| `assertFailed(message?)` | the run failed for good, with an error that contains the text or matches the pattern |
| `assertSleeping()` | the run waits for a sleep to end |
| `assertWaitingFor(token)` | the run waits for a value of the token |
| `assertRetrying(step)` | the step failed a try and waits for its backoff |
| `assertStepRan(step)`, `assertStepNotRan(step)` | the step completed, or was never tried |
| `assertStepRanTimes(step, times)` | the step's function ran that many times, failed tries included |

Assertions chain, and a failed one shows the run and each of its steps. `run.info` is the run as [`workflow.find()`](#reading-a-run) gives it.

Two options shape the run. `steps` gives results for steps by name: each is saved as completed, and its function never runs, so the test needs no fake of the service it calls. `claim` makes the run own tokens from its start, so the test can resume a token before the run reaches its wait, as a value that [arrives early](#values-that-arrive-early) does; a resume of a token the run does not own fails the test.

<!-- snippet -->
```ts
const run = await app.runWorkflow(ChargeOrder, { orderId: 1 }, {
    steps: { 'charge the card': { chargeId: 'ch_1' } },
    claim: [paymentSettled(1)],
})
await run.resume(paymentSettled(1), { paid: true })
run.assertCompleted().assertStepRanTimes('charge the card', 0)
```

A parent's [children](#child-workflows) start on the test's `sync` queue and advance as they start. Test a child that sleeps or waits on its own, with `app.runWorkflow()`.

Every advance in a test is replayed a second time, so a workflow whose code outside steps is not deterministic fails its test.

### Faking starts

Tests run on the `sync` queue, so a feature test that starts a run advances it as it starts, until it completes, fails or waits. To check what was started without running it, fake the workflows:

<!-- snippet -->
```ts
import { workflow } from 'mimarjs/workflow'
import { ShipOrder } from 'app/workflows/ship-order'
import { test } from 'app/tests/setup'

test('shipping an order starts its workflow', async (app) => {
    const started = workflow.fake()             // or workflow.fake([ShipOrder]) to fake only some
    await app.post('/orders/1/ship')
    started.assertStarted(ShipOrder, (input) => input.orderId === 1)
    started.assertStartedTimes(ShipOrder, 1)
})
```

`assertNotStarted(workflow, check?)` and `assertNothingStarted()` check the opposite; `started.started(workflow)` lists the starts, each with its input, id, connection, queue, delay, `unique` key, attributes and the tokens it claimed (`claim`). A faked start saves nothing and runs nothing, and a start inside a transaction is recorded when it commits. The fake catches the starts of `Workflow.start()`, not the children of runs. It belongs to the test's application and ends with it.

`events.fake([RunCompleted])` catches the events of runs, to check that a run ended as it should:

<!-- snippet -->
```ts
const caught = events.fake([RunFailed])
await ShipOrder.start({ orderId: 1 })
caught.assertNotDispatched(RunFailed)
```
