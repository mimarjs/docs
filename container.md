# The service container

The container holds the long-lived objects your application builds once and uses everywhere: clients for external services, objects that carry configuration, contracts a test will want to replace. Each application has its own container.

```ts
import { config, defineConfig, defineProvider, resolve } from 'mimarjs'

export const services = defineConfig((env) => ({ stripe: { key: env.string('STRIPE_KEY', '') } }))

export class Stripe {
    private readonly key: string

    constructor(key: string) {
        this.key = key
    }

    async invoices(customer: string): Promise<string[]> {
        return [`${customer}:${this.key.length}`]
    }
}

export const AppServiceProvider = defineProvider({
    name: 'app',
    register(app) {
        app.singleton(Stripe, () => new Stripe(config(services).stripe.key))
    },
})

export async function listInvoices(customer: string) {
    return resolve(Stripe).invoices(customer)
}
```

## Bindings

| Call | Meaning |
| --- | --- |
| `app.singleton(Key, factory)` | Built the first time it is resolved, then shared for the life of the application |
| `app.bind(Key, factory)` | Built again every time it is resolved |
| `app.instance(Key, value)` | A value that already exists |
| `resolve(Key)` | The service for this key in the current application, typed by the key |

- **A key is a class.** `resolve(Stripe)` returns a `Stripe`. An abstract class is a contract: bind `Geocoder` to `new Mapbox(...)`, resolve `Geocoder`.
- **Nothing is built automatically.** A key that was never bound is an error that says how to bind it and lists what is bound.
- **Factories are synchronous.** A service that connects to something does it on first use.
- A factory receives the application, so it can read configuration and resolve other services: `app.singleton(Ledger, (app) => new Ledger(app.resolve(Stripe)))`. A circle is reported with its path.
- A singleton is shared by every request at once, so it must not hold anything that belongs to one request.
- Services with a `close()` method are closed when the application stops.

Stateless logic needs no container: write a plain exported function.

## In tests

Replace a service for one test with `app.swap(Stripe, new FakeStripe(...))`, or for every test in `tests/setup.ts` with `register(app) { app.instance(Stripe, new FakeStripe(...)) }`. The fake must have the key's type. See [Testing](testing.md).

## Coming from Laravel

The container keeps Laravel's vocabulary (`singleton`, `bind`, `instance`) but not its reflection: nothing is auto-wired, keys are classes and never strings, and handlers do not receive services as parameters; they call `resolve(Key)`.
