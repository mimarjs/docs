# Query builder

The query builder writes SQL for you, the same way on every database. Column names are quoted and values are bound, always. `db.table()` starts a query on a table; [models](models.md) use the same builder, with their own property names.

```ts
import { db } from 'mimarjs/db'

interface PostRow {
    id: number
    title: string
    votes: number
}

const popular = await db
    .table<PostRow>('posts')
    .where('status', 'published')
    .where('votes', '>', 100)
    .orderByDesc('votes')
    .limit(10)
    .get()
```

Each clause returns a new builder and leaves the old one as it was, so a base query can be shared and extended. Nothing runs until a terminal method such as `get()`, `first()`, `count()` or `update()` is awaited. The type argument (`PostRow`) is the shape of the rows you read; without it a row is a plain record.

## Reading rows

| Call | Returns |
| --- | --- |
| `get()` | Every matching row, as an array |
| `first()` | The first row, or `null` |
| `firstOrFail()` | The first row; `RecordNotFoundError`, a 404, when there is none |
| `sole()` | The only row; an error when there is none or more than one |
| `find(id)` | The row with this primary key (`id`), or `null` |
| `value('title')` | One column of the first row, or `null` |
| `pluck('title')` | One column of every row |
| `exists()`, `doesntExist()` | Whether any row matches |

### Aggregates

<!-- setup
import { db } from 'mimarjs/db'
-->
```ts
await db.table('orders').where('status', 'paid').count()      // a number
await db.table('orders').sum('total')                         // a number, 0 when no row matches
await db.table('orders').avg('total')                         // a number, or null
await db.table('orders').max('created_at')                    // the column's own type: a Temporal.Instant here
```

`sum()` and `avg()` return JavaScript numbers. For an exact decimal total, select it yourself: ``selectRaw(sql`sum(total) as total`)``.

### Choosing columns

<!-- setup
import { db, sql } from 'mimarjs/db'
-->
```ts
db.table('posts').select('id', 'title as heading', 'users.name')
db.table('posts').select('id').addSelect('title')
db.table('posts').selectRaw(sql`count(*) as total`)
db.table('posts').distinct().select('author_id')
```

## Where clauses

<!-- setup
import type { QueryBuilder } from 'mimarjs/db'
declare const query: QueryBuilder<Record<string, unknown>>
-->
```ts
query.where('status', 'published')                  // =
query.where('votes', '>=', 100)                     // = != < <= > >= like 'not like' ilike
query.where('deleted_at', null)                     // is null; '!=' null is is not null
query.where((q) => q.where('a', 1).orWhere('b', 2))  // (a = 1 or b = 2)
query.orWhere('featured', true)
query.whereNot('status', 'draft')
```

A value of `undefined` is refused, and so is comparing `null` with `<` or `>`: both are bugs that would otherwise match nothing in silence.

| Clause | Matches |
| --- | --- |
| `whereIn('id', [1, 2, 3])`, `whereNotIn(...)` | Values in a list, or a subquery. An empty list in `whereIn` matches no row; in `whereNotIn`, every row. |
| `whereNull('col')`, `whereNotNull('col')` | NULL, or not |
| `whereBetween('votes', [1, 100])`, `whereNotBetween(...)` | Both ends included |
| `whereColumn('updated_at', '>', 'created_at')` | Two columns compared |
| `whereDate('created_at', '2026-03-01')`, `whereYear`, `whereMonth`, `whereDay`, `whereTime` | Part of a timestamp, in UTC |
| `wherePast('ends_at')`, `whereFuture('starts_at')` | Before or after now, by the application's clock |
| `whereToday('created_at')` | Within today, in `APP_TIMEZONE` |
| `whereLike('name', 'ann%')`, `whereNotLike(...)` | A pattern, case-insensitive on every database; `{ caseSensitive: true }` |
| `whereFullText(['title', 'body'], 'database')` | A full-text search (PostgreSQL and MySQL; MySQL needs a `FULLTEXT` index on exactly these columns). Options: `{ language, mode: 'natural' \| 'boolean' }` |
| `whereJsonContains('tags', 'news')`, `whereJsonDoesntContain(...)` | The JSON value at a path is the value, or an array holding it |
| `whereJsonLength('tags', '>', 2)` | The length of a JSON array |
| `whereExists(query)`, `whereNotExists(query)` | Whether a subquery finds a row |
| ``whereRaw(sql`votes > downvotes * ${factor}`)`` | A condition in SQL, with bound values |

Most have an `or` form: `orWhereIn`, `orWhereNull`, `orWhereBetween`, `orWhereLike`, `orWhereExists`, `orWhereRaw` and so on. The JSON clauses take a path after `->`: `whereJsonContains('preferences->languages', 'en')`, with `[0]` for an array element (`'preferences->languages[0]'`).

