# Database

Mimar talks to SQLite, PostgreSQL, MySQL and MariaDB. You can query in three ways: SQL you write with the `sql` tag, the [query builder](queries.md), and [models](models.md). All three share the connections, transactions and value conversions this guide describes.

```ts
import { abort } from 'mimarjs'
import { db, sql } from 'mimarjs/db'
import { type HttpRequest, json } from 'mimarjs/http'

interface PostRow {
    id: number
    title: string
}

export async function show(request: HttpRequest<{ post: string }>) {
    const id = request.paramInt('post')
    const post = await db.selectOne<PostRow>(sql`select id, title from posts where id = ${id}`)
    if (!post) abort(404)
    return json(post)
}
```

`${id}` is not pasted into the text: it is sent to the database as a bound value, so it cannot change the query.

## Configuration

A new application uses SQLite in `database/database.sqlite`. It needs no server and nothing to install. To use another database, set `DATABASE_URL` in `.env`:

```ini
DATABASE_URL=postgres://mimar:secret@127.0.0.1:5432/shop
```

The scheme picks the driver: `postgres://`, `postgresql://` or `pgsql://` for PostgreSQL, `mysql://`, `mariadb://`, and `sqlite:` followed by a path (`sqlite:database/database.sqlite`, `sqlite::memory:`). `?sslmode=require` sets TLS; other query parameters are passed to the driver as they are.

Instead of a URL, you can set the parts. A URL wins over them.

| Variable | Default | Meaning |
| --- | --- | --- |
| `DB_CONNECTION` | `sqlite` | `sqlite`, `pgsql`, `mysql` or `mariadb` |
| `DATABASE_URL` | none | The whole connection in one value |
| `DB_HOST` | `127.0.0.1` | The server |
| `DB_PORT` | `5432` for PostgreSQL, `3306` for MySQL and MariaDB | |
| `DB_DATABASE` | `database/database.sqlite` for SQLite, `mimar` otherwise | For SQLite, a path from the application root, or `:memory:` |
| `DB_USERNAME`, `DB_PASSWORD` | `postgres` or `root`, empty | |
| `DB_POOL_MAX` | `10` | Connections per process |
| `DB_POOL_TIMEOUT` | `10s` | How long a query waits for a free connection |
| `DB_STATEMENT_TIMEOUT` | `30s` | How long one statement may run. PostgreSQL and MariaDB apply it to every statement, MySQL to `select` statements; SQLite has no limit. |
| `DB_SSL` | `disable` for SQLite and this machine, `prefer` otherwise | `prefer`, `require`, `verify-full` or `disable` |

A connection whose settings cannot work (an unknown scheme, a missing driver package) stops the application at startup, with every problem listed.

### TLS

`DB_SSL`, or `?sslmode=` in the URL, says how the connection uses TLS:

| Mode | Encrypts | Checks the certificate | Stops |
| --- | --- | --- | --- |
| `disable` | No | No | Nothing. Use it only for a database on this machine |
| `prefer` | When the server offers TLS | No | Someone who can only listen. Someone who can change traffic can answer that the server has no TLS, and the connection, password included, goes on unencrypted |
| `require` | Always | No | Someone who can only listen. Someone who can change traffic can present a certificate of their own and read everything, password included |
| `verify-full` | Always | Yes: issued by an authority Node.js trusts, for the host name the connection uses | Someone on the network path |

Use `verify-full` for any database reached over a network. `prefer`, the default for a remote host, lets a first connection work; it is not protection. Connect by the name on the certificate, not by IP address, unless the certificate lists the address. A provider that signs database certificates with its own authority (Amazon RDS, Google Cloud SQL, Azure Database) publishes that authority's certificate: start Node.js with `NODE_EXTRA_CA_CERTS=/path/to/bundle.pem` so it is trusted.

### More connections

The variables above build the connection named `default`. Add others in `config/database.ts`:

```ts
import { defineConfig } from 'mimarjs'

export default defineConfig('database', (database, env) => {
    database.connections.reporting = { url: env.required('REPORTING_DATABASE_URL') }
})
```

A connection takes `driver`, `url`, `host`, `port`, `database`, `username`, `password`, `poolMax`, `poolTimeout`, `statementTimeout`, `ssl` and `options` (passed to the driver). Set `database.default` to use another connection when none is named.

Queries run on the current connection, which is `default` unless you say otherwise. Switch it for a block of work, or pick a connection by name:

```ts
import { db, sql } from 'mimarjs/db'

const totals = await db.usingConnection('reporting', () => db.select(sql`select region, sum(total) as total from orders group by region`))
const orders = await db.connection('reporting').table('orders').where('status', 'paid').count()
```

