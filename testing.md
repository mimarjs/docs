# Testing

Every test gets its own copy of your application: its own container, configuration, routes and clock. Tests run in parallel without seeing each other, and requests go through the whole HTTP stack without a network.

`tests/setup.ts` says how the test application differs from the real one:

```ts
import { Application, defineProvider } from 'mimarjs'
import { defineTests } from 'mimarjs/testing'

export class Billing {
    async charge(amount: number): Promise<boolean> {
        return amount > 0
    }
}
export class FakeBilling extends Billing {
    readonly charges: number[] = []
    override async charge(amount: number) {
        this.charges.push(amount)
        return true
    }
}

const app = Application.configure({ basePath: import.meta.dirname })
    .withProviders([defineProvider({ name: 'app', register: (registrar) => registrar.singleton(Billing, () => new Billing()) })])
    .create()

export const test = defineTests(app, {
    env: { LOG_CHANNEL: 'null' },
    register(registrar) {
        registrar.instance(Billing, new FakeBilling())
    },
})
```

A test receives the application and returns when it is done:

<!-- setup
declare class Billing {
    charge(amount: number): Promise<boolean>
}
declare class FakeBilling extends Billing {
    readonly charges: number[]
}
-->
```ts
import assert from 'node:assert/strict'
import { test } from 'app/tests/setup'

test('a visitor reads a greeting', async (app) => {
    const response = await app.get('/api/greetings/1')
    response.assertOk().assertJson({ data: { id: 1 } })
})

test('each test can replace a service', async (app) => {
    const billing = app.swap(Billing, new FakeBilling())
    await app.post('/orders', { json: { total: 20 } })
    assert.deepEqual(billing.charges, [20])
})
```

Each test runs inside its application's scope, so `config()`, `resolve()` and `now()` work in it directly.

## Running the tests

`npm test` runs `mimar test`: every `tests/**/*.test.ts` file on Node's test runner, each file in a process of its own, with `APP_ENV=testing`. It exits with 1 when a test fails.

