# Factories

A factory makes rows of a model with believable fake values, so a test or a seeder says only what matters to it. Define one per model in `database/factories/`:

```ts
import { defineFactory } from 'mimarjs/factory'
import { belongsTo, column, Model } from 'mimarjs/model'

class User extends Model('users', {
    id: column.id(),
    name: column.string(),
    email: column.string(),
    password: column.password(),
}) {}

class Post extends Model('posts', {
    id: column.id(),
    userId: column.foreignId(),
    title: column.string(),
    body: column.text(),
    publishedAt: column.timestamp().nullable(),
}) {
    override relations() {
        return { user: belongsTo(() => User) }
    }
}

export const users = defineFactory(User, (fake) => ({
    name: fake.name(),
    email: fake.unique.email(),
    password: fake.password(),
}))

export const posts = defineFactory(Post, (fake) => ({
    title: fake.sentence(4),
    body: fake.paragraphs(2),
    publishedAt: fake.past('1 year'),
}))
```

`await posts.create()` then inserts a post and returns it. Its `userId` is left out of the definition: the post belongs to a user, so the `users` factory makes one for it.

The definition must return every column `create()` requires, except the foreign keys of `belongsTo` relationships; a missing or unknown column is a compile error. Exporting the factory from a file in `database/factories/` registers it for its model. A model has one factory; a second one for the same model stops the application at startup. `make:factory` writes one, with a fake value guessed for each column:

```bash
npx mimar make:factory Post
```

That writes `database/factories/post.ts`, exporting `posts`.

## Making rows

<!-- setup
import { posts } from 'app/database/factories/post'
-->
```ts
const post = await posts.create()                                     // one row
const many = await posts.count(3).create()                            // an array of three
const draft = await posts.create({ publishedAt: null })               // values over the definition's
const drafts = await posts.state({ publishedAt: null }).count(5).create()
const values = posts.make()                                           // the values only, nothing inserted
```

Each method returns a new factory, so a variant can be kept and reused:

<!-- setup
import { posts } from 'app/database/factories/post'
-->
```ts
export const drafts = posts.state({ publishedAt: null })
export const recent = posts.state((fake) => ({ publishedAt: fake.past('7 days') }))
```