`db.usingConnection()` applies to every query inside, at any depth, models included.

## Drivers

| Database | Driver | Package |
| --- | --- | --- |
| SQLite | `sqlite` | none: Node's built-in `node:sqlite` |
| PostgreSQL | `pgsql` | `pg` |
| MySQL, MariaDB | `mysql`, `mariadb` | `mysql2` |

Install the package of the database you use:

```bash
npm install pg
```

Without it the application does not start, and says which command to run. Each connection opens its pool on its first query, so an application that never queries never connects.

A package adds a driver from its service provider with `app.db().extend('libsql', () => libsqlDriver())`, and a connection with `driver: 'libsql'` then uses it. `testDatabaseDriver` from `mimarjs/testing/conformance` runs the tests the built-in drivers pass against it.

`betterSqliteDriver()` is the same SQLite driver on the `better-sqlite3` package instead of `node:sqlite`, for an application that prefers it. Install `better-sqlite3`, then register it under a name of its own: `app.db().extend('better-sqlite', () => betterSqliteDriver())` and `driver: 'better-sqlite'` on the connection.

A SQLite file database runs in WAL mode with one connection that writes and a few read-only ones, foreign keys on, and a 5 second wait when the database is busy. `:memory:` is one connection.

## Running SQL

| Call | Returns |
| --- | --- |
| ``db.select<T>(sql`…`)`` | Every row, as `T[]` |
| ``db.selectOne<T>(sql`…`)`` | The first row, or `null` |
| ``db.execute(sql`…`)`` | The number of rows changed |
| ``db.statement(sql`…`)`` | `{ rows, affected, insertId }` |
| ``db.cursor<T>(sql`…`)`` | The rows one at a time, for `for await` |
| `db.table<T>(name)` | A [query builder](queries.md) |

They take only `sql` fragments. A plain string is refused, so a value can never be concatenated into a query by accident.

The `sql` tag has helpers for the parts that cannot be bound values:

```ts
import { db, sql } from 'mimarjs/db'

const ids = [3, 5, 8]
const column = 'title'
const rows = await db.select(sql`select ${sql.identifier(column)} from posts where id in ${sql.list(ids)} order by ${sql.raw('created_at desc')}`)

const conditions = [sql`published = ${true}`, sql`votes > ${10}`]
const popular = await db.select(sql`select id from posts where ${sql.join(conditions, sql` and `)}`)
```

| Helper | Gives |
| --- | --- |
| `sql.identifier(name)` | A table or column name, quoted for the database. `'posts.id'` is qualified. |
| `sql.list(values)` | `(?, ?, ?)`, one bound value each. An empty array throws: SQL has no empty list. |
| `sql.join(fragments, separator?)` | The fragments joined, with a comma when no separator fragment is given |
| `sql.raw('text')` | Text inserted as it is. TypeScript accepts only a string literal; the check is not made at run time, so from JavaScript or after a cast never pass it text built from input. |
| `sql.empty` | Nothing, for a part that is sometimes absent |

## Values

Values are converted the same way on every database, in both directions.

```ts
import { now } from 'mimarjs'
import { db } from 'mimarjs/db'

await db.table('events').insert({
    name: 'Launch',
    starts_at: now().add({ hours: 2 }),
    is_public: true,
    details: { seats: 40, tags: ['public'] },
})
```

| You send | It is stored as |
| --- | --- |
| `Temporal.Instant` (or `ZonedDateTime`) | A UTC timestamp |
| `Temporal.PlainDate`, `PlainTime`, `PlainDateTime` | Their text form |
| `boolean`, `bigint` | What the database uses for them |
| `Uint8Array` | Bytes |
| A plain object or array | JSON text |
| `null` | NULL |

A `Date` is refused: Mimar uses Temporal for times, and `fromDate(date)` from `mimarjs/time` converts one. `undefined`, `NaN` and `Infinity` are refused too, with the position of the value in the message.

When rows are read, each value is converted by its column's type: timestamps become `Temporal.Instant`, dates `Temporal.PlainDate`, times `Temporal.PlainTime`, booleans `boolean` (also on MySQL and SQLite, which store 0 and 1), JSON columns are parsed, and decimals stay strings, so no cent is lost. Integers are numbers, or `bigint` when they are too large for a number.