| Command | Runs |
| --- | --- |
| `npx mimar test` | Every test file |
| `npx mimar test tests/feature/posts.test.ts` | The files or globs given, in place of `tests/**/*.test.ts` |
| `npx mimar test --filter="drafts"` | Only the tests whose name matches the pattern (Node's `--test-name-pattern`) |
| `npx mimar test --watch` | The tests again whenever a file changes |
| `npx mimar test --concurrency=1` | One file at a time |
| `npx mimar test --coverage` | Every test, then which lines they ran |

Node flags given to the command's own process reach the test processes too: `node --import ./tests/register.ts main.ts test`.

## Requests

`app.get`, `post`, `put`, `patch`, `delete`, `head` and `options` take a path and options: `{ json }`, `{ form }`, `{ multipart }` (with `fakeFile`, see [File uploads](uploads.md#testing)), `{ body }`, `{ headers }`, `{ query }`. Clients with defaults: `app.withHeaders({...})`, `app.withToken(token)`, `app.from(url)`, `app.followingRedirects()`, `app.withIp(address)`.

A page that loads assets with `vite()` renders without a build after `app.withoutVite()`, or in every test with `withoutVite: true` in `defineTests()` ([Asset bundling](vite.md#in-tests)). An Inertia page has its own assertions: `response.assertInertia('Posts/Show', (page) => …)`, and reloads with `response.inertiaReload()` and `response.loadDeferredProps()` ([Inertia](inertia.md#testing)).

Each client keeps its cookies between requests, as a browser does, so a session carries from one request to the next. `app.withSession({...})` starts with session values, `app.withCookie(name, value)` sends an encrypted cookie, `app.session()` reads the current session, and `app.withCsrf()` makes requests that must pass the [CSRF check](csrf.md#testing).

## Signed-in users

`app.actingAs(user)` gives a client whose every request is signed in as `user`, whatever its session holds. `app.asUser(user, work)` runs code as `user` outside a request, such as a policy check. `await app.assertAuthenticated(user?)` and `await app.assertGuest()` check who the client is signed in as. To test signing in itself, post the login form: the client keeps the session cookie. See [Authentication](authentication.md#testing).

## What to test

For every route that changes or shows data, test four cases:

1. A guest is sent to sign in, or gets 401 as JSON.
2. A signed-in user who may not gets 403, or 404 for another user's or another team's record.
3. Invalid input is refused, for each rule that matters.
4. The work is done: the status or redirect, the rows in the database, and the side effects, such as mail sent.

Create the data with factories, and never write ids into a test.

## Assertions

| Assertion | Checks |
| --- | --- |
| `assertStatus(code)`, `assertOk()`, `assertCreated()`, `assertNoContent()`, `assertNotFound()`, `assertForbidden()`, `assertUnauthorized()`, `assertUnprocessable()`, `assertServerError()` | the status |
| `assertRedirect(to?)` | a redirect, optionally to a path |
| `assertHeader(name, value?)`, `assertHeaderMissing(name)` | headers |
| `assertJson(subset)`, `assertExactJson(value)`, `assertJsonPath('data.0.title', value)` | the JSON body |
| `assertSee(text)`, `assertDontSee(text)` | the body text |
| `assertTooManyRequests()` | a 429 |
| `assertInvalid(['title'])`, `assertInvalid({ title: 'required' })`, `assertValid(fields?)` | validation errors, as JSON or flashed to the session; with an object, the field's message contains the text |
| `assertSessionHas(key, value?)`, `assertSessionMissing(key)`, `assertFlash(key, value?)` | the session after the request |
| `assertCookie(name, value?)`, `assertCookieMissing(name)`, `assertCookieExpired(name)` | cookies the response set (decrypted) |

A failed assertion shows the response it got.

## Time

The clock belongs to the test: `app.freezeTime(instant?)`, `app.travel('25 hours')`, `app.travelTo(instant)`, `app.travelBack()`. `now()`, `today()` and `task.sleep()` follow it, and `task.sleep()` under a frozen clock returns at once.

Those methods move `app.clock`, a `TestClock`, which you can read and move yourself:

```ts
import assert from 'node:assert/strict'
import { test } from 'app/tests/setup'

test('the clock is the test\'s', async (app) => {
    const start = app.clock.now()
    app.clock.freeze()
    app.clock.travel('25 hours')
    assert.equal(app.clock.now().since(start).total('hour'), 25)
    assert.equal(app.clock.frozen, true)
    app.clock.travelBack()   // real time again
})
```

`travel()` moves time forward, or back for a negative duration, and a frozen clock stays frozen at the new instant. `travelTo(instant)` sets the clock, and `freeze(instant?)` stops it.

## Logs

`log.fake()` captures what the application logs instead of writing it, for this test's application only. It returns a `LogFake`:

```ts
import { log } from 'mimarjs/log'
import { test } from 'app/tests/setup'

test('placing an order is logged', async (app) => {
    const logs = log.fake()
    await app.post('/orders', { json: { total: 20 } })
    logs.assertLogged('info', 'Order placed')
    logs.assertLogged('info', (record) => record.context.total === 20)
    logs.assertNotLogged('error', /./)
})
```

`assertLogged(level, match)` and `assertNotLogged(level, match)` take a level and a piece of the message, a pattern, or a function that gets each record. `assertNothingLogged()` checks that nothing was logged, and `logs.records` lists what was, each with its `level`, `message`, `context`, `scope` and `channel`.

## Commands

<!-- setup
import type { TestApplication } from 'mimarjs/testing'
declare const app: TestApplication
-->
```ts
const result = await app.command('users:welcome ada@example.com --force')
result.assertSuccessful().assertOutputContains('Sent to ada@example.com')
await app.command('setup', [], { answers: { 'Project name?': 'shop' } })
```

## Jobs, workflows and the schedule

Tests run jobs on the `sync` connection, as they are dispatched, and `queue.fake()` catches them instead ([Queues](queues.md#testing)). A test that sets `QUEUE_CONNECTION=database` runs a worker with `app.work({ stopWhenEmpty: true })`, which takes the jobs waiting and stops when none is left. `app.runSchedule(at)` runs the scheduled tasks due at an instant and gives their names ([Task scheduling](scheduling.md#testing)). `app.runWorkflow(Workflow, input)` runs a workflow's run in the test, advancing it when the test says, and `workflow.fake()` records the runs started ([Workflows](workflows.md#testing)).

## Outgoing requests

`http.fake()` answers the requests your application sends to other services, and records them for assertions ([HTTP client](http-client.md#testing)). `preventStrayRequests: true` in `defineTests()` makes every request that no fake answers fail its test, so no test reaches the network by accident.

## The database

`refreshDatabase: true` in `defineTests()` runs each test in a transaction on a test database, rolled back when the test ends. The test application creates rows and checks them: `app.create(factory)`, `app.assertDatabaseHas(Post, { … })`, `app.expectQueryCount(n, work)`. See [Database testing](database-testing.md).

## Reference

From `mimarjs/testing`:

| Name | What it does |
| --- | --- |
| `defineTests(app, setup?)` | Makes the `test` function of a suite, as in `tests/setup.ts` above |
| `createTestApp(app, overrides?)` | Boots one copy of an application for one test, for a package's tests or a runner of your own. `defineTests()` calls it for each test |
| `TestApplication` | What a test receives: the requests, clients, clock, database, command, schedule and workflow methods above |
| `TestResponse` | What a request gives: `status`, `headers`, `text`, `json()`, `cookie()`, `session()` and the assertions above |
| `AssertableInertia` | The page a `response.assertInertia()` callback receives: `has()`, `missing()`, `where()`, `deferred()`, `hasFlash()` and more ([Inertia](inertia.md#testing)) |
| `CommandResult` | What `app.command()` gives: `exitCode`, `output`, `errorOutput` and the assertions above |
| `TestRun` | What `app.runWorkflow()` gives ([Workflows](workflows.md#testing)) |
| `TestClock` | The clock of a test application, `app.clock`, [above](#time) |
| `LogFake` | What `log.fake()` gives, [above](#logs) |
| `fakeFile` | Uploaded files for `{ multipart }`: `fakeFile.image()` and `fakeFile.text()` ([File uploads](uploads.md#testing)) |

| Type | Describes |
| --- | --- |
| `TestSetup` | The second argument of `defineTests()`: `env`, `register`, `refreshDatabase`, `withoutVite`, `preventStrayRequests`, and `runner` and `afterAll` to run on Vitest instead of Node's runner |
| `TestOverrides` | What `createTestApp()` takes, and what one test may take between its name and its body: `env`, and `register` to replace bindings |
| `TestFunction` | The type of `test`: `test(name, body)`, `test(name, overrides, body)`, and `test.skip`, `test.only`, `test.todo` and `test.describe` |
| `RequestOptions` | The options of a request: `json`, `form`, `multipart`, `body`, `headers`, `query` |
| `InertiaReloadOptions` | The options of `response.inertiaReload()`: `only`, `except`, `reset`, `headers` |
| `RunWorkflowOptions`, `RunWorkflowArgs` | The options and arguments of `app.runWorkflow()` ([Workflows](workflows.md#testing)) |

The suites a driver package runs are in `mimarjs/testing/conformance`: see [Packages](packages.md#drivers).

## Coming from Laravel

The same shape as Laravel's feature tests, on Node's built-in `node:test`: no PHPUnit, no mocking library. `npx mimar test` is `php artisan test`; Node's runner has no `--stop-on-failure`. A fake is a class with the same methods, swapped into the container for one test.
