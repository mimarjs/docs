# Migrations

Migrations are the history of your database schema, kept in code. Each one is a file in `database/migrations/` that changes the schema a little: creates a table, adds a column. Every copy of the application, from your laptop to production, runs the same files in the same order.

```bash
npx mimar make:migration create_posts_table
```

That writes `database/migrations/2026_12_05_093000_create_posts_table.ts`. Fill in the columns:

```ts
import { defineMigration, schema } from 'mimarjs/schema'

export default defineMigration(async () => {
    await schema.create('posts', (table) => {
        table.id()
        table.foreignId('user_id').constrained().cascadeOnDelete()
        table.string('title')
        table.string('slug').unique()
        table.text('body')
        table.timestamp('published_at').nullable()
        table.timestamps()
    })
})
```

Then run it:

```bash
npx mimar migrate
```

Migrations run in the order of their file names, once each, and only forward: there is no `down` and no rollback. To undo a change, write a new migration that reverses it. In development, `npx mimar migrate:fresh` rebuilds the database from scratch.

## Creating tables

`schema.create(table, (table) => { … })` describes the columns, then creates the table. The callback only describes: it is synchronous, and awaiting inside it is an error.

Columns are `NOT NULL` unless you call `.nullable()`.

| Method | Column |
| --- | --- |
| `id()` | An auto-incrementing big integer primary key, `id` |
| `uuid(name)`, `ulid(name)` | A UUID or a 26-character ULID. For a key: `table.uuid('id').primary()` |
| `foreignId('user_id')`, `foreignUuid(...)`, `foreignUlid(...)` | A column for another table's key; chain `.constrained()` |
| `string(name, length = 255)`, `char(name, length = 255)` | Text up to, or of exactly, `length` characters |
| `text(name)`, `mediumText(name)`, `longText(name)` | Long text (the larger two differ only on MySQL) |
| `integer`, `bigInteger`, `smallInteger`, `tinyInteger` | Whole numbers; `unsignedInteger` and the others for MySQL |
| `decimal(name, precision = 8, scale = 2)` | An exact number, read back as a string |
| `float(name)`, `double(name)` | Floating-point numbers |
| `boolean(name)` | true or false |
| `enum(name, ['draft', 'published'])` | One of the values, checked by the database |
| `json(name)`, `jsonb(name)` | JSON (`jsonb` is stored parsed on PostgreSQL, `json` elsewhere) |
| `date(name)`, `time(name, precision = 0)` | A date; a time of day |
| `timestamp(name, precision = 6)` | An instant, stored in UTC, to the microsecond |
| `timestamps()` | `created_at` and `updated_at`, defaulting to the current time. Models fill them. |
| `binary(name)` | Bytes |
| `rememberToken()` | A nullable `remember_token` |
| `vector(name, dimensions)` | An embedding (PostgreSQL with pgvector, MySQL 9) |

### Column modifiers

<!-- setup
import type { Blueprint } from 'mimarjs/schema'
import { sql } from 'mimarjs/db'
declare const table: Blueprint
-->
```ts
table.string('nickname').nullable()
table.integer('votes').default(0)
table.timestamp('seen_at').useCurrent()
table.string('email').unique()
table.integer('position').index()
table.decimal('price', 10, 2).unsigned().comment('In the store currency')
table.string('middle_name').nullable().after('first_name')   // MySQL only; elsewhere new columns go last
```

`.default()` takes a value, `null`, or an expression as `` sql`…` ``. `.primary()` makes the column the primary key.

### Indexes

<!-- setup
import type { Blueprint } from 'mimarjs/schema'
import { sql } from 'mimarjs/db'
declare const table: Blueprint
-->
```ts
table.index(['user_id', 'published_at'])
table.unique(['team_id', 'email'])
table.primary(['post_id', 'tag_id'])
table.fullText(['title', 'body'])
```

An index is named after its table and columns (`posts_user_id_published_at_index`, `users_email_unique`), unless you pass a name. `fullText()` is for `whereFullText()` on PostgreSQL and MySQL; SQLite has no full-text search and skips it.

### Foreign keys

<!-- setup
import type { Blueprint } from 'mimarjs/schema'
import { sql } from 'mimarjs/db'
declare const table: Blueprint
-->
```ts
table.foreignId('user_id').constrained()                       // references users.id
table.foreignId('author_id').constrained('users').nullOnDelete()
table.foreign('category_code').references('code').on('categories').restrictOnDelete()
```