A timestamp keeps the text the database sent and is parsed the first time you use it, so a row sent as JSON writes that text without making an instant. It is a `Temporal.Instant`, and `instanceof`, `equals`, `Temporal.Instant.compare`, `toZonedDateTimeISO`, `toLocaleString` and the rest work on it as on any other. Two things differ from an instant Temporal made: `Intl.DateTimeFormat#format` takes it as `Temporal.Instant.from(value)`, and `assert.deepStrictEqual` does not compare it with one. Compare instants with `equals`, in tests too: `deepStrictEqual` finds any two instants Temporal made equal, whatever their times.

## Transactions

```ts
import { db } from 'mimarjs/db'

export async function transfer(from: number, to: number, amount: number) {
    await db.transaction(
        async () => {
            await db.table('accounts').where('id', from).decrement('balance', amount)
            await db.table('accounts').where('id', to).increment('balance', amount)
            await db.afterCommit(() => console.info(`Moved ${amount} from ${from} to ${to}`))
        },
        { attempts: 3 },
    )
}
```

The transaction commits when the callback returns and rolls back when it throws; the error is then rethrown. Every query inside it, at any depth, runs in it: you pass nothing along. Await every query before the callback returns. A query that runs after the transaction ended throws `TransactionClosedError`.

- **Nesting.** A `db.transaction()` inside another one is a savepoint: its own failure rolls back only its own work.
- **Retries.** `{ attempts: 3 }` runs the callback again after a deadlock or a serialization failure, up to three times in all. Other errors are not retried.
- **Isolation.** `{ isolation: 'serializable' }` takes `read uncommitted`, `read committed`, `repeatable read` or `serializable`. SQLite transactions are always serializable.
- **Another connection.** `{ connection: 'reporting' }` opens the transaction there. The options are the type `DatabaseTransactionOptions` (`attempts`, `isolation`, `connection`); `TransactionOptions` is the same without `connection`, for `db.connection('reporting').transaction()`.
- **After the commit.** `db.afterCommit(callback)` runs the callback once the outermost transaction commits, never after a rollback, and at once when no transaction is open. Its errors are reported, not thrown. Use it for work that must not happen if the data is rolled back: sending mail, calling another service.
- **Outside the transaction.** `db.outsideTransaction(work)` runs `work` on a connection of its own, for a row that must survive a rollback (an audit entry). SQLite has one writer, which the open transaction holds, so there it throws; use `db.afterCommit()` instead.

`db.inTransaction()` says whether a transaction is open. There is no manual begin or commit: the callback is the transaction. On SQLite a transaction takes the write lock when it starts, so two transactions never deadlock halfway through.

## Locking rows

Inside a transaction, `lockForUpdate()` keeps other transactions from changing the rows you read until yours ends:

```ts
import { db } from 'mimarjs/db'

await db.transaction(async () => {
    const seat = await db.table<{ id: number; taken: boolean }>('seats').where('id', 12).lockForUpdate().firstOrFail()
    if (!seat.taken) await db.table('seats').where('id', seat.id).update({ taken: true })
})
```

`sharedLock()` lets others read but not change the rows; `skipLocked()` skips rows another transaction holds (a queue of work); `noWait()` fails at once instead of waiting. SQLite has no row locks: its transactions lock the whole database, so these are ignored there.

## Many rows

`db.cursor()` reads rows one at a time instead of loading them all:

```ts
import { db, sql } from 'mimarjs/db'

for await (const row of db.cursor<{ email: string }>(sql`select email from users`)) {
    console.info(row.email)
}
```

Inside a transaction the rows are read in one go, because the transaction's connection is shared. The query builder adds `chunkById()` and `lazyById()`, which page through a table by its primary key; see [Query builder](queries.md#many-rows).

## Errors

A failed statement throws `QueryError`. Its `kind` says what went wrong, the same on every database: `unique`, `foreignKey`, `notNull`, `check`, `deadlock`, `serialization`, `lockTimeout`, `connection`, `unknownTable`, `unknownColumn`, `syntax`, `canceled` or `other`. `databaseCode` is the database's own code and `sql` the statement. Bound values are never in the message, so a password does not end up in a log.

```ts
import { QueryError, UniqueConstraintError, db } from 'mimarjs/db'

export async function subscribe(email: string) {
    try {
        await db.table('subscribers').insert({ email })
        return 'subscribed'
    } catch (error) {
        if (error instanceof UniqueConstraintError) return 'already subscribed'
        if (error instanceof QueryError && error.kind === 'foreignKey') return 'unknown list'
        throw error
    }
}
```

