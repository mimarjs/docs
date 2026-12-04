# Testing

Every test gets its own copy of your application: its own container, configuration, routes and clock. Tests run in parallel without seeing each other, and requests go through the whole HTTP stack without a network.

`tests/setup.ts` says how the test application differs from the real one:

```ts
import { Application, defineProvider } from 'mimar'
import { defineTests } from 'mimar/testing'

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

<!-- snippet -->
```ts
import { resolve } from 'mimar'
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

Run the suite with `npm test`. Each test runs inside its application's scope, so `config()`, `resolve()` and `now()` work in it directly.

## Requests

`app.get`, `post`, `put`, `patch`, `delete`, `head` and `options` take a path and options: `{ json }`, `{ form }`, `{ body }`, `{ headers }`, `{ query }`. Clients with defaults: `app.withHeaders({...})`, `app.withToken(token)`, `app.from(url)`, `app.followingRedirects()`.

## Assertions

| Assertion | Checks |
| --- | --- |
| `assertStatus(code)`, `assertOk()`, `assertCreated()`, `assertNoContent()`, `assertNotFound()`, `assertForbidden()`, `assertUnauthorized()`, `assertUnprocessable()`, `assertServerError()` | the status |
| `assertRedirect(to?)` | a redirect, optionally to a path |
| `assertHeader(name, value?)`, `assertHeaderMissing(name)` | headers |
| `assertJson(subset)`, `assertExactJson(value)`, `assertJsonPath('data.0.title', value)` | the JSON body |
| `assertSee(text)`, `assertDontSee(text)` | the body text |

A failed assertion shows the response it got.

## Time

The clock belongs to the test: `app.freezeTime(instant?)`, `app.travel('25 hours')`, `app.travelTo(instant)`, `app.travelBack()`. `now()`, `today()` and `task.sleep()` follow it, and `task.sleep()` under a frozen clock returns at once.

## Commands

<!-- snippet -->
```ts
const result = await app.command('users:welcome ada@example.com --force')
result.assertSuccessful().assertOutputContains('Sent to ada@example.com')
await app.command('setup', [], { answers: { 'Project name?': 'shop' } })
```

## Coming from Laravel

The same shape as Laravel's feature tests, on Node's built-in `node:test`: no PHPUnit, no mocking library. A fake is a class with the same methods, swapped into the container for one test.