### Subqueries

A builder can stand where a list or a value goes:

```ts
import { db, sql } from 'mimarjs/db'

const authors = db.table('users').select('id').where('active', true)
const posts = await db.table('posts').whereIn('author_id', authors).get()

const commented = await db
    .table('posts')
    .whereExists(db.table('comments').whereColumn('comments.post_id', 'posts.id'))
    .select('id', 'title')
    .selectSub(db.table('comments').selectRaw(sql`count(*)`).whereColumn('comments.post_id', 'posts.id'), 'comment_count')
    .get()
```

## Values from a request

Column names are quoted, so a name taken from a request cannot change the statement, but it can name any column the query reaches. `orderBy(sort)` with `sort` straight from the query string accepts `password_hash` or a joined table's column, and the order of the rows then gives that column's values away. Check the name against the columns you allow before it reaches `orderBy()`, `select()`, `groupBy()`, `where()` or `sql.identifier()`:

<!-- setup
import { v } from 'mimarjs/validation'
import { db } from 'mimarjs/db'
import type { HttpRequest } from 'mimarjs/http'
declare const request: HttpRequest
-->
```ts
const { sort } = await request.query({ sort: v.enum(['title', 'created_at', 'votes']).required() })
const posts = await db.table('posts').orderBy(sort).get()
```

Values are bound with the type JavaScript gives them. On MySQL and MariaDB a number compared with a text column is compared as a number: text that does not start with a digit reads as 0, so `where('token', 0)` matches every token that starts with a letter. PostgreSQL and SQLite compare it as text. Validated input already has its rule's type (`v.string()` refuses a number); validate any value from raw JSON, another service or a queue payload to the column's type before it reaches `where()`.

## Joins

<!-- setup
import { db, type QueryBuilder } from 'mimarjs/db'
declare const latestPosts: QueryBuilder<Record<string, unknown>>
-->
```ts
db.table('posts').join('users', 'users.id', 'posts.author_id')
db.table('posts').join('users as u', 'u.id', '=', 'posts.author_id')
db.table('posts').leftJoin('users', (join) => join.on('users.id', 'posts.author_id').where('users.active', true))
db.table('sizes').crossJoin('colors')
db.table('users').joinSub(latestPosts, 'latest', 'latest.author_id', 'users.id')
```

A join's callback receives a `JoinClause`. Its conditions take `on`, `orOn`, `where`, `orWhere`, `whereNull`, `whereNotNull` and `whereIn`. `leftJoinSub` joins a subquery with a left join.

## Grouping, ordering and limits

<!-- setup
import { db, sql } from 'mimarjs/db'
-->
```ts
db.table('orders').select('customer_id').selectRaw(sql`sum(total) as spent`).groupBy('customer_id').havingRaw(sql`sum(total) > ${1000}`)
db.table('posts').orderBy('title').orderByDesc('created_at')
db.table('posts').latest()                // order by created_at desc; oldest() for asc; both take a column
db.table('posts').inRandomOrder()
db.table('posts').reorder('title')        // drops the orders so far, then orders by title
db.table('posts').limit(20).offset(40)    // or forPage(3, 20)
```

`having(column, operator, value)` compares a grouped column; for an aggregate, use `havingRaw()`.

## Conditional clauses and scopes

`when()` adds clauses only when a value is set, which keeps filters readable:

```ts
import { db } from 'mimarjs/db'

export function search(filters: { status?: string; author?: number }) {
    return db
        .table('posts')
        .when(filters.status, (query, status) => query.where('status', status))
        .when(filters.author, (query, author) => query.where('author_id', author))
        .latest()
        .get()
}
```

A scope is a plain function that takes a query and returns it. Apply it with `scope()`:

```ts
import { db, type QueryBuilder } from 'mimarjs/db'

const published = <T extends object>(query: QueryBuilder<T>) => query.whereNotNull('published_at')
const byAuthor = <T extends object>(query: QueryBuilder<T>, author: number) => query.where('author_id', author)

const posts = await db.table('posts').scope(published).scope(byAuthor, 7).get()
```

`union(query)` and `unionAll(query)` combine two queries. `toSql()` returns the statement and its bound values without running anything, which helps when a query does not do what you expect.

## Writing

```ts
import { now } from 'mimarjs'
import { db } from 'mimarjs/db'

const id = await db.table('posts').insertGetId({ title: 'Hello', status: 'draft', created_at: now() })
await db.table('tags').insert([{ name: 'news' }, { name: 'events' }])
await db.table('posts').where('id', id).update({ status: 'published' })
await db.table('posts').where('id', id).increment('votes')
await db.table('posts').where('status', 'spam').delete()
```