| Error | When | Status |
| --- | --- | --- |
| `QueryError` | A statement failed | 500 |
| `UniqueConstraintError` | A unique index refused a value (a `QueryError`) | 500 |
| `UnknownColumnError` | A query named a column the table lacks; the message lists the columns it has | 500 |
| `RecordNotFoundError` | `firstOrFail()` or `sole()` found no row | 404 |
| `DatabaseUnavailableError` | The server could not be reached; the message says where it looked | 503 |
| `PoolTimeoutError` | No connection became free in time | 503 |
| `UnknownConnectionError` | A connection name that is not configured | 500 |
| `MissingDriverPackageError` | The driver's package (`pg`, `mysql2`) is not installed; the message gives the `npm install` command | 500 |
| `UnsupportedByDatabaseError` | A feature the database does not have, with what to use instead | 500 |
| `InvalidIdentifierError` | `sql.identifier()` was given an empty name, or one with a NUL character | 500 |
| `EmptySqlListError` | `sql.list([])`: SQL has no empty list | 500 |
| `UnbindableValueError` | A value that cannot be sent to the database (`undefined`, a `Date`), with its position | 500 |
| `UnreadableValueError` | A stored value that is not valid for its column's type, such as text that is not JSON in a JSON column; the message names the column | 500 |
| `InvalidConnectionError` | A connection whose settings cannot work. It is reported at startup, with the other problems | 500 |
| `PoolClosedError` | A query ran after the application began to shut down | 500 |

## Watching queries

Every statement is published on a Node diagnostics channel, `databaseQueryChannel`. Subscribe once per process, for example in `main.ts` before `app.run()`, to log slow queries or count them:

```ts
import { databaseQueryChannel } from 'mimarjs/db'
import { log } from 'mimarjs/log'

databaseQueryChannel.subscribe({
    asyncEnd(event) {
        if (event.durationMs > 500) log.warning('Slow query', { sql: event.sql, durationMs: event.durationMs, connection: event.connection })
    },
})
```

An event is a `QueryEvent`. It has `connection`, `driver`, `operation` (`select`, `insert`, `begin`, …), `sql`, `bindings` (how many values were bound), `inTransaction`, and, once the statement ends, `rows` and `durationMs`. The values themselves are included, as `values`, only when `APP_DEBUG` is on. In tests, `app.queryLog()` reads the same events (see [Database testing](database-testing.md)).

## Inspecting a connection

```bash
npx mimar db:show
npx mimar db:show --connection=reporting --json
```

`db:show` prints the driver, where the connection points (never the password), the server's version and the pool's size.

## Kysely