`constrained()` without a table guesses it from the column: `user_id` becomes `users`, the column's name without `_id` plus `s`. The framework never pluralizes otherwise, so name the table when the guess is wrong; a guess that names no table stops the migration with a message saying so. The actions are `cascadeOnDelete()`, `restrictOnDelete()`, `nullOnDelete()` (make the column nullable) and `cascadeOnUpdate()`.

## Changing tables

```ts
import { defineMigration, schema } from 'mimarjs/schema'

export default defineMigration(async () => {
    await schema.alter('posts', (table) => {
        table.string('subtitle').nullable()
        table.string('title', 500).change()
        table.renameColumn('body', 'content')
        table.dropColumn('legacy_id')
        table.dropIndex(['user_id', 'published_at'])
    })
})
```

`change()` redefines an existing column: its type, nullability, default and comment. On SQLite, changing or dropping a column, a primary key or a foreign key rebuilds the table with its rows, because SQLite cannot do it in place; you write the same migration either way.

| Method | Drops or renames |
| --- | --- |
| `dropColumn('a', 'b')`, `dropTimestamps()` | Columns |
| `renameColumn(from, to)` | A column |
| `dropIndex(nameOrColumns)`, `dropUnique(...)`, `dropFullText(...)`, `dropPrimary()` | Indexes, by name or by their columns |
| `renameIndex(from, to)` | An index |
| `dropForeign(nameOrColumns)` | A foreign key |

## Other schema calls

| Call | Does |
| --- | --- |
| `schema.rename(from, to)`, `schema.drop(table)`, `schema.dropIfExists(table)` | Rename or drop a table |
| `schema.hasTable(table)`, `schema.hasColumn(table, column)`, `schema.hasIndex(table, nameOrColumns, type?)` | Check what is there |
| `schema.tables()`, `schema.columns(table)`, `schema.indexes(table)`, `schema.foreignKeys(table)` | Describe the database |
| `schema.withoutForeignKeyConstraints(work)` | Run `work` with foreign keys checked at the end instead of statement by statement |
| `schema.connection('reporting')` | The same calls on another connection |
| `schema.dropAllTables()` | Drop every table and view |

A migration may also write rows with [`db`](database.md) or a model, for a change of data that goes with a change of schema.

## Transactions and failures

What a failed migration leaves behind depends on the database:

- **PostgreSQL** runs each migration in a transaction of its own. A failed one is rolled back; the ones before it stay. A statement that refuses to run in a transaction, such as `create index concurrently`, needs `defineMigration(async () => { … }, { transaction: false })`.
- **SQLite** runs the whole batch in one transaction, each migration in a savepoint. A failed one is rolled back; the ones before it are kept. Foreign keys are off during the run and checked after each migration.
- **MySQL and MariaDB** apply each schema change as it runs and cannot roll it back. When a migration fails, the error lists the statements that stay applied, so you can undo them or make the migration skip them.

The error names the migration, says what was rolled back and what was not, and ends with what to do: `Fix <the file>, then run: npx mimar migrate`.

Each run holds a lock (an advisory lock on PostgreSQL, `get_lock` on MySQL, the transaction itself on SQLite), so two deploys started together never run a migration twice: the second waits and says so.

## Commands

| Command | Does |
| --- | --- |
| `npx mimar migrate` | Runs the migrations that have not run, as one batch |
| `npx mimar migrate:fresh` | Drops every table and view, then runs every migration. `--seed` then runs the [database seeder](seeding.md). |
| `npx mimar migrate:status` | Lists each migration as `Ran`, `Pending`, `Pending, out of order` or `Ran, file missing`. `--pending` lists only those that have not run, and exits with 1 when there are any. |
| `npx mimar db:wipe` | Drops every table and view |
| `npx mimar schema:dump` | Writes the schema to `database/schema/<connection>-schema.sql` |
| `npx mimar make:migration <name>` | Writes a new migration |

Each takes `--connection=<name>`; `--json` on `migrate:status` writes JSON. `migrate`, `migrate:fresh` and `db:wipe` ask for confirmation in production, unless given `--force`.

When the database in `.env` does not exist yet, `migrate` says so and offers to create it. In `local` and `testing`, after migrating, it warns about every [model](models.md) whose columns differ from its table.

### Naming

`make:migration` guesses the table from the name. `create_posts_table` writes a `schema.create('posts', …)` with `id()` and `timestamps()`; `add_slug_to_posts_table` writes a `schema.alter('posts', …)`. `--create=posts` or `--table=posts` names the table when the guess would be wrong. A file name is `YYYY_MM_DD_HHMMSS_name.ts`, in lower case with underscores, and the file's default export is its migration.

A migration whose name sorts before one that already ran still runs, and `migrate` warns that it ran out of order.

## Schema dumps

