# Relationships

Rows of one table point at rows of another: a post belongs to a user, has many comments, and has many tags through a join table. A model declares these relationships once, and queries load them in as few queries as possible: one per relationship, never one per row.

```ts
import { type HttpRequest, json } from 'mimarjs/http'
import { belongsTo, belongsToMany, column, hasMany, Model } from 'mimarjs/model'

export class User extends Model('users', {
    id: column.id(),
    name: column.string(),
}) {
    override relations() {
        return { posts: hasMany(() => Post) }
    }
}

export class Post extends Model('posts', {
    id: column.id(),
    userId: column.foreignId(),
    title: column.string(),
}) {
    override relations() {
        return {
            user: belongsTo(() => User),
            comments: hasMany(() => Comment),
            tags: belongsToMany(() => Tag),
        }
    }
}

export class Comment extends Model('comments', {
    id: column.id(),
    postId: column.foreignId(),
    userId: column.foreignId(),
    body: column.text(),
}) {
    override relations() {
        return { post: belongsTo(() => Post), user: belongsTo(() => User) }
    }
}

export class Tag extends Model('tags', { id: column.id(), name: column.string() }) {}

export async function show(request: HttpRequest<{ post: string }>) {
    const post = await Post.query().with('user', 'comments.user', 'tags').fromRoute(request, 'post')
    // post.user.name, post.comments[0]?.user.name and post.tags are typed and loaded
    return json({ data: post })
}
```

Relationships are declared in `relations()`, which returns a map of them. The framework calls it once, at startup, without a row, so it must only return the map. The related model is given as a function (`() => User`), so models can point at each other in any order.

## Kinds

