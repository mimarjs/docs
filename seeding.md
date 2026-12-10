# Seeding

A seeder fills the database with rows: the categories every installation needs, or a few hundred fake posts to develop against. Seeders live in `database/seeders/`, and `db:seed` runs them.

```ts
import { defineSeeder } from 'mimarjs/factory'
import { column, Model } from 'mimarjs/model'

class Category extends Model('categories', { id: column.id(), name: column.string() }) {}

export default defineSeeder('database', async () => {
    for (const name of ['News', 'Guides', 'Releases']) await Category.firstOrCreate({ name })
})
```

```bash
npx mimar db:seed
```

`db:seed` runs the seeder named `database`, inside one transaction: if anything fails, nothing is written. Name another seeder to run it instead:

```bash
npx mimar db:seed demo-content
```

## Writing seeders

`defineSeeder(name, run)` takes a name of letters, digits, `.`, `:`, `-` and `_`, and the function that seeds. Export it from a file in `database/seeders/` so that `db:seed` finds it; two seeders with the same name stop the application at startup. `make:seeder` writes one (`make:seeder DemoContent` gives the same name):

```bash
npx mimar make:seeder demo-content
```

That writes `database/seeders/demo-content.ts`:

```ts
import { defineSeeder } from 'mimarjs/factory'

export default defineSeeder('demo-content', async () => {
    //
})
```

A seeder may use models, [factories](factories.md) and [`db`](database.md) alike. Factories are the usual tool for fake data:

```ts
import { defineSeeder } from 'mimarjs/factory'
import { posts } from 'app/database/factories/post'
import { users } from 'app/database/factories/user'

export default defineSeeder('demo-content', async () => {
    const team = await users.count(5).create()
    await posts.recycle(team).count(50).create()
})
```

The run shares one fake data generator, so `fake.unique` values do not repeat within it. Set `FAKER_SEED` to make the same rows again.

## Calling other seeders

`seed(other)` runs another seeder from inside one. Within a run each seeder runs at most once, so two seeders can both depend on a third without it running twice:

```ts
import { defineSeeder, seed } from 'mimarjs/factory'
import categories from 'app/database/seeders/categories'
import demoContent from 'app/database/seeders/demo-content'

export default defineSeeder('database', async () => {
    await seed(categories)
    await seed(demoContent)
})
```

`db:seed` prints each seeder that ran.

## Running seeders

| Command | Does |
| --- | --- |
| `npx mimar db:seed [name]` | Runs the seeder (default `database`) in one transaction |
| `npx mimar migrate:fresh --seed` | Rebuilds the database, then runs the `database` seeder |
| `npx mimar make:seeder <name>` | Writes a new seeder |

`db:seed` takes `--connection=<name>` to seed another connection, and asks for confirmation in production unless given `--force`. A name with no seeder lists the seeders there are:

```text
No seeder is named "demo". The seeders are: database, demo-content. Make one: npx mimar make:seeder demo
```

From code, `runSeeder(seeder)` runs a seeder as `db:seed` does, in one transaction; `seed(seeder)` outside a run runs it without one. In a test, `app.seed(seeder)` does the same as `db:seed` ([Database testing](database-testing.md)).

## Reference

From `mimarjs/factory`:

| Name | What it does |
| --- | --- |
| `defineSeeder(name, run)` | Makes a seeder; export it from `database/seeders/` |
| `seed(seeder)` | Runs another seeder from inside one, at most once per run |
| `runSeeder(seeder)` | Runs a seeder as `db:seed` does, in one transaction |
| `isSeeder(value)` | Whether a value is a seeder |

| Type | Describes |
| --- | --- |
| `Seeder` | What `defineSeeder()` returns: a `name` (what `db:seed` takes) and a `run()` function |

`seed()` and `runSeeder()` return the names of the seeders that ran.

## Coming from Laravel

`DatabaseSeeder` is the seeder named `database`, and `$this->call(OtherSeeder::class)` is `await seed(other)`. A seeder is a value made by `defineSeeder()`, not a class, and is found by its name: `npx mimar db:seed demo-content` instead of `--class=DemoContentSeeder`. The whole run is one transaction.