After many migrations, `npx mimar schema:dump` writes the current schema, and the list of migrations that made it, to one SQL file. `migrate` and `migrate:fresh` on an empty database load that file first, then run only the migrations it does not cover. The test database is built the same way, so a long history stays fast to load. `--prune` deletes the migration files the dump covers.

PostgreSQL dumps need `pg_dump` and `psql` on your `PATH`, MySQL and MariaDB dumps `mysqldump` and `mysql` (or the `mariadb-` tools). SQLite needs no tool.

## Migrations from packages

A package ships its migrations in a folder and registers it from its service provider:

```ts
import { defineProvider } from 'mimarjs'

export const BillingProvider = defineProvider({
    name: 'billing',
    register(app) {
        app.migrations().add(new URL('../database/migrations', import.meta.url))
    },
})
```

They run with the application's, ordered by name.

## Reference

From `mimarjs/schema`:

| Name | What it does |
| --- | --- |
| `defineMigration(run, options?)` | Makes a migration: the default export of a file in `database/migrations/` |
| `schema` | The calls of [Creating tables](#creating-tables), [Changing tables](#changing-tables) and [Other schema calls](#other-schema-calls) |
| `Blueprint` | The `table` the callbacks of `schema.create()` and `schema.alter()` receive: every column and index method in this guide |
| `ColumnDefinition` | One column. `string()`, `integer()` and the others return it, and its modifiers (`nullable()`, `default()`, `unique()`, …) return it again, so they chain |
| `ForeignIdColumnDefinition` | What `foreignId()`, `foreignUuid()` and `foreignUlid()` return: a column with `constrained()` |
| `ForeignKeyDefinition` | What `constrained()` and `foreign()` return: `references()`, `on()` and the delete and update actions |
| `SchemaDefinitionError` | A definition the builder cannot use: a bad name, a missing argument, a modifier in the wrong place |
| `isMigration(value)` | Whether a value is a migration `defineMigration()` made |

| Type | Describes |
| --- | --- |
| `Migration`, `MigrationOptions` | A migration, and the options of `defineMigration()` (`transaction`, from [Transactions and failures](#transactions-and-failures)) |
| `TableInfo`, `ColumnInfo`, `IndexInfo`, `ForeignKeyInfo` | What `schema.tables()`, `columns()`, `indexes()` and `foreignKeys()` return, in the database's own terms: a column's `type` is `varchar(255)`, its `default` is SQL text |
| `DefaultValue`, `ColumnDefault` | What `default()` takes (a value, or an expression as `` sql`…` ``), and how a column stores it |
| `ForeignKeyAction` | `cascade`, `restrict`, `set null` or `no action`: what a foreign key does when the row it points at is deleted or changed |

### For drivers and the framework

An application does not need these. They are for a package that supports another database, and for the framework's own migrator.

| Name | What it does |
| --- | --- |
| `SchemaBuilder` | The class behind `schema` and `schema.connection()`, bound to one connection. `toSql(table, define)` returns the statements a `create()` would run, without running them. |
| `schemaGrammarFor(connection)` | The schema grammar for a connection's database |
| `SchemaGrammar` | The class a database's schema grammar extends: it writes `create table`, `alter table` and the statements that read the schema |
| `SqliteSchemaGrammar`, `PgsqlSchemaGrammar`, `MysqlSchemaGrammar`, `MariadbSchemaGrammar` | The schema grammars of the built-in databases |
| `ForeignKeyViolationError` | SQLite rebuilt a table, and rows now point at nothing; nothing was changed. The message names the rows. |
| `indexName(table, suffix, columns)` | The name the builder gives an index: `posts_user_id_published_at_index` |
| `splitTopLevel(text, separator)`, `withoutComments(text)` | Split SQL text at a separator outside quotes, comments and parentheses, and strip its comments. The framework uses them to load a [schema dump](#schema-dumps) one statement at a time. |

| Type | Describes |
| --- | --- |
| `SchemaPlan`, `SchemaCommand` | What a callback asked for, as plain data (`table.plan()`): the table and its changes in order |
| `ColumnSpec`, `ColumnType`, `IndexSpec`, `IndexKind`, `ForeignKeySpec` | One column, index or foreign key as plain data, which a grammar turns into SQL |

## Coming from Laravel

The same commands, file names and `Blueprint` methods, with `schema.create()` instead of `Schema::create()`. Migrations have no `down()`, so there is no `migrate:rollback` or `migrate:refresh`: in development use `migrate:fresh`, and in production fix forward with a new migration. Columns are `NOT NULL` unless marked `nullable()`, as in Laravel. `timestamp()` stores microseconds and `timestamps()` defaults to the current time.