| Declaration | The row holds | Keys, by default |
| --- | --- | --- |
| `user: belongsTo(() => User)` | `User`, or `User \| null` when the foreign key is nullable | `userId` on this model, matching `User`'s primary key |
| `profile: hasOne(() => Profile)` | `Profile \| null` | `userId` on `Profile` (this model's name plus `Id`) |
| `comments: hasMany(() => Comment)` | `Comment[]` | `postId` on `Comment` |
| `tags: belongsToMany(() => Tag)` | `Tag[]` | The join table `posts_tags`, with `post_id` and `tag_id` |
| `comments: hasManyThrough(() => Comment, 'posts.comments')` | `Comment[]` | The relationships named in the path |
| `author: hasOneThrough(() => User, 'post.user')` | `User \| null` | The relationships named in the path |

Name the keys when they differ:

<!-- snippet -->
```ts
author: belongsTo(() => User, { foreignKey: 'writtenBy', ownerKey: 'id' })
posts: hasMany(() => Post, { foreignKey: 'writtenBy', localKey: 'id' })
roles: belongsToMany(() => Role, { pivot: { table: 'role_user', foreignKey: 'user_id', relatedKey: 'role_id' } })
```

Keys on models (`foreignKey`, `ownerKey`, `localKey`) are property names; keys of a join table are column names, because a join table has no model. When a key is missing from its model, the application refuses to start and says which key to declare or name.

### One of many

`hasOne` can pick one row of many:

<!-- snippet -->
```ts
latestOrder: hasOne(() => Order, { ofMany: 'latest' })        // or 'oldest'
largestOrder: hasOne(() => Order, { ofMany: { max: 'total' } }) // or { min: 'total' }
```

### Scoped relationships

`scope` narrows a relationship's rows wherever it is used:

<!-- snippet -->
```ts
approvedComments: hasMany(() => Comment, { scope: (comments) => comments.where('approved', true) })
```

### Through other relationships

`hasManyThrough` and `hasOneThrough` follow two or three relationships the models already declare: on a `User`, `hasManyThrough(() => Comment, 'posts.comments')` reads the comments of each of the user's posts. Each relationship's own scope applies on the way.

## Loading relationships

A relationship is only on a row once it is loaded. `with()` loads it together with the rows:

```ts
import { belongsTo, column, hasMany, Model } from 'mimarjs/model'

class User extends Model('users', { id: column.id(), name: column.string() }) {}

class Post extends Model('posts', {
    id: column.id(),
    userId: column.foreignId(),
    title: column.string(),
    publishedAt: column.timestamp().nullable(),
}) {
    override relations() {
        return { user: belongsTo(() => User), comments: hasMany(() => Comment) }
    }
}

class Comment extends Model('comments', {
    id: column.id(),
    postId: column.foreignId(),
    approved: column.boolean().default(),
}) {}

const posts = await Post.query()
    .with('user')
    .with('comments', (comments) => comments.where('approved', true).latest('id'))
    .latest('publishedAt')
    .get()

for (const post of posts) console.info(post.title, post.user.name, post.comments.length)
```

`with('user', 'comments')` makes one query for the posts, one for their users and one for their comments, whatever the number of posts. Paths load relationships of relationships, up to three deep: `with('comments.user')`. With a function, the relationship's query is narrowed or loads more in turn.

Loading after the fact:

<!-- snippet -->
```ts
const loaded = await post.load('comments', 'tags')     // one row; returns it, typed with them
const many = await Post.loadMany(posts, 'user')        // rows already read, one query per relationship
```

`post.load()` changes the row and returns it typed with what it loaded; use the returned value to read them.

### No lazy loading

Reading a relationship that was not loaded is a compile error: `post.user` on a plain `Post` does not compile. A function that needs one says so in its parameter type:

<!-- snippet -->
```ts
import type { Loaded } from 'mimarjs/model'

function byline(post: Loaded<Post, 'user' | 'comments.user'>) {
    return `${post.title} by ${post.user.name}`
}
```

When the types are bypassed, in `local` and `testing` the read throws instead of quietly running a query per row:

```text
Post.comments was read but not loaded. Add .with('comments') to the query, or call post.load('comments').
```

In production the property is `undefined`. This is how an N+1 query is caught before it ships.

## Querying by relationships

<!-- snippet -->
```ts
Post.query().has('comments')                                        // posts with at least one comment
Post.query().has('comments', '>=', 3)
Post.query().has('comments.user')                                   // through a path
Post.query().whereHas('comments', (comments) => comments.where('approved', true))
Post.query().doesntHave('tags')
Post.query().whereDoesntHave('comments', (comments) => comments.where('approved', false))
Comment.query().whereBelongsTo(post)                                 // comments whose post is this one
Post.query().whereBelongsTo(user, 'editor')                         // name it when several belongsTo point at User
```

Each has an `or` form: `orHas`, `orWhereHas`, `orDoesntHave`, `orWhereDoesntHave`, `orWhereBelongsTo`.

### Counting related rows

<!-- snippet -->
```ts
const posts = await Post.query().withCount('comments').withExists('tags').get()
posts[0]?.commentsCount        // number
posts[0]?.tagsExists           // boolean
await User.query().withSum('orders', 'total').get()                  // ordersSumTotal
await Post.query().withCount('comments', (comments) => comments.where('approved', true)).get()
```

The computed column is named after the relationship and is part of the row type.

## Writing through relationships

`post.related('comments')` is a query of the post's comments, with the writes its kind allows:

<!-- snippet -->
```ts
const recent = await post.related('comments').latest('id').limit(5).get()
const comment = await post.related('comments').create({ userId: user.id, body: 'Nice post.' })   // sets postId
const count = await user.related('posts').count()
```

`create()` on a `hasMany` or `hasOne` fills the foreign key from the row.

### Many-to-many

A `belongsToMany` writes its join table:

<!-- snippet -->
```ts
await post.related('tags').attach([1, 2])                            // keys or rows
await post.related('tags').detach([2])                               // returns how many were unlinked; detach() unlinks all
const changes = await post.related('tags').sync([1, 3])              // exactly these: { attached, detached, updated }
await post.related('tags').toggle([3, 4])                            // { attached, detached }
```

`sync()` and `toggle()` run in one transaction. Columns of the join table beyond the two keys are declared, then written and read through `pivot`:

<!-- snippet -->
```ts
roles: belongsToMany(() => Role, { pivot: { columns: ['expires_at'], timestamps: true } })

await user.related('roles').attach([1], { expires_at: '2027-01-01' })
await user.related('roles').sync(new Map([[1, { expires_at: null }]]))   // each row with its own values
const roles = await user.related('roles').get()
roles[0]?.pivot.expires_at
```

`timestamps: true` fills the join table's `created_at` and `updated_at` on attach.

## Reference

| Call | Does |
| --- | --- |
| `belongsTo`, `hasOne`, `hasMany`, `belongsToMany`, `hasManyThrough`, `hasOneThrough` | Declare a relationship in `relations()` |
| `query.with(...paths)`, `query.with(name, constrain)` | Load relationships with the rows |
| `row.load(...)`, `Model.loadMany(rows, ...)` | Load relationships onto rows already read |
| `has`, `whereHas`, `doesntHave`, `whereDoesntHave`, `whereBelongsTo` | Filter by related rows |
| `withCount`, `withExists`, `withSum` | Add computed columns |
| `row.related(name)` | The related rows as a query: `create` for hasOne and hasMany; `attach`, `detach`, `sync`, `toggle` for belongsToMany |
| `Loaded<Post, 'user'>` | The type of a row with relationships loaded |

`UnknownRelationError` names the relationships a model has when a name is misspelt at run time; `RelationNotLoadedError` is the lazy-loading error above.

## Coming from Laravel

The same relationship kinds and loading methods as Eloquent, declared in one `relations()` map instead of one method each. The big difference is that there is no lazy loading: `$post->user` without `with('user')` runs a query in Laravel, and is a type error here (and an error in development). `$post->comments()->create()` is `post.related('comments').create()`, and `$post->tags()->sync()` is `post.related('tags').sync()`. Join table names sort the two tables, as Laravel does, but keep them plural: `posts_tags`, not `post_tag`.
