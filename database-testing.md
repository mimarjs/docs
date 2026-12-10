# Database testing

Tests that read and write the database run against a real one, never a fake, and each test starts from the same empty, migrated database. Turn it on in `tests/setup.ts`:

```ts
import { Application } from 'mimarjs'
import { defineTests } from 'mimarjs/testing'

const app = Application.configure({ basePath: `${import.meta.dirname}/..` }).create()

export const test = defineTests(app, {
    env: { LOG_CHANNEL: 'null' },
    refreshDatabase: true,
})
```

Then a test creates what it needs, acts, and checks the database:

```ts
import { posts } from 'app/database/factories/post'
import { users } from 'app/database/factories/user'
import { Post } from 'app/models/post'
import { test } from 'app/tests/setup'

test('an author publishes a draft', async (app) => {
    const author = await app.create(users)
    const draft = await app.create(posts, { userId: author.id, publishedAt: null })

    const response = await app.post(`/posts/${draft.id}/publish`)

    response.assertRedirect()
    await app.assertDatabaseMissing(Post, { id: draft.id, publishedAt: null })
    await app.assertDatabaseCount(Post, 1)
})
```

## How it works

**One database per test process.** The first test of a process prepares the test database for the default connection:

- **SQLite:** a new database in memory.
- **PostgreSQL, MySQL and MariaDB:** a numbered copy of the database in `.env`: for `shop`, `shop_test_1`, `shop_test_2`, …; for a name that already ends in `_test`, such as `shop_test`, the same names. The process takes the lowest copy no other running test process holds, and keeps it until it exits, so test files that run in parallel processes never share one. A missing copy is created, so the database user needs permission to create databases. On PostgreSQL the copy is created through the `postgres` database.

**Migrated when the migrations change.** The copy records a stamp of the migration files and the [schema dump](migrations.md#schema-dumps). When they have not changed, the database is reused as it is, so a run starts fast. When they have, it is rebuilt from scratch, and the test says so in its diagnostics:

```text
Rebuilding the test database shop_test_1: the migrations changed since it was built.
```

**Each test in a transaction.** Every test runs inside a transaction that is rolled back when it ends, so nothing one test writes is seen by another. Requests made with `app.get()`, `app.post()` and the others run in the same transaction, as do commands and anything else the test calls.

- `db.transaction()` in your code becomes a savepoint, and rolling it back works as it would in production.
- `db.afterCommit()` callbacks run when your code's outermost transaction ends, as they would after a real commit.
- On PostgreSQL, a statement that fails (a unique violation the test expects) does not break the test's transaction: the test can go on querying.

## Creating data

| Call | Does |
| --- | --- |
| `app.create(factory, overrides?)` | `factory.create(overrides)`: one row, or an array after `count()` |
| `app.createMany(factory, n, overrides?)` | `n` rows |
| `app.seed(seeder)` | Runs a [seeder](seeding.md) as `db:seed` does |

Create what each test needs with [factories](factories.md). A seeder is for data every test assumes, such as a list of countries.

## Assertions

| Assertion | Checks |
| --- | --- |
| `assertDatabaseHas(Post, { title: 'Hello', userId: user.id })` | A row matches the values. With a model, values use its property names and types. |
| `assertDatabaseHas('posts_tags', { post_id: 1, tag_id: 2 })` | The same for a table without a model, by column names |
| `assertDatabaseMissing(target, values)` | No row matches |
| `assertDatabaseCount(target, n)` | The table has exactly `n` rows |
| `assertDatabaseEmpty(target)` | The table has no rows |
| `assertModelExists(row)`, `assertModelMissing(row)` | The row is still in its table, or gone, by its key |

They are all async: `await` them. A failure shows what is there, so you see at once which value was wrong:

```text
Expected a row in posts with { title: 'Hello', userId: 1 }, but there is none. posts has 2 rows; the closest:
  { id: 4, title: 'Hello!', userId: 1 }
  { id: 5, title: 'Goodbye', userId: 2 }
```

## Counting queries

`app.expectQueryCount(n, work)` runs `work` and fails unless it ran exactly `n` statements. It catches a list that runs one query per row, the N+1 problem, before it ships:

<!-- setup
import { posts } from 'app/database/factories/post'
import { test } from 'app/tests/setup'
-->
```ts
test('the post list runs a fixed number of queries', async (app) => {
    await app.createMany(posts, 10)
    const response = await app.expectQueryCount(2, () => app.get('/posts'))   // the posts, then their users
    response.assertOk()
})
```

The failure lists the statements that ran:

```text
Expected 2 queries, but 11 ran:
  1. select * from "posts" order by "created_at" desc
  2. select * from "users" where "id" in (?)
  3. select * from "users" where "id" in (?)
  …
```

`app.queryLog()` returns every statement the test's application ran, in order, as the events described in [Watching queries](database.md#watching-queries). Both leave out transaction control (`begin`, savepoints) and the test harness's own statements.

## Things to know

- **Ids are not reset.** A rollback does not rewind auto-increment counters, so ids keep growing across tests. Never assert a literal id; use the row you created: `post.id`.
- **Schema changes on MySQL commit.** MySQL commits around `create table` and other schema statements, so a test that changes the schema cannot be rolled back. The next test notices and rebuilds the database, with a note in its diagnostics.
- **Only the default connection** gets a test database. Other connections in `config/database.ts` point where the environment says; set them in `env` in `tests/setup.ts`.
- **Code that opens its own connection** outside the test, such as `db.outsideTransaction()` inside one of your transactions on PostgreSQL or MySQL, does not see the test's uncommitted rows.
- **Point CI at a server** with `env` in `tests/setup.ts` or the CI environment: `DATABASE_URL=postgres://ci:ci@127.0.0.1:5432/app` gives copies named `app_test_1` and up.

## Coming from Laravel

`refreshDatabase: true` is the `RefreshDatabase` trait, for the whole suite: migrate once, then a transaction per test. Unlike Laravel, parallel test processes each get their own numbered database without extra setup, and the database is migrated again only when the migrations change. `assertDatabaseHas`, `assertDatabaseMissing`, `assertDatabaseCount`, `assertDatabaseEmpty`, `assertModelExists` and `assertModelMissing` keep their names; `expectQueryCount()` has no Laravel equivalent.
