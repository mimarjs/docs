# Models

A model is a class for one table. Its columns are declared once, in code, and every row you read is an instance of the class, typed from that declaration: `post.title` is a `string`, `post.publishedAt` a `Temporal.Instant | null`, and a misspelt column is a compile error.

```ts
import { type HttpRequest, json } from 'mimarjs/http'
import { column, Model } from 'mimarjs/model'

export class Post extends Model('posts', {
    id: column.id(),
    title: column.string(),
    body: column.text(),
    publishedAt: column.timestamp().nullable(),
    ...column.timestamps(),
}) {
    isPublished(): boolean {
        return this.publishedAt !== null
    }
}

export async function show(request: HttpRequest<{ post: string }>) {
    const post = await Post.fromRoute(request, 'post')
    return json({ data: post, published: post.isPublished() })
}
```

Keep models in `app/models/`, one per file; they are found there when the application starts. `make:model` writes one:

```bash
npx mimar make:model Post --migration
```

The table is the class name in snake case plus `s` (`BlogPost` → `blog_posts`) unless `--table=` names it; `--migration` also writes the [migration](migrations.md) that creates it.

## Declaring columns

The table name is always written out: `Model('posts', { … })`. Properties are camelCase, and each maps to the snake_case column of the same name: `publishedAt` is `published_at`. A column with another name says so: `title: column.string().named('legacy_title')`.

| Declaration | A row holds |
| --- | --- |
| `column.id()` | `number`, the auto-increment primary key; `create()` leaves it out |
| `column.uuid()`, `column.ulid()` | `string`; `.generated()` has the framework fill it (a version 7 UUID, or a ULID) |
| `column.foreignId()` | `number`, a key of another table |
| `column.string()`, `column.text()` | `string` |
| `column.integer()`, `column.float()` | `number` |
| `column.bigint()` | `number`; `.asBigInt()` reads it as a `bigint`, for values beyond 2^53 |
| `column.decimal()` | `string`, so no digit is lost |
| `column.boolean()` | `boolean` |
| `column.enum(['draft', 'published'])` | `'draft' \| 'published'`; other values are refused on write |
| `column.json<{ theme: string }>()` | The type you give, parsed on read and serialized on write |
| `column.timestamp()` | `Temporal.Instant`, stored in UTC |
| `column.date()`, `column.time()` | `Temporal.PlainDate`, `Temporal.PlainTime` |
| `column.binary()` | `Uint8Array` |
| `column.password()` | A `PasswordHash`. Writes take a `Password`, hashed before it is stored. Hidden. |
| `column.encrypted<T>()` | `T`, encrypted at rest with `APP_KEY`. Hidden. |
| `column.vector(1536)` | `Float32Array`, an embedding |
| `...column.timestamps()` | `createdAt` and `updatedAt`, filled by the framework |

| Modifier | Means |
| --- | --- |
| `.nullable()` | The value may be `null`, and `create()` may leave it out |
| `.default()` | The database has a default, so `create()` may leave it out; the stored value is read back |
| `.hidden()` | Never sent to the browser or written to JSON |
| `.named('column_name')` | The database's name for the column |

The primary key is `id`. A model keyed by another column says so with `static override primaryKey = 'uuid'`.

A model may have methods, like `isPublished()` above. It may not have a constructor, fields, getters, setters or private members: rows are made by the framework, so none of them would work. The application refuses to start, saying which model and why.

## Reading rows

```ts
import { column, Model } from 'mimarjs/model'

class Post extends Model('posts', {
    id: column.id(),
    title: column.string(),
    votes: column.integer().default(),
    publishedAt: column.timestamp().nullable(),
    ...column.timestamps(),
}) {}

const post = await Post.find(1)                    // Post | null
const sure = await Post.findOrFail(1)              // Post, or a 404
const some = await Post.findMany([1, 2, 3])
const popular = await Post.query().whereNotNull('publishedAt').where('votes', '>', 100).latest().get()
const titles = await Post.query().pluck('title')   // string[]
```

`Post.query()` is the [query builder](queries.md), with the model's property names and values checked by the compiler: `where('votes', 'many')` does not compile. Rows come back as `Post` instances. `latest()` orders by `createdAt`.

| Call | Returns |
| --- | --- |
| `Post.find(id)`, `Post.findOrFail(id)`, `Post.findMany(ids)` | Rows by primary key |
| `Post.fromRoute(request, 'post')` | The row a route parameter names; see below |
| `Post.all()` | Every row (for small tables) |
| `Post.query()....get()`, `first()`, `firstOrFail()`, `sole()` | Rows matching a query |
| `Post.query().select('id', 'title').get()` | Plain objects with those columns, not instances |
| `Post.on('reporting')` | A query on another connection |