For a report the query builder does not express well, `mimarjs/db/kysely` gives a [Kysely](https://kysely.dev) instance on the current connection. Install `kysely` first:

```bash
npm install kysely
```

```ts
import { kysely } from 'mimarjs/db/kysely'

interface Database {
    orders: { id: number; customer_id: number; total: string; status: string }
    customers: { id: number; name: string }
}

const rows = await kysely<Database>()
    .selectFrom('orders')
    .innerJoin('customers', 'customers.id', 'orders.customer_id')
    .select(['customers.name', 'orders.total'])
    .where('orders.status', '=', 'paid')
    .execute()
```

Its queries run in the current transaction, appear on the query channel and convert values like every other query. Open transactions with `db.transaction()`, not Kysely's own `transaction()`, which throws. `kysely<Database>('reporting')` uses another connection.

## Reference

From `mimarjs/db`:

| Call | Does |
| --- | --- |
| `db.select`, `db.selectOne`, `db.execute`, `db.statement`, `db.cursor` | Run a `sql` fragment |
| `db.table(name)` | A query builder on a table |
| `db.transaction(work, { attempts, isolation, connection })` | Run `work` in a transaction |
| `db.afterCommit(callback)` | Run once the transaction commits |
| `db.outsideTransaction(work)` | Run outside the open transaction |
| `db.inTransaction()` | Whether a transaction is open |
| `db.usingConnection(name, work)` | Make `name` the current connection inside `work` |
| `db.connection(name?)` | A connection: `table()`, `transaction()`, `afterCommit()`, `version()` |
| `sql`, `sql.identifier`, `sql.list`, `sql.join`, `sql.raw`, `sql.empty` | Build SQL with bound values |
| `isSql(value)` | Whether a value is a fragment the `sql` tag built |
| `databaseQueryChannel` | Every statement, as it runs |

From `mimarjs/db/kysely`:

| Name | What it does |
| --- | --- |
| `kysely<Database>(connection?)` | Kysely on a connection |
| `KyselyTransactionError` | Thrown by Kysely's own `transaction()`; open transactions with `db.transaction()` instead |

| Type | Describes |
| --- | --- |
| `Sql` | A fragment the `sql` tag builds: text with its bound values |
| `CompiledSql` | A statement ready to run: its `sql` text and its `bindings`, in order |
| `QueryEvent` | What `databaseQueryChannel` publishes for each statement |
| `DatabaseTransactionOptions`, `TransactionOptions` | The options of `db.transaction()`, and of a connection's `transaction()` |

The errors are in [Errors](#errors).

### For drivers and the framework

An application does not need these. They are for a package that adds a database driver, for the test harness, and for the framework itself.

| Name | What it does |
| --- | --- |
| `sqliteDriver(options?)` | The SQLite driver, on `node:sqlite`. For a driver package: `options.load` supplies another SQLite implementation, as `betterSqliteDriver` does. |
| `betterSqliteDriver()` | The SQLite driver on `better-sqlite3` (see [Drivers](#drivers)) |
| `pgsqlDriver()` | The PostgreSQL driver |
| `mysqlDriver(name?)` | The MySQL driver; `mysqlDriver('mariadb')` is MariaDB's |
| `builtInDriver(name)` | The driver factory for `sqlite`, `pgsql`, `mysql` or `mariadb`, or `undefined` |
| `classifySqlite(error)`, `classifyPgsql(error)`, `classifyMysql(error)` | Turn a driver's error into a failure `kind` (`unique`, `deadlock`, …) and the database's code. For a driver package: reuse them when the database behind the driver is the same. |
| `BaseGrammar` | The class a database's grammar extends: it writes the `select`, `insert`, `update` and `delete` statements from a query's state |
| `SqliteGrammar`, `PgsqlGrammar`, `MysqlGrammar`, `MariadbGrammar` | The grammars of the built-in databases |
| `concat(parts)` | Joins `sql` fragments with nothing between them, for a grammar |
| `quoteQualified(name, dialect)` | Quotes `table.column` segment by segment; `*` stays as it is |
| `describeConnection(config)` | Where a connection points, for messages: never its password |
| `GenericPool` | The connection pool the MySQL and PostgreSQL drivers use. For a driver package that has no pool of its own. |
| `DatabaseManager` | The application's connections, resolved from the container. Applications call `db`, which uses it. |
| `DatabaseConnection` | One named connection, which `db.connection()` returns. Also the `hold()` method the test harness uses to run each test in a transaction. |
| `resolveConnection(name, config, basePath)` | Turns one connection's settings (the URL, then the separate fields, then the driver's defaults) into the values a driver connects with |
| `ambientConnection()`, `withConnection(name, work)` | The name of the current connection, and what `db.usingConnection()` does. The framework uses them to carry the connection across a request. |
| `emptyState` | A query with nothing in it: the state a new builder starts from |
| `operators` | The comparison operators the builder accepts, as a list |
| `bindValue`, `readValue`, `readColumn`, `readInstant`, `formatInstant`, `parseInstant`, `familyOf`, `safeInteger` | The conversions of [Values](#values), one function at a time. For a driver package: `bindValue` converts a value on its way in, `readColumn` a result value on its way out, `familyOf` finds a column's family from its declared type. |

| Type | Describes |
| --- | --- |
| `DatabaseManagerOptions`, `DatabaseConnectionOptions`, `PoolOptions` | The options of `DatabaseManager`, of `DatabaseConnection` (a pool opened elsewhere) and of `GenericPool` |
| `HeldTransaction` | The transaction a test holds open and rolls back (`connection.hold()`) |
| `SqliteDriverOptions`, `SqliteOpener`, `SqliteHandle`, `SqliteStatement` | What `sqliteDriver()` takes, and the small surface a SQLite implementation provides |
| `SqlDialect` | How a database writes placeholders and quotes names; each grammar provides one |
| `BindStyle` | How a driver wants booleans, big integers, instants and bytes sent, for `bindValue()` |
| `ValueFamily` | The column type families the conversions know: `instant`, `date`, `time`, `boolean`, `json`, `integer`, `decimal`, `binary`, `text`, `unknown` |
| `QueryState`, `SelectItem`, `From`, `Join`, `Lock`, `Union`, `Conjunction`, `DatePart`, `AggregateFunction` | A query as plain data, which a grammar turns into SQL |
| `QueryRunner`, `QuerySource` | What a query builder runs on, and what it is built from. The framework gives models theirs. |

The [query builder](queries.md#reference) has its own types.

## Coming from Laravel

`DB::select('… where id = ?', [$id])` is ``db.select(sql`… where id = ${id}`)``: the values sit where they belong and are still bound. `DB::transaction()` is `db.transaction()`, with `attempts` instead of a number argument; there is no `DB::beginTransaction()`. `DB::listen()` is a subscription to `databaseQueryChannel`. Dates are `Temporal` values, not Carbon, and are stored in UTC.
