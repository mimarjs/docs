# Feature flags

A feature flag decides who sees a feature while it rolls out: the staff first, then one user in ten, then everyone. Each feature is written once in `app/features/`, as a function that decides its value for one user, team or other scope. The first check runs the function and stores its answer, so a user keeps the same answer in every later request until you change it.

```ts
import { defineFeature, lottery } from 'mimarjs/feature'
import type { User } from 'app/models/user'

export const newDashboard = defineFeature('new-dashboard', (user: User) => user.isAdmin() || lottery(1, 10))
```

Check it where the two paths part:

```ts
import { feature } from 'mimarjs/feature'
import { type HttpRequest, view } from 'mimarjs/http'
import { html } from 'mimarjs/view'
import { newDashboard } from 'app/features/new-dashboard'

export async function show(_request: HttpRequest) {
    if (await feature.active(newDashboard)) {
        return view(() => html`<h1>The new dashboard</h1>`)
    }
    return view(() => html`<h1>Dashboard</h1>`)
}
```

`feature.active()` checks the signed-in user. The first time a user is checked, the function runs: an admin gets the new dashboard, and every other user has one chance in ten. The answer is stored, and later checks read it, in this request and in the next ones. A user who drew the new dashboard keeps it, and one who did not keeps the old one. A guest has neither: the feature is inactive and the function does not run (see [Guests](#guests)).

## Defining features

`mimar make:feature new-dashboard` writes `app/features/new-dashboard.ts`; `--global` writes a feature of the whole application. Features exported from files in `app/features/` are found when the application starts, and two features with one name stop it, naming both files.

The first argument is the feature's name, which its values are stored under. Keep it when you rename the export or move the file, or the feature starts again with no stored values. `make:feature` names a feature after its path, with dots: `make:feature billing/new-invoices` stores it as `billing.new-invoices`, unless `--name` says otherwise.

The function's parameter is the feature's scope, and what it returns is the feature's value. It may be async:

| The function | Decides for | Checked with |
| --- | --- | --- |
| `(user: User) => …` | Each user; checks without a scope ask about the signed-in one | `feature.active(f)` |
| `() => …` | The whole application: one value, whoever checks | `feature.active(f)` |
| `(team: Team) => …` | Anything else: a team, a tenant's id | `feature.for(team).active(f)` |

A feature of the whole application is a switch for everyone: decided once, stored once, and changed with `activate` and `deactivate` (below).

```ts
import { defineFeature } from 'mimarjs/feature'

export const newCheckout = defineFeature('new-checkout', () => false)
```

A feature of a team decides for each team:

```ts
import { defineFeature } from 'mimarjs/feature'
import type { Team } from 'app/models/team'

export const teamBilling = defineFeature('team-billing', (team: Team) => team.seats >= 50)
```

A scope is a model's row, a string or a number. A row is stored by its table and key (`teams|7`), so it must be saved before it is checked; a number is stored as its digits, so `7` and `'7'` are one scope.

### Rich values

A feature's value need not be true or false. It may be any JSON data: a string, a number, an array, a plain object. Every value but `false` is active.

```ts
import { defineFeature, lottery } from 'mimarjs/feature'
import type { User } from 'app/models/user'

export const checkoutButton = defineFeature('checkout-button', (_user: User): 'blue' | 'green' => (lottery(1, 2) ? 'blue' : 'green'))
```

`feature.value(checkoutButton)` is `'blue'` or `'green'`, typed `'blue' | 'green' | false`: false for a guest. A function that always gives `true`, or always `false`, makes a feature of type `boolean`, so it can be turned either way. A value that is not JSON data, such as a `Date`, is a type error; a function that returns `undefined` is refused when it runs.

### The lottery

`lottery(1, 10)` is true once in ten draws. A feature's function calls it once for each scope and the answer is stored, so the draw decides a user's value once rather than on every request. The odds are whole numbers: `lottery(3, 100)` for three in a hundred.

### Guests

A feature decided for users is inactive for a guest, and its function does not run. With `{ guests: true }`, the function decides for guests too: it receives `null`, so it must accept it, and all guests share one value.

```ts
import { defineFeature, lottery } from 'mimarjs/feature'
import type { User } from 'app/models/user'

export const holidayBanner = defineFeature('holiday-banner', (user: User | null) => user === null || lottery(1, 2), { guests: true })
```

`{ guests: true }` on a function that takes only a `User` is a type error, since it would be given `null`.

## Checking features

| Call | Gives |
| --- | --- |
| `feature.active(f)`, `feature.inactive(f)` | Whether `f` is active for the signed-in user, or for the application |
| `feature.value(f)` | `f`'s value: `'blue'`, `true`; `false` for a guest |
| `feature.values([a, b])` | Several values by name: `{ 'new-dashboard': true, 'checkout-button': 'blue' }` |
| `feature.for(scope)` | The same checks, and the changes below, for another scope |

Checks without a scope take only features of the application and of the user: a team's feature without `feature.for(team)` is a type error, and so is `feature.for(user)` with a team's feature.

```ts
import { feature } from 'mimarjs/feature'
import { teamBilling } from 'app/features/team-billing'
import type { Team } from 'app/models/team'

export async function canBill(team: Team): Promise<boolean> {
    return feature.for(team).active(teamBilling)
}
```

Within one request, every check of one feature for one scope gives the same answer. The first check's value is remembered until the request ends, even when another request changes the stored value meanwhile. A queued job, a console command and a scheduled task are each one such unit as well. Checks that start together run the function once, and when two servers decide one scope at the same moment, the first value stored wins.

### Features in pages

`feature.values()` reads several features from the store at once. Share them with every [Inertia](inertia.md) page from the middleware:

```ts
import { auth } from 'mimarjs/auth'
import { feature } from 'mimarjs/feature'
import { inertia } from 'mimarjs/inertia'
import { checkoutButton } from 'app/features/checkout-button'
import { newDashboard } from 'app/features/new-dashboard'

export const HandleInertiaRequests = inertia.middleware({
    share: async () => ({
        auth: { user: auth.user() },
        features: await feature.values([newDashboard, checkoutButton]),
    }),
})
```

A page reads `features['checkout-button']`, typed `'blue' | 'green' | false`. A server-rendered [view](views.md) gets the values the same way: check them in the handler and pass them in.

## Requiring a feature on a route

`requireFeature()` answers 400 Bad Request unless the feature is active for the signed-in user, or for the application. Put it after `authenticate()`, since a guest is inactive for a user's feature:

```ts
import { authenticate } from 'mimarjs/auth'
import { requireFeature } from 'mimarjs/feature'
import type { Router } from 'mimarjs/routing'
import { newDashboard } from 'app/features/new-dashboard'
import * as dashboard from 'app/http/handlers/dashboard'

export default (route: Router) => {
    route.get('/dashboard/new', dashboard.show).middleware(authenticate(), requireFeature(newDashboard))
}
```

A feature of another scope says where the request finds it, with `for`:

<!-- setup
import { requireFeature } from 'mimarjs/feature'
import type { Router } from 'mimarjs/routing'
import { teamBilling } from 'app/features/team-billing'
import { show } from 'app/http/handlers/dashboard'
import { Team } from 'app/models/team'
declare const route: Router
const billing = { show }
-->
```ts
route.get('/teams/{team}/billing', billing.show).middleware(
    requireFeature(teamBilling, { for: (request) => Team.findOrFail(request.param('team')) }),
)
```

`requireFeature(teamBilling)` without `for` is a type error. To answer otherwise than 400, such as with a redirect, check the feature in the handler.

## Changing values

```ts
import { feature } from 'mimarjs/feature'
import { checkoutButton } from 'app/features/checkout-button'
import { newDashboard } from 'app/features/new-dashboard'
import type { User } from 'app/models/user'

export async function joinBeta(user: User) {
    await feature.for(user).activate(newDashboard)
    await feature.for(user).activate(checkoutButton, 'green')
}
```

| Call | Does |
| --- | --- |
| `activate(f)`, `activate(f, value)` | Stores `true`, or the value given, for the scope |
| `deactivate(f)` | Stores `false` for the scope |
| `forget(f)` | Removes the scope's stored value, so its next check runs the function again |
| `feature.activateForEveryone(f)`, `(f, value)` | Replaces the stored value of every scope that has one |
| `feature.deactivateForEveryone(f)` | Stores `false` for every scope that has a value |

Without `for()`, `activate`, `deactivate` and `forget` change the signed-in user's value, or the application's; with nobody signed in, a user's feature is refused, so name the user with `feature.for(user)`. `activate` takes only the feature's own values: `activate(checkoutButton)` and `activate(checkoutButton, 'red')` are type errors, since its value is `'blue'` or `'green'`. `deactivate` takes only a feature whose value can be false.

The request that changes a value sees the change at once. Other requests keep the value they remembered until they end.

`activateForEveryone` changes only the values already stored: a scope checked for the first time afterwards still runs the function. To roll a feature out to everyone, change its function to return the new value as well, or purge the stored values after changing it.

## Purging

Purging removes stored values, so each scope is decided again by its next check. Do it after changing a feature's function, or after taking a feature out of the code:

```bash
mimar feature:purge new-dashboard checkout-button
mimar feature:purge --except checkout-button
mimar feature:purge --except-defined
```

Without names, every feature is purged. `--except` keeps one feature; give it once for each. `--except-defined` keeps every feature the application still defines, so it removes only what deleted features left behind. In code, `await feature.purge([newDashboard, 'old-banner'])` takes features or stored names, and resolves to how many values it removed.

## Stores and configuration

| `FEATURE_STORE` | Keeps values |
| --- | --- |
| `database` | In the `features` table, shared by every server and every deployment. The default when a database is configured, outside tests. |
| `memory` | In this process, until it exits: for tests, and for applications without a database. The default otherwise. |

| Variable | Default | Is |
| --- | --- | --- |
| `FEATURE_STORE` | See above | The store |
| `DB_FEATURE_CONNECTION` | The default connection | The database connection the `database` store uses |
| `DB_FEATURE_TABLE` | `features` | Its table |

An unknown `FEATURE_STORE` and a `DB_FEATURE_CONNECTION` that is not a database connection each stop the application at startup, saying what to change.

The `database` store's table is made in a migration:

```ts
import { feature } from 'mimarjs/feature'
import { defineMigration } from 'mimarjs/schema'

export default defineMigration(async () => {
    await feature.createTable()
})
```

| Column | Holds |
| --- | --- |
| `id` | The row's key |
| `name` | The feature's name |
| `scope` | The scope: `users\|1`, `teams\|7`, `acme`; `__global` for the application, `__guest` for guests |
| `value` | The value, as JSON |
| `created_at`, `updated_at` | When it was decided and last changed |

`name` and `scope` together are unique, so one scope has one value.

### Your own store

A package adds a store from its service provider. The store implements `FeatureStore` from `mimarjs/feature`: reading several values at once, adding a value only when none is stored (resolving to the value kept), setting, deleting and purging.

<!-- setup
import type { FeatureStore } from 'mimarjs/feature'
import type { Registrar } from 'mimarjs'
declare class DynamoFeatureStore implements FeatureStore {
    constructor(name: string)
    get: FeatureStore['get']
    add: FeatureStore['add']
    set: FeatureStore['set']
    setForAllScopes: FeatureStore['setForAllScopes']
    delete: FeatureStore['delete']
    purge: FeatureStore['purge']
}
declare const app: Registrar
-->
```ts
app.feature().extend('dynamo', (context) => new DynamoFeatureStore(context.name))
```

Check it with the conformance suite, which runs the built-in stores through the same tests:

<!-- setup
import type { FeatureStore } from 'mimarjs/feature'
declare class DynamoFeatureStore implements FeatureStore {
    constructor(name: string)
    get: FeatureStore['get']
    add: FeatureStore['add']
    set: FeatureStore['set']
    setForAllScopes: FeatureStore['setForAllScopes']
    delete: FeatureStore['delete']
    purge: FeatureStore['purge']
}
-->
```ts
import { testFeatureStore } from 'mimarjs/testing/conformance'

testFeatureStore('dynamo', () => new DynamoFeatureStore('dynamo'))
```

## Testing

Tests use the `memory` store, so each test application starts with no stored values. `feature.fake()` gives features fixed values for the rest of the test, by their stored names, without running their functions or storing anything:

```ts
import { feature } from 'mimarjs/feature'
import { User } from 'app/models/user'
import { test } from 'app/tests/setup'

test('the new dashboard shows for users who have it', async (app) => {
    feature.fake({ 'new-dashboard': true, 'checkout-button': (user: User) => (user.isAdmin() ? 'green' : 'blue') })
    const user = await User.findOrFail(1)

    const response = await app.actingAs(user).get('/dashboard')

    response.assertSee('The new dashboard')
})
```

A faked value is the same for every scope, or a function gives one for each scope. To test the function itself, decide the lottery instead:

| Call | Makes every later draw |
| --- | --- |
| `lottery.alwaysWin()` | Win |
| `lottery.alwaysLose()` | Lose |
| `lottery.fix([true, false])` | Give these results, in order, then draw as before |
| `lottery.reset()` | Random again |

## What it does not do

- No hook that runs before the stored value is read: decide in the function, which runs only for scopes with no stored value, or change the stored values.
- No loading of one feature for many scopes at once: `values()` reads many features for one scope.
- No view directive: check features in the handler, or share `feature.values()` with the pages.
- Checks take the feature, not its name, so a misspelled feature is a type error. Only `feature:purge`, `feature.purge()` and `feature.fake()` take names.
- No events when features are decided or changed.

## Reference

From `mimarjs/feature`:

| Name | What it does |
| --- | --- |
| `defineFeature`, `feature`, `lottery`, `requireFeature` | Described above: defining a feature, checking and changing values, drawing the lottery, guarding a route |
| `isFeature(value)` | Whether a value is a feature made by `defineFeature` |
| `createFeatureTable()` | Makes the `database` store's table: the function `feature.createTable()` calls |
| `featureColumns(table)` | Adds the columns of the `features` table to a migration's blueprint, for a migration that makes the table itself |
| `DatabaseFeatureStore` | The `database` store, on a connection and a table. The framework builds it from `FEATURE_STORE=database`; a package that wraps it or tests against it makes its own |
| `MemoryFeatureStore` | The `memory` store: values kept in this process. For tests, and applications without a database |
| `FeatureManager` | Keeps the application's features and stores, the fake and the lottery. The framework creates it and `feature` calls it; an application rarely needs it |
| `FeatureValueError` | Thrown when a feature's value is not JSON data, such as `undefined` |
| `UnknownFeatureStoreError` | Thrown at startup when `FEATURE_STORE` names a store that is neither built in nor added by a package |
| `scopeKey(scope)` | The key a scope is stored under: `users|42` for a model's row, the string or number itself otherwise. For a store that needs to read a stored scope |
| `purges(purge, name)` | Whether a `FeaturePurge` selects the feature `name`. For a store's own `purge()` |

| Type | Describes |
| --- | --- |
| `Features` | The type of `feature`: the checks and changes without a scope, and `for()` |
| `ScopedFeatures<S>` | What `feature.for(scope)` gives: the checks and changes for one scope |
| `FeatureOptions` | The third argument of `defineFeature`: `guests` |
| `FeatureValue` | What a feature's function may return: JSON data |
| `FeatureValueOf<F>` | The type of a feature's value: `FeatureValueOf<typeof checkoutButton>` is `'blue' \| 'green'` |
| `DecidedValue<V>` | The type a function's value gives: `boolean` when it always returns `true`, or always `false` |
| `FeatureValues<F>` | What `feature.values([a, b])` gives: the values by feature name |
| `AnyFeature` | A feature of any scope and value, for code that takes whichever one it is given |
| `GlobalScope` | The scope of a feature whose function takes no argument: the application as a whole. It exists only as a type |
| `UnscopedFeature` | A feature that can be checked without `for()`: the application's, or the signed-in user's |
| `UnscopedValue<F>` | The value of such a check: `false` is added for a guest when the feature is decided for users |
| `ActivateValue<V>` | The arguments `activate` takes after the feature: the value, which may be left out when the feature can be true |
| `Deactivatable<V>` | Marks a feature `deactivate` accepts: one whose value can be false |
| `RequireFeature` | The type of `requireFeature` |
| `RequireFeatureOptions<S>` | The second argument of `requireFeature`: `for` finds the scope in the request |
| `FeatureStore` | What a store implements; see Your own store |
| `FeatureStoreFactory` | What `app.feature().extend()` takes: a function that builds a store from its name |
| `FeatureKey` | One stored value's place: the feature's name and the scope's key |
| `FeaturePurge` | Which stored features a store's `purge()` removes: those in `only` (all when absent), but none in `except` |
| `FeatureManagerOptions` | What `new FeatureManager()` takes. For a test of the framework itself |
| `DatabaseFeatureStoreOptions` | What `new DatabaseFeatureStore()` takes: the `connection`, the `table` and the `clock` |

## Coming from Laravel

This is Laravel Pennant. `Feature::define('new-dashboard', fn (User $user) => …)` is `defineFeature('new-dashboard', (user: User) => …)` in `app/features/`, found when the application starts as with `Feature::discover()`, and `pennant:feature` is `make:feature`. Checks take the definition instead of its name: `Feature::active('new-dashboard')` is `feature.active(newDashboard)`, `Feature::for($team)` is `feature.for(team)`, and `value()` and `values()` keep their names. A feature with no scope parameter is the application's, as in Pennant, and a nullable scope is `{ guests: true }`, since a parameter's type is not known when the code runs. `Lottery::odds(1, 10)` is `lottery(1, 10)`. `activate`, `deactivate`, `forget`, `activateForEveryone`, `deactivateForEveryone` and `purge` are the same, and `pennant:purge` is `feature:purge`, with `--except-registered` as `--except-defined`. `EnsureFeaturesAreActive::using('new-dashboard')` is `requireFeature(newDashboard)`, and answers 400 as well. The `features` table has the same columns and is made by `feature.createTable()` instead of Pennant's published migration; a scope is stored as `users|1` instead of the model's class and key. Tests use `feature.fake()` instead of redefining features.