`findOrFail()`, `firstOrFail()` and `fromRoute()` throw `ModelNotFoundError` when there is no row, which renders as a 404: `No Post has the key 1.`

### Rows from routes

`Post.fromRoute(request, 'post')` reads the `{post}` parameter and finds the row by its primary key. A model that appears in URLs by another column declares it, and `route()` then uses that column too:

```ts
import { type HttpRequest, json } from 'mimarjs/http'
import { column, Model } from 'mimarjs/model'

export class Page extends Model('pages', {
    id: column.id(),
    slug: column.string(),
    title: column.string(),
}) {
    static override routeKey = 'slug'
}

export async function show(request: HttpRequest<{ page: string }>) {
    return json({ data: await Page.fromRoute(request, 'page') })
}
```

A parameter that cannot be a value of the column (`abc` for an integer key) is a 404 without a query. `Page.fromRoute(request, 'page', 'id')` looks up by another column for one route. On a query, `fromRoute()` finds the row among that query's rows: `user.related('posts').fromRoute(request, 'post')` is a 404 for another user's post.

## Creating rows

```ts
import { column, Model } from 'mimarjs/model'

class Subscriber extends Model('subscribers', {
    id: column.id(),
    email: column.string(),
    name: column.string().nullable(),
    confirmed: column.boolean().default(),
    ...column.timestamps(),
}) {}

const subscriber = await Subscriber.create({ email: 'ada@example.com' })
// subscriber.id, subscriber.confirmed and subscriber.createdAt are read back

const [row, created] = await Subscriber.firstOrCreate({ email: 'grace@example.com' }, { name: 'Grace' })
const updated = await Subscriber.updateOrCreate({ email: 'ada@example.com' }, { name: 'Ada' })
```

`create()` takes every required column and any of the optional ones (nullable, with a default, or filled by the framework); a missing or unknown column is a compile error. It returns the new row, with its generated key and database defaults.

| Call | Does |
| --- | --- |
| `Post.create(values)` | Inserts one row and returns it, with hooks |
| `Post.firstOrCreate(attributes, values?)` | The first row matching `attributes`, or a new one; and whether it is new |
| `Post.updateOrCreate(attributes, values?)` | Updates the first row matching `attributes`, or creates one |
| `Post.insertMany(rows)` | Inserts many rows in one statement. No hooks; returns the count. |
| `Post.upsert(rows, uniqueBy, update?)` | Inserts, or updates rows whose `uniqueBy` columns match. No hooks. |

## Updating and deleting

Columns are read-only: `post.title = 'New'` does not compile. A row changes through `update()`, which writes the columns and changes the object to match:

<!-- setup
import { Post } from 'app/models/blog'

declare const post: Post
-->
```ts
await post.update({ title: 'A better title' })           // updatedAt is set too
await post.increment('votes')                            // votes = votes + 1 in the database, read back
await post.refresh()                                     // read the row again
await post.delete()                                      // the object stays readable; a later write throws
await Post.destroy([4, 5, 6])                            // by key, one at a time, so hooks run
```

A query writes many rows at once: `Post.query().where('votes', '<', 0).update({ publishedAt: null })`, `...delete()`. These convert values and set `updatedAt`, but run no hooks, and like every query they need a where clause or `all()`.

## Hooks

Hooks run before a model's own writes: `create()`, `row.update()` and `row.delete()` (and `destroy()`, `firstOrCreate()`, `updateOrCreate()`). `creating` and `updating` may return changed values; any hook may throw to stop the write.

```ts
import { column, Model, type ModelHooks } from 'mimarjs/model'
import { slug } from 'mimarjs/str'

export class Article extends Model('articles', {
    id: column.id(),
    title: column.string(),
    slug: column.string(),
    publishedAt: column.timestamp().nullable(),
}) {
    static override hooks: ModelHooks<typeof Article> = {
        creating: (values) => ({ ...values, slug: slug(values.title) }),
        updating: (_article, values) => (values.title === undefined ? values : { ...values, slug: slug(values.title) }),
        deleting: (article) => {
            if (article.publishedAt !== null) throw new Error('Unpublish the article before deleting it.')
        },
    }
}
```