`state()` takes values, or a function of the generator and the row's index. Rows are created with the model's `create()`, so its [hooks](models.md#hooks) run.

### Sequences

<!-- setup
import { posts } from 'app/database/factories/post'
import { users } from 'app/database/factories/user'
-->
```ts
await posts.count(4).sequence((index) => ({ title: `Chapter ${index + 1}` })).create()
await users.count(4).sequence({ name: 'Ada' }, { name: 'Grace' }).create()      // Ada, Grace, Ada, Grace
```

## Related rows

| Call | Makes |
| --- | --- |
| `for('user', user)` | Rows that belong to this user |
| `for('user', users.state({ … }))` | One user from the factory, shared by all the rows |
| `has('comments', comments.count(3))` | Three comments for each row, through a `hasMany` or `hasOne` |
| `attach('tags', tags.count(2), pivot?)` | Two tags linked to each row through a `belongsToMany`; or given rows |
| `recycle(rows)` | Uses these rows as the parents of every `belongsTo` to their model, here and in the factories this one uses |

<!-- setup
import { comments } from 'app/database/factories/comment'
import { posts } from 'app/database/factories/post'
import { tags } from 'app/database/factories/tag'
import { users } from 'app/database/factories/user'
-->
```ts
const author = await users.create({ name: 'Ada' })
await posts.for('user', author).has('comments', comments.count(3)).attach('tags', tags.count(2)).count(5).create()

const team = await users.count(3).create()
await posts.recycle(team).count(20).create()        // twenty posts among three users, not twenty new users
```

When the values leave out a `belongsTo` foreign key, the parent comes, in order, from `for()`, from a recycled row, or from the parent model's factory. A nullable foreign key stays `null` instead. Without any of these, `create()` stops and says what to do:

```text
The Post factory needs Post.userId: the values leave it out, and User has no factory in database/factories/. Pass a parent with .for('user', row), set userId, or define a factory for User.
```

`make()` makes no parents: its values have no foreign keys unless you give them.

## Fake values

The definition receives `fake`, the generator:

| Method | Gives |
| --- | --- |
| `firstName()`, `lastName()`, `name()` | `Grace`, `Okafor`, `Grace Okafor` |
| `email()`, `username()` | Always at a reserved example domain, so no real mail is sent |
| `word()`, `words(n)`, `sentence(n)`, `paragraph(n)`, `paragraphs(n)` | Text |
| `slug(n)`, `url()` | `dolor-sint-magni`, `https://example.com/dolor-sint` |
| `number(min, max)`, `decimal(min, max, places)` | An integer; a decimal as a string, as decimal columns hold it |
| `boolean(chance?)`, `pick(items)` | True `chance` percent of the time; one of the items |
| `now()`, `past(within?)`, `future(within?)`, `between(from, to)` | A `Temporal.Instant`. `within` is a duration or years: `'30 days'`, `'1 year'`. `now()` follows the application's clock. |
| `pastDate(within?)`, `futureDate(within?)` | A `Temporal.PlainDate` in the application's time zone, for a `column.date()`: `dueOn: fake.futureDate('30 days')` |
| `uuid()`, `ulid()` | Keys |
| `password()` | The hash of the text `password`, made once: sign in as any fake user with `password` |
| `phone()`, `company()`, `address()` | Fictional values |

`fake.unique` offers the same generators, each returning a value it has not returned before in this run: `fake.unique.email()`. When none is left, it throws `FakeExhaustedError`.

One generator serves a whole seeding run, or a whole test. It starts from a random seed; set `FAKER_SEED` in the environment to make the same values again, for example to reproduce a failing test.

## In tests

<!-- setup
import { posts } from 'app/database/factories/post'
import { users } from 'app/database/factories/user'
import { test } from 'app/tests/setup'
-->
```ts
test('an author sees their drafts', async (app) => {
    const author = await app.create(users)
    await app.createMany(posts, 3, { userId: author.id, publishedAt: null })
    // …
})
```

`app.create(factory, overrides?)` and `app.createMany(factory, n, overrides?)` are shorthand for `factory.create()` and `factory.count(n).create()`. See [Database testing](database-testing.md).

### Fake values outside a factory

`currentFaker()` returns the generator of the current run: the one a seeding run or a test shares (seeded with `FAKER_SEED`), or a new one when there is no application. Use it where a factory's `fake` is not at hand, such as in a seeder. `new Faker(seed)` makes a generator of your own, which gives the same values for the same seed:

```ts
import { currentFaker, Faker } from 'mimarjs/factory'
import { Tag } from 'app/models/blog'

const fake = currentFaker()
await Tag.create({ name: fake.word() })

const same = new Faker(42).sentence(3) === new Faker(42).sentence(3)   // true
```

## Reference

From `mimarjs/factory`:

| Name | What it does |
| --- | --- |
| `defineFactory(Model, (fake) => values)` | Makes a model's factory; export it from `database/factories/` to register it |
| `currentFaker()` | The generator of the current run, as above |
| `Faker` | The generator class: every method in [Fake values](#fake-values), seeded with `new Faker(seed)`; `fake.seed` is the seed in use |
| `isFactory(value)` | Whether a value is a factory |
| `isRootFactory(value)` | Whether a value is a factory made by `defineFactory()` itself, not a variant of one made by `state()` or `count()`. Only these register for their model. |
| `FactoryRegistry` | The factories an application registered, one per model: `for(model)` finds one, `all()` lists them with the file each came from. The framework fills it when the application starts. |
| `FactoryError` | Thrown for a factory that cannot be built or used as written, such as a `belongsTo` parent that nothing provides (the error shown above) |
| `FakeExhaustedError` | Thrown by `fake.unique` when no unused value is left |

| Type | Describes |
| --- | --- |
| `Factory<Model, Many>` | A model's factory; `Many` is true after `count()`, so `create()` then returns an array |
| `AnyFactory` | Any factory, for a function that takes one without knowing its model |
| `FactoryValues<Model>` | What a definition returns: the values `create()` needs, without the foreign keys of `belongsTo` relationships |
| `FactoryOverrides<Model>` | Values over the definition's: what `state()`, `sequence()`, `make()` and `create()` take |
| `UniqueFaker` | What `fake.unique` offers: `name`, `firstName`, `lastName`, `email`, `username`, `word`, `slug`, `url`, `company`, `phone`, `number`, `pick`, `uuid` and `ulid` |
| `Within` | How far `past()` and `future()` reach: a duration (`'30 days'`) or years (`'1 year'`, counted as 365 days) |

Seeders have their own [guide](seeding.md#reference).

## Coming from Laravel

The same ideas as Laravel's model factories (`count`, `state`, `sequence`, `for`, `has`, `recycle`, `make`, `create`), defined with `defineFactory(Post, (fake) => ({ … }))` instead of a class, and used through the exported value (`posts.count(3).create()`) instead of `Post::factory()`. `hasAttached()` is `attach()`. A missing parent is made from the parent's factory automatically, as Laravel does when a definition calls `User::factory()`. The generator is built in, with fewer methods than Faker.