| Call | Returns |
| --- | --- |
| `insert(row)`, `insert([rows])` | The number of rows inserted, in one statement |
| `insertGetId(row, column?)` | The generated primary key |
| `insertOrIgnore(rows)` | The number inserted; rows a unique index refuses are skipped. On MySQL this is `insert ignore`, which also skips rows with other errors. |
| `upsert(rows, uniqueBy, update?)` | Inserts, or updates the row whose `uniqueBy` columns match. `update` names the columns to change (default: every column given except `uniqueBy`), or gives the values. MySQL counts an updated row as two. |
| `update(values)` | The number of rows matched |
| `increment(column, by = 1, extra?)`, `decrement(...)` | Changes the column in the database (`votes = votes + 1`), with other values to write |
| `delete()` | The number deleted |

A value may be a `sql` fragment, for a database expression: ``update({ seen_at: sql`current_timestamp` })``.

`update()`, `increment()`, `decrement()` and `delete()` refuse to run without a where clause, because a forgotten `where()` would change every row:

```text
update() has no where clause, so it would change every row of "posts". Add a where(), or call all() first to say that every row is meant: db.table('posts').all().update()
```

Call `all()` when every row is meant: `db.table('sessions').all().delete()`.

## Many rows

`get()` loads every row into memory. For a large table, read it in pages:

```ts
import { db } from 'mimarjs/db'

await db.table('users').chunkById(500, async (users) => {
    for (const user of users) console.info(user['email'])
})

for await (const user of db.table('users').where('active', true).lazyById()) {
    console.info(user['email'])
}
```

| Call | Reads |
| --- | --- |
| `chunkById(size, callback, column?)` | Pages by the primary key (`where id > last order by id`), so rows the callback changes or deletes are not skipped. Return `false` from the callback to stop. |
| `lazyById(size = 1000, column?)` | Each row, a page at a time by the primary key |
| `chunk(size, callback)` | Pages by `limit` and `offset`. It needs an `orderBy()` on a unique column, or pages could overlap. |
| `cursor()` | One row at a time, streamed from the database |

## Locks

Inside a [transaction](database.md#transactions): `lockForUpdate()`, `sharedLock()`, `skipLocked()`, `noWait()`. See [Locking rows](database.md#locking-rows).

## Errors

| Error | When |
| --- | --- |
| `RecordNotFoundError` (404) | `firstOrFail()` or `sole()` found no row: `No row of "posts" matches the query.` |
| `MultipleRecordsFoundError` | `sole()` found more than one |
| `UnscopedWriteError` | `update()` or `delete()` without a where clause or `all()` |
| `UnknownColumnError` | A column the table does not have; the message lists the columns it has |
| `InvalidQueryError` | A call that cannot make a valid query: an unknown operator, a negative limit, `undefined` as a value |

## Reference

From `mimarjs/db`:

| Name | What it does |
| --- | --- |
| `QueryBuilder<T>` | The builder `db.table()` returns, with every method in this guide. A [scope](#conditional-clauses-and-scopes) takes and returns one. |
| `JoinClause` | The builder a join's callback receives: `on`, `orOn`, `where`, `orWhere`, `whereNull`, `whereNotNull` and `whereIn` |
| `Subquery` | A query as it is used inside another. The builder makes one when you pass it to `whereIn()`, `whereExists()`, `selectSub()` or `joinSub()`; an application rarely builds one itself. |

| Type | Describes |
| --- | --- |
| `Subqueryable` | Anything a builder accepts as a subquery: a `db.table()` builder or a model query |
| `Operator` | The comparison operators of `where()`: `=`, `!=`, `<`, `<=`, `>`, `>=`, `like`, `not like`, `ilike`. Any other is a type error, and a run-time one. |
| `LikeOptions` | The last argument of `whereLike()`: `{ caseSensitive: true }` |
| `FullTextOptions` | The last argument of `whereFullText()`: `{ language, mode }` |
| `JsonPath` | The keys and array indexes after a JSON column, as `'preferences->languages[0]'` is read |
| `Values` | One row's values for `insert()`, `update()` and `upsert()`: a value is bound, an `Sql` fragment is written as it is |
| `InsertOptions` | How a grammar writes an insert: `ignore` skips rows a unique index refuses (`insertOrIgnore()`), `returning` names the column `insertGetId()` reads |

The grammars, query state and other types that connect the builder to a database are in [Database](database.md#for-drivers-and-the-framework).

## Coming from Laravel

The same builder: `DB::table('posts')->where(...)->get()` is `db.table('posts').where(...).get()`, and nearly every method keeps its name. The differences: the builder is immutable. `query.where(...)` returns a new query instead of changing `query`, so chain or assign it, and a shared base query is safe to extend. `get()` returns an array, not a collection. Raw parts take `sql` fragments instead of strings with `?`. `update()` and `delete()` without a where clause need `all()`. There is no `paginate()` on `db.table()`: [pagination](pagination.md) is on model queries.