The `ModelHooks<typeof Article>` annotation is needed: it types `values` and the row. A hook runs inside the write's transaction, so what it writes is rolled back with it. Query-builder writes, `insertMany()` and `upsert()` skip hooks.

After the write, the model dispatches its [events](events.md#model-events), `Article.created`, `Article.updated` and `Article.deleted`, which wait for the surrounding transaction to commit. A hook can change or stop a write; a listener reacts to one that happened.

## Scopes

A scope is a named function of a query. Apply it with `scope()`:

```ts
import { column, Model, type Query } from 'mimarjs/model'

class Post extends Model('posts', {
    id: column.id(),
    userId: column.foreignId(),
    publishedAt: column.timestamp().nullable(),
}) {}

export const published = (query: Query<typeof Post>) => query.whereNotNull('publishedAt').wherePast('publishedAt')
export const byAuthor = (query: Query<typeof Post>, userId: number) => query.where('userId', userId)

const posts = await Post.query().scope(published).scope(byAuthor, 7).get()
```

## JSON

A row turns into JSON with its camelCase property names, without hidden columns. `json(post)` and `json({ data: posts })` send it; `post.toJSON()` gives the object. Timestamps become ISO 8601 strings, a `bigint` becomes a string, and a vector an array. [Relationships](relationships.md) appear once they are loaded.

## Passwords and secrets

```ts
import { hash, Password } from 'mimarjs/hash'
import { column, Model } from 'mimarjs/model'

class User extends Model('users', {
    id: column.id(),
    email: column.string(),
    password: column.password(),
    apiToken: column.encrypted().nullable(),
}) {}

const user = await User.create({ email: 'ada@example.com', password: new Password('correct horse battery') })
const valid = await hash.check(new Password('correct horse battery'), user.password)
```

A `password()` column hashes a `Password` before it is stored, and holds the hash. An `encrypted()` column is encrypted with `APP_KEY` on write and decrypted on read. Both are hidden, so they never reach a response. `v.password()` in [validation](validation.md) gives a `Password`.

## Validation rules

String and number rules check the database through a model: `unique(Model, column)` and `exists(Model, column?)`.

```ts
import { column, Model } from 'mimarjs/model'
import { anyone, input, v } from 'mimarjs/validation'

class User extends Model('users', { id: column.id(), email: column.string() }) {}
class Team extends Model('teams', { id: column.id(), name: column.string() }) {}

export const Invite = input({
    email: v.string().required().email().unique(User, 'email'),
    teamId: v.number().required().exists(Team),
}).authorize(anyone)
```

`unique(User, 'email', { ignore: user })` lets the row being edited keep its value; `{ where: (query) => … }` narrows the rows that count. `exists(Team, 'id', (query) => query.where(…))` does the same for `exists`.

## Checking models against the database

When the application starts, each model is checked: its relationships find their keys, it has a primary key column, and no two models share a table. A problem stops the application with a message that says what to write instead.

The columns are compared with the tables on demand:

```bash
npx mimar model:check
npx mimar model:show Post
```

`model:check` lists each difference between the models and their tables, such as `Post.title: the table "posts" has no column "title".`, and exits with 1 when there is one. `migrate` prints the same warnings in `local` and `testing`. `model:show Post` prints the model's table, columns, relationships and hooks. Both take `--json`.

The same checks run from code, for a test or a tool of your own:

```ts
import { compareModels, describeModel, relationsOf } from 'mimarjs/model'
import { Post } from 'app/models/blog'

const differences = await compareModels([Post])          // each: { model, table, property, message }
for (const difference of differences) console.info(difference.message)

const { table, primaryKey, columns } = describeModel(Post)  // what `model:show` prints
const relationships = relationsOf(Post)                      // the declared relationships, by name
```

`compareModel(model, connection?)` does the same for one model, and both take the connection to compare against; the default is the current one.

## Reference

| Static | Does |
| --- | --- |
| `query()`, `on(connection)` | A query on the model's table |
| `find`, `findOrFail`, `findMany`, `all`, `fromRoute` | Read rows |
| `create`, `firstOrCreate`, `updateOrCreate`, `insertMany`, `upsert` | Write rows |
| `destroy(ids)` | Delete by key, with hooks |
| `loadMany(rows, ...relationships)` | Load [relationships](relationships.md) onto rows already read |
| `primaryKey`, `routeKey`, `hooks` | Override to configure |

| Row method | Does |
| --- | --- |
| `update(values)`, `increment(column, by?)`, `decrement(column, by?)` | Write, and change the row to match |
| `delete()` | Delete the row |
| `refresh()` | Read the row again |
| `load(...relationships)`, `related(name)` | [Relationships](relationships.md) |
| `toJSON()` | The row as JSON, without hidden columns |

| Error | When |
| --- | --- |
| `ModelNotFoundError` (404) | No row has the key or matches the query |
| `UnknownModelColumnError` | Values name a column the model lacks: `Post has no column "titel". Its columns are: …` |
| `InvalidModelValueError` | A value the column cannot hold: an enum value not in its list, an integer out of range |
| `ModelDefinitionError` | A model used in an unsupported way, such as `new Post()` |

From `mimarjs/model`, beyond what the tables above name:

| Name | What it does |
| --- | --- |
| `Column`, `KeyColumn`, `BigIntColumn` | The classes behind `column.*()`. `KeyColumn` is what `uuid()` and `ulid()` return (it adds `.generated()`), `BigIntColumn` what `bigint()` returns (it adds `.asBigInt()`). You write `column.string()`, not `new Column()`. |
| `isColumn(value)` | Whether a value is a column declaration |
| `ModelBase` | The class every model extends, and the home of the statics and row methods above. You extend `Model('posts', { … })`, which returns it. |
| `isModel(value)` | Whether a value is a model class |
| `displayName(model)` | The model's name for messages: `Post` |
| `relationsOf(model)` | The relationships a model declares, by name, without a row |
| `describeModel(model)` | A model's table, primary key, columns, relationships and hooks, as `model:show` prints them |
| `compareModel(model, connection?)`, `compareModels(models, connection?)` | The differences between models and their tables, as `model:check` finds them |
| `checkModels(found)` | The problems with a set of models (relationship keys, primary keys, shared tables), as found at startup. For the framework and its tests; an application is checked when it starts. |
| `readModelValue(model, column, value)` | A stored value as its column's declared type. For a driver or tool that reads rows itself. |
| `ModelQuery` | The class of `Post.query()`: the [query builder](queries.md) for a model, with `with()`, `has()`, `paginate()` and the rest |

| Type | Describes |
| --- | --- |
| `AnyColumn` | Any column declaration, for code that takes one without knowing its type |
| `Columns` | A model's columns, by property name: the object given to `Model('posts', { … })` |
| `ColumnKind` | The kind of a column: `'id'`, `'string'`, `'timestamp'` and so on |
| `ColumnOptions` | What a declaration says about its column at run time: kind, nullable, default, hidden, name |
| `ColumnTypes` | The types a declaration carries; only the type system reads it |
| `ReadValue<C>`, `WriteValue<C>` | The value a row holds for a column, and the one `create()` and `update()` accept (they differ for `password()`) |
| `Row<C>` | The read-only columns of a row |
| `CreateValues<C>`, `UpdateValues<C>` | What `create()` takes (every required column, any optional one) and what `update()` takes (any column) |
| `OptionalColumn<C>`, `HiddenColumn<C>`, `NumericColumn<C>` | The columns `create()` may leave out, the hidden ones, and those `increment()` accepts |
| `RuntimeModel` | A model class as the runtime sees it, for code that takes any model: `describeModel(model: RuntimeModel)` |
| `ModelDescription`, `ColumnDescription`, `RelationDescription` | What `describeModel()` returns: the model, each column and each relationship |
| `Drift` | One difference between a model and its table: `model`, `table`, `property` and `message` |
| `FoundModel` | A model and the file it was found in, as `checkModels()` takes it |
| `ModelMeta`, `ColumnMeta` | A model's columns as the framework reads them: property, database name and options. For a driver or tool. |
| `QueryModel`, `ModelSource`, `LoadNode`, `ResolvedRelation` | What a model query needs from its model: the plumbing between `ModelQuery` and a model. The framework uses them; an application rarely needs them. |

## Coming from Laravel

Eloquent's ideas, with the columns written down: the class declares its columns and their types instead of finding them at run time, so rows are typed and the compiler checks queries. There is no `save()`, `fill()`, `$fillable` or attribute setter: `create()` takes exactly the columns, and `update()` writes and changes the row in one call. `new Post()` is not used; `Post.create({ … })` inserts and `Post.find(id)` reads. Mass assignment cannot happen, because only declared columns are accepted. `$hidden` is `.hidden()`, casts are the column types, accessors are methods, and observers are listeners of the model events (`Post.created`, `Post.updated`, `Post.deleted`), with the `creating`, `updating` and `deleting` hooks for what must happen inside the write. Route model binding is `Post.fromRoute(request, 'post')`.
