# Tutorial: build a blog

This tutorial builds a blog from an empty folder. People register and sign in, write posts, read each other's posts and comment on them. Only a post's author may edit or delete it, and the author is mailed when someone comments. You need to know TypeScript and a little React. You do not need to know Mimar or Laravel.

Along the way you meet a starter kit, migrations, models, handlers, Inertia pages, validation, policies, a queue, mail and tests. Each section links to the guide that explains its feature fully.

You need Node.js 26.14 or newer (see [Installation](installation.md#requirements)). Run the commands in a terminal, in the folder where the application should go.

## 1. Create the application

```bash
npm create mimar@latest blog -- --starter react
```

`--starter react` chooses the [React starter kit](starter-kits.md#the-react-starter-kit): registration, sign-in, password reset, email verification, a dashboard and account settings. The base application, which you get without the flag, has no sign-in pages. The installer asks which database to use: answer SQLite, the default, which needs nothing installed. It then writes `blog/`, installs the dependencies, runs the migrations and makes a first Git commit ([Creating an application](installation.md#creating-an-application)).

```bash
cd blog
npm run dev
```

`npm run dev` runs the server, a queue worker and Vite in one terminal, and restarts the server when its code changes ([Developing](installation.md#developing)). Open the address it prints, `http://localhost:8000`, and choose **Create an account**.

After you register you are signed in, and the dashboard asks you to verify your email address. The kit's mail goes to the log until a mailer is set, so the verification link is in the output of `npm run dev`. Copy it into the browser and the dashboard opens.

Everything in the kit is now your code: pages in `resources/js/pages`, handlers in `app/http/handlers`, routes in `routes/web.ts`. This tutorial adds files beside them.

## 2. The tables

A [migration](migrations.md) is a file in `database/migrations` that changes the database. `make:model` writes a model and, with `--migration`, the migration that creates its table (`database/migrations/<date>_create_posts_table.ts`). The blog needs two tables, for posts and for their comments:

```bash
npx mimar make:model Post --migration
npx mimar make:model Comment --migration
```

Run them one after the other: a migration's file name carries the time it was made, and the comments table has a key to the posts table, so its migration must come second.

Migrations run in the order of the dates in their names. Open the posts migration, `…_create_posts_table.ts`, and describe the columns:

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

Every column is required unless it says `.nullable()`. `user_id` is the post's author, and `cascadeOnDelete()` removes a user's posts with the user. A post with no `published_at` is a draft. The slug is the post's name in its address, `/posts/hello-mimar`, so it is unique. The comments migration, `…_create_comments_table.ts`, has two keys, because a comment belongs to a post and to the user who wrote it:

```ts
import { defineMigration, schema } from 'mimarjs/schema'

export default defineMigration(async () => {
    await schema.create('comments', (table) => {
        table.id()
        table.foreignId('post_id').constrained().cascadeOnDelete()
        table.foreignId('user_id').constrained().cascadeOnDelete()
        table.text('body')
        table.timestamps()
    })
})
```

```bash
npx mimar migrate
```

## 3. The models

A [model](models.md) declares its columns once, in code, and every row you read is typed from that declaration. The generator wrote models with only `id` and the timestamps. Replace `app/models/post.ts`:

```ts
import { now } from 'mimarjs'
import { belongsTo, column, hasMany, Model, type Query } from 'mimarjs/model'
import { Comment } from 'app/models/comment'
import { User } from 'app/models/user'

export class Post extends Model('posts', {
    id: column.id(),
    userId: column.foreignId(),
    title: column.string(),
    slug: column.string(),
    body: column.text(),
    publishedAt: column.timestamp().nullable(),
    ...column.timestamps(),
}) {
    /** Links name a post by its slug: `/posts/hello-mimar`. */
    static override routeKey = 'slug'

    override relations() {
        return { author: belongsTo(() => User, { foreignKey: 'userId' }), comments: hasMany(() => Comment) }
    }

    isPublished(): boolean {
        return this.publishedAt !== null && Temporal.Instant.compare(this.publishedAt, now()) <= 0
    }
}

/** Posts readers can see: published, and not scheduled for later. Used as `.scope(published)`. */
export function published(query: Query<typeof Post>): Query<typeof Post> {
    return query.whereNotNull('publishedAt').where('publishedAt', '<=', now())
}
```

Properties are camelCase, and each maps to the snake_case column of the same name: `publishedAt` is `published_at`. A [relationship](relationships.md) is an entry of `relations()`: a post belongs to its `author`, found through `userId`, and has many `comments`, found through their `postId`. `published()` is a scope, a reusable piece of query that step 4 uses. The comment is the other side:

```ts
import { belongsTo, column, Model } from 'mimarjs/model'
import { Post } from 'app/models/post'
import { User } from 'app/models/user'

export class Comment extends Model('comments', {
    id: column.id(),
    postId: column.foreignId(),
    userId: column.foreignId(),
    body: column.text(),
    ...column.timestamps(),
}) {
    override relations() {
        return { post: belongsTo(() => Post), author: belongsTo(() => User, { foreignKey: 'userId' }) }
    }
}
```

The user gets its half of the relationship. In `app/models/user.ts`, which the kit wrote, import `hasMany` from `mimarjs/model` and `Post` from `app/models/post`, and add this method to the class:

<!-- setup
import { column, hasMany, Model } from 'mimarjs/model'
import { Post } from 'app/models/post'
export class User extends Model('users', { id: column.id() }) {
/* sample */
}
-->
```ts
override relations() {
    return { posts: hasMany(() => Post) }
}
```

## 4. Listing and showing posts

A request goes to a route, the route to a handler, and the handler answers with a page: a React component that [Inertia](inertia.md) renders in the browser, with the handler's data as its props.

Start with a layout the blog's pages share. The kit's `app-layout.tsx` is for signed-in users, and anyone may read a blog, so write one of your own, `resources/js/layouts/blog-layout.tsx`. It reads what the kit's middleware shares with every page (`name`, `auth` and `flash`, in `app/http/middleware/handle-inertia-requests.ts`) and shows the message a handler flashed:

```tsx
import { Head, Link, usePage } from '@inertiajs/react'
import type { ReactNode } from 'react'
import { Status } from 'app/resources/js/components/status.tsx'

/** What the kit's middleware shares with every page. */
type Shared = { name: string; auth: { user: { name: string } | null }; flash: { status: string | null } }

/** The pages of the blog: a bar at the top, a message when something happened, the page below. */
export default function BlogLayout({ title, children }: { title: string; children: ReactNode }) {
    const { name, auth, flash } = usePage<Shared>().props
    return (
        <div className="min-h-dvh bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-white">
            <Head title={title} />
            <nav className="mx-auto flex max-w-3xl items-center gap-4 px-6 py-4 text-sm">
                <Link href="/posts" className="font-semibold">
                    {name}
                </Link>
                {auth.user === null ? (
                    <>
                        <Link href="/login" className="ms-auto">
                            Sign in
                        </Link>
                        <Link href="/register">Register</Link>
                    </>
                ) : (
                    <>
                        <Link href="/posts/create" className="ms-auto">
                            New post
                        </Link>
                        <Link href="/dashboard">Dashboard</Link>
                        <Link href="/logout" method="delete" as="button">
                            Sign out ({auth.user.name})
                        </Link>
                    </>
                )}
            </nav>
            <main className="mx-auto max-w-3xl px-6 py-6">
                {flash.status !== null && <Status>{flash.status}</Status>}
                {children}
            </main>
        </div>
    )
}
```

The kit's own pages link with typed links from `app/generated/routes` ([Links in the browser](inertia.md#links-in-the-browser)). This tutorial writes the URLs out, so each page reads on its own.

Now the handlers, in a new file, `app/http/handlers/posts.ts`. A handler is a function of the request that returns a response. `index` lists the published posts, ten to a page, newest first. `show` finds one by the slug in the address, with its comments:

```ts
import type { HttpRequest } from 'mimarjs/http'
import { inertia } from 'mimarjs/inertia'
import { Post, published } from 'app/models/post'

/** The published posts, newest first, ten to a page. */
export async function index(_request: HttpRequest) {
    const posts = await Post.query().scope(published).with('author').withCount('comments').latest('publishedAt').paginate(10)
    return inertia.render('Posts/Index', {
        posts: posts.map((post) => ({
            slug: post.slug,
            title: post.title,
            excerpt: post.body.slice(0, 200),
            publishedAt: post.publishedAt,
            author: post.author.name,
            commentsCount: post.commentsCount,
        })),
    })
}

/** One published post and its comments, oldest first. Anything else, a draft included, is a 404. */
export async function show(request: HttpRequest<{ post: string }>) {
    const post = await Post.query()
        .scope(published)
        .with('author')
        .with('comments', (comments) => comments.oldest().with('author'))
        .fromRoute(request, 'post')
    return inertia.render('Posts/Show', {
        post: { slug: post.slug, title: post.title, body: post.body, publishedAt: post.publishedAt, author: post.author.name },
        comments: post.comments.map((comment) => ({
            id: comment.id,
            body: comment.body,
            createdAt: comment.createdAt,
            author: comment.author.name,
        })),
    })
}
```

Some of this is worth a closer look:

- `with('author')` loads the authors with one more query for the whole page, however many posts it has. A relationship that was not loaded cannot be read: `post.author` would not compile without it. That keeps you from asking the database once per row, the "N+1" problem ([Loading relationships](relationships.md#loading-relationships)). In `show`, a function narrows `with('comments')` to order the comments and load their authors in turn. A post page takes three queries: the post and its author, its comments, and the comments' authors. `withCount('comments')` adds `commentsCount` to each post of the list, again in one query.
- `paginate(10)` reads the page the address asks for (`/posts?page=2`) and returns the rows with the links between pages ([Pagination](pagination.md)).
- The handlers send each page the fields it shows, not whole rows: an author's email address stays on the server.
- `fromRoute(request, 'post')` finds the post for `{post}` by the model's `routeKey`, its slug. A post that is missing or not published is a 404.

Add the routes to `routes/web.ts`. Add this import with the file's others:

```ts
import * as posts from 'app/http/handlers/posts'
```

and these routes inside the `export default (route: Router) => { … }` function, below `route.get('/', welcome.show)`:

<!-- setup
import type { Router } from 'mimarjs/routing'
import * as posts from 'app/http/handlers/posts'
declare const route: Router
-->
```ts
route.get('/posts', posts.index)
route.get('/posts/{post}', posts.show)
```

`{post}` is a parameter, and the handler's `HttpRequest<{ post: string }>` says so ([Routing](routing.md)).

The pages go in `resources/js/pages`. The name a handler renders is the file: `'Posts/Index'` is `resources/js/pages/Posts/Index.tsx`. `PageProps<typeof handler>` types a page's props from the handler that renders it, so renaming a field in the handler is a type error in the page ([Typed pages](inertia.md#typed-pages)). `Posts/Index.tsx`:

```tsx
import { Link } from '@inertiajs/react'
import type { PageProps } from 'mimarjs/client'
import type { index } from 'app/http/handlers/posts'
import BlogLayout from 'app/resources/js/layouts/blog-layout.tsx'

export default function Index({ posts }: PageProps<typeof index>) {
    return (
        <BlogLayout title="Posts">
            <h1 className="text-2xl font-semibold">Posts</h1>
            {posts.data.length === 0 && <p className="mt-6">Nothing has been published yet.</p>}
            {posts.data.map((post) => (
                <article key={post.slug} className="mt-6 border-b border-zinc-200 pb-6 dark:border-zinc-800">
                    <h2 className="text-lg font-semibold">
                        <Link href={`/posts/${post.slug}`}>{post.title}</Link>
                    </h2>
                    <p className="mt-1 text-sm text-zinc-500">
                        {post.author} · {post.publishedAt?.slice(0, 10)} · {post.commentsCount} comments
                    </p>
                    <p className="mt-3">{post.excerpt}</p>
                </article>
            ))}
            <nav className="mt-6 flex justify-between text-sm">
                {posts.prevPageUrl === null ? <span /> : <Link href={posts.prevPageUrl}>Newer posts</Link>}
                {posts.nextPageUrl !== null && <Link href={posts.nextPageUrl}>Older posts</Link>}
            </nav>
        </BlogLayout>
    )
}
```

The paginator the handler sent has the address of the previous and the next page, and `null` where there is none; it also has `links`, one for each page number, for a fuller page bar. `Posts/Show.tsx`:

```tsx
import type { PageProps } from 'mimarjs/client'
import type { show } from 'app/http/handlers/posts'
import BlogLayout from 'app/resources/js/layouts/blog-layout.tsx'

export default function Show({ post, comments }: PageProps<typeof show>) {
    return (
        <BlogLayout title={post.title}>
            <article>
                <h1 className="text-3xl font-semibold">{post.title}</h1>
                <p className="mt-2 text-sm text-zinc-500">
                    {post.author} · {post.publishedAt?.slice(0, 10)}
                </p>
                <div className="mt-6 whitespace-pre-line">{post.body}</div>
            </article>
            <section className="mt-10">
                <h2 className="text-xl font-semibold">Comments ({comments.length})</h2>
                {comments.map((comment) => (
                    <div key={comment.id} className="mt-4">
                        <p className="text-sm text-zinc-500">
                            {comment.author} · {comment.createdAt.slice(0, 10)}
                        </p>
                        <p className="whitespace-pre-line">{comment.body}</p>
                    </div>
                ))}
            </section>
        </BlogLayout>
    )
}
```

`publishedAt` is a `Temporal.Instant` on the server and a string in the browser, and the page's types say so. Open `/posts`: it is empty, because nobody has written anything yet.

## 5. Writing posts

What a user sends is checked by an [input](validation.md): the fields, their rules and who may send it. Add these imports at the top of `app/http/handlers/posts.ts`, beside the others:

```ts
import { now } from 'mimarjs'
import { auth } from 'mimarjs/auth'
import { redirectRoute } from 'mimarjs/routing'
import { slug } from 'mimarjs/str'
import { authenticated, input, v } from 'mimarjs/validation'
```

The input, a helper that makes the slug and the two handlers for the form go at the end of the file:

<!-- setup
import { now } from 'mimarjs'
import { auth } from 'mimarjs/auth'
import type { HttpRequest } from 'mimarjs/http'
import { inertia } from 'mimarjs/inertia'
import { redirectRoute } from 'mimarjs/routing'
import { slug } from 'mimarjs/str'
import { authenticated, input, v } from 'mimarjs/validation'
import { show } from 'app/http/handlers/posts'
import { Post } from 'app/models/post'
-->
```ts
/** What the post form sends. The author is whoever is signed in, never a field. */
const SavePost = input({
    title: v.string().required().max(200),
    body: v.string().required().max(20_000),
    publish: v.boolean(),
}).authorize(authenticated)

/** A slug no post has yet: the title's, and with `-2`, `-3` and so on when taken. */
async function uniqueSlug(title: string): Promise<string> {
    const base = slug(title) || 'post'
    let candidate = base
    for (let attempt = 2; await Post.query().where('slug', candidate).exists(); attempt++) candidate = `${base}-${attempt}`
    return candidate
}

export function create(_request: HttpRequest) {
    return inertia.render('Posts/Create')
}

export async function store(request: HttpRequest) {
    const form = await request.validate(SavePost)
    const post = await Post.create({
        userId: auth.userOrFail().id,
        title: form.title,
        slug: await uniqueSlug(form.title),
        body: form.body,
        publishedAt: form.publish === true ? now() : null,
    })
    return redirectRoute(show, { post }).with('status', post.isPublished() ? 'Your post is published.' : 'Saved as a draft.')
}
```

What happens here:

- `request.validate()` checks who may send the input, then each field. When one fails, the browser goes back to the form and the page receives the messages as `errors` ([Forms](inertia.md#forms)). The handler never sees the failure.
- `v.boolean()` reads a checkbox: unchecked sends nothing, checked sends `on`. Without "Publish" the post is a draft.
- The author is `auth.userOrFail()`, never a field of the form, so nobody can write a post as someone else.
- `redirectRoute(show, { post })` redirects to the route of `show`, with the post's slug in it, and `.with('status', …)` flashes a message for the next page, which the layout shows.

Only signed-in users with a verified address may write. [Middleware](middleware.md) guards a group of routes: `authenticate()` sends a guest to sign in, and `verified()` sends a user to verify their address. In `routes/web.ts`, below the two routes you added:

<!-- setup
import { authenticate, verified } from 'mimarjs/auth'
import type { Router } from 'mimarjs/routing'
import * as posts from 'app/http/handlers/posts'
declare const route: Router
-->
```ts
route.group({ middleware: [authenticate(), verified()] }, (route) => {
    route.get('/posts/create', posts.create)
    route.post('/posts', posts.store)
})
```

`/posts/create` and `/posts/{post}` do not clash: a fixed word wins over a parameter, in whatever order they are written.

The form is used again to edit a post, so it is a component, `resources/js/components/post-form.tsx`. Inertia's `Form` sends its fields as a browser form would, and its render function receives the `errors` of the last attempt. `TextField` and `Button` are the kit's components:

```tsx
import { Form } from '@inertiajs/react'
import { Button } from 'app/resources/js/components/button.tsx'
import { TextField } from 'app/resources/js/components/text-field.tsx'

interface PostFormProps {
    action: string
    method: 'post' | 'put'
    /** The post being edited; none for a new one. */
    post?: { title: string; body: string; published: boolean } | undefined
    submit: string
}

/** The fields of a post: its title, its text and whether it is published. */
export function PostForm({ action, method, post, submit }: PostFormProps) {
    return (
        <Form action={action} method={method} className="grid gap-5">
            {({ errors, processing }) => (
                <>
                    <TextField label="Title" name="title" defaultValue={post?.title} required autoFocus error={errors.title} />
                    <div className="grid gap-1.5">
                        <label htmlFor="body" className="text-sm font-medium">
                            Text
                        </label>
                        <textarea id="body" name="body" rows={12} defaultValue={post?.body} required className="rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900" />
                        {errors.body !== undefined && <p className="text-sm text-red-600">{errors.body}</p>}
                    </div>
                    <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" name="publish" defaultChecked={post?.published ?? true} />
                        Publish
                    </label>
                    <div>
                        <Button disabled={processing}>{submit}</Button>
                    </div>
                </>
            )}
        </Form>
    )
}
```

The page, `resources/js/pages/Posts/Create.tsx`:

```tsx
import { PostForm } from 'app/resources/js/components/post-form.tsx'
import BlogLayout from 'app/resources/js/layouts/blog-layout.tsx'

export default function Create() {
    return (
        <BlogLayout title="New post">
            <h1 className="mb-6 text-2xl font-semibold">New post</h1>
            <PostForm action="/posts" method="post" submit="Save" />
        </BlogLayout>
    )
}
```

Choose **New post**, save with the title empty to see the error under the field, then write a post and publish it. You land on its page with the message above it, and `/posts` lists it.

## 6. Only the author may edit or delete

A [policy](authorization.md) groups what users may do with one model, as functions of the signed-in user and the record. `make:policy` writes one:

```bash
npx mimar make:policy Post
```

Every ability it writes answers `false`, so nobody may until you say who may. Replace `app/policies/post-policy.ts`:

```ts
import { allowGuests, definePolicy, deny, denyAsNotFound } from 'mimarjs/auth'
import type { Post } from 'app/models/post'
import type { User } from 'app/models/user'

/** The author may change a post. For anyone else a draft does not exist (404), and a published post is not theirs (403). */
function author(user: User, post: Post) {
    if (user.id === post.userId) return true
    return post.isPublished() ? deny('Only the author can change this post.') : denyAsNotFound()
}

export const PostPolicy = definePolicy({
    /** A published post is for everyone, a draft for its author alone. */
    view: allowGuests((user, post: Post) => post.isPublished() || user?.id === post.userId || denyAsNotFound()),
    update: author,
    delete: author,
})
```

An ability never runs for a guest unless it is wrapped in `allowGuests()`, as `view` is. `deny()` answers 403 with its message. `denyAsNotFound()` answers 404, the same as for a post that does not exist, so a stranger cannot tell that someone's draft is there.

Use the policy in the handlers. `show` now lets an author see their own draft, and tells the page what the user may do, so the page can hide buttons that would fail. Hiding a button is a courtesy: the routes check as well. Merge these into the imports of `app/http/handlers/posts.ts` (`auth` is already imported from `mimarjs/auth`):

```ts
import { auth, authorize, can } from 'mimarjs/auth'
import { PostPolicy } from 'app/policies/post-policy'
```

Replace `show`:

<!-- setup
import { authorize, can } from 'mimarjs/auth'
import type { HttpRequest } from 'mimarjs/http'
import { inertia } from 'mimarjs/inertia'
import { Post } from 'app/models/post'
import { PostPolicy } from 'app/policies/post-policy'
-->
```ts
/** A post and its comments, oldest first. A draft is for its author: anyone else gets a 404. */
export async function show(request: HttpRequest<{ post: string }>) {
    const post = await Post.query()
        .with('author')
        .with('comments', (comments) => comments.oldest().with('author'))
        .fromRoute(request, 'post')
    await authorize(PostPolicy.view, post)
    return inertia.render('Posts/Show', {
        post: { slug: post.slug, title: post.title, body: post.body, publishedAt: post.publishedAt, author: post.author.name },
        comments: post.comments.map((comment) => ({
            id: comment.id,
            body: comment.body,
            createdAt: comment.createdAt,
            author: comment.author.name,
        })),
        can: { update: await can(PostPolicy.update, post), delete: await can(PostPolicy.delete, post) },
    })
}
```

Then add the handlers for editing and deleting at the end of the file. Each loads the post and authorizes before it reads the form: `authorize()` returns when the user may and throws when not, and the response is the policy's own, 403 or 404.

<!-- setup
import { now } from 'mimarjs'
import { authorize } from 'mimarjs/auth'
import type { HttpRequest } from 'mimarjs/http'
import { inertia } from 'mimarjs/inertia'
import { redirectRoute } from 'mimarjs/routing'
import { index, SavePost, show } from 'app/http/handlers/posts'
import { Post } from 'app/models/post'
import { PostPolicy } from 'app/policies/post-policy'
-->
```ts
export async function edit(request: HttpRequest<{ post: string }>) {
    const post = await Post.fromRoute(request, 'post')
    await authorize(PostPolicy.update, post)
    return inertia.render('Posts/Edit', {
        post: { slug: post.slug, title: post.title, body: post.body, published: post.publishedAt !== null },
    })
}

export async function update(request: HttpRequest<{ post: string }>) {
    const post = await Post.fromRoute(request, 'post')
    await authorize(PostPolicy.update, post)
    const form = await request.validate(SavePost)
    await post.update({ title: form.title, body: form.body, publishedAt: form.publish === true ? (post.publishedAt ?? now()) : null })
    return redirectRoute(show, { post }).with('status', 'Saved.')
}

export async function destroy(request: HttpRequest<{ post: string }>) {
    const post = await Post.fromRoute(request, 'post')
    await authorize(PostPolicy.delete, post)
    await post.delete()
    return redirectRoute(index).with('status', 'The post was deleted.')
}
```

Saving keeps the time a post was first published, and unticking "Publish" turns it back into a draft. The slug does not change when the title does, so the post's address stays the same. The group of routes from step 5 now reads:

<!-- setup
import { authenticate, verified } from 'mimarjs/auth'
import type { Router } from 'mimarjs/routing'
import * as posts from 'app/http/handlers/posts'
declare const route: Router
-->
```ts
route.group({ middleware: [authenticate(), verified()] }, (route) => {
    route.get('/posts/create', posts.create)
    route.post('/posts', posts.store)
    route.get('/posts/{post}/edit', posts.edit)
    route.put('/posts/{post}', posts.update)
    route.delete('/posts/{post}', posts.destroy)
})
```

A browser's own form can only send GET and POST. Inertia's `Form` makes the PUT and DELETE requests itself with `fetch`, so the routes can be the verbs they should be. The edit page, `resources/js/pages/Posts/Edit.tsx`, is the form again with the post's values:

```tsx
import type { PageProps } from 'mimarjs/client'
import type { edit } from 'app/http/handlers/posts'
import { PostForm } from 'app/resources/js/components/post-form.tsx'
import BlogLayout from 'app/resources/js/layouts/blog-layout.tsx'

export default function Edit({ post }: PageProps<typeof edit>) {
    return (
        <BlogLayout title="Edit post">
            <h1 className="mb-6 text-2xl font-semibold">Edit post</h1>
            <PostForm action={`/posts/${post.slug}`} method="put" post={post} submit="Save" />
        </BlogLayout>
    )
}
```

The buttons for the author are a component, `resources/js/components/post-actions.tsx`:

```tsx
import { Form, Link } from '@inertiajs/react'
import { Button } from 'app/resources/js/components/button.tsx'

/** Edit and Delete, for whoever the policy allows. */
export function PostActions({ slug, can }: { slug: string; can: { update: boolean; delete: boolean } }) {
    return (
        <div className="mt-8 flex gap-3">
            {can.update && (
                <Link href={`/posts/${slug}/edit`} className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium">
                    Edit
                </Link>
            )}
            {can.delete && (
                <Form action={`/posts/${slug}`} method="delete" onBefore={() => window.confirm('Delete this post? This cannot be undone.')}>
                    <Button variant="danger">Delete</Button>
                </Form>
            )}
        </div>
    )
}
```

In `Posts/Show.tsx`, import `PostActions` from `app/resources/js/components/post-actions.tsx`, add `can` to the props the page reads, and replace the article's lines from the author line down. A draft shows 'Draft' in place of a date, and the actions follow the text:

<!-- setup
import type { PageProps } from 'mimarjs/client'
import type { show } from 'app/http/handlers/posts'
import { PostActions } from 'app/resources/js/components/post-actions.tsx'
export default function Show({ post, can }: PageProps<typeof show>) {
    return (
        <article>
/* sample */
        </article>
    )
}
-->
```tsx
<p className="mt-2 text-sm text-zinc-500">
    {post.author} · {post.publishedAt === null ? 'Draft' : post.publishedAt.slice(0, 10)}
</p>
<div className="mt-6 whitespace-pre-line">{post.body}</div>
<PostActions slug={post.slug} can={can} />
```

To see the policy work, register a second user in a private window and open the first user's post: no buttons, and its `/edit` address answers 403. A draft's address answers 404.

## 7. Comments

The comments are on the page already. Writing one is a handler, a route and a form. The handler is `app/http/handlers/comments.ts`:

```ts
import { auth } from 'mimarjs/auth'
import type { HttpRequest } from 'mimarjs/http'
import { redirectRoute } from 'mimarjs/routing'
import { authenticated, input, v } from 'mimarjs/validation'
import * as posts from 'app/http/handlers/posts'
import { Post, published } from 'app/models/post'

const AddComment = input({
    body: v.string().required().min(2).max(2000).label('comment'),
}).authorize(authenticated)

/** Adds the signed-in user's comment under a published post. */
export async function store(request: HttpRequest<{ post: string }>) {
    const post = await Post.query().scope(published).fromRoute(request, 'post')
    const form = await request.validate(AddComment)
    await post.related('comments').create({ body: form.body, userId: auth.userOrFail().id })
    return redirectRoute(posts.show, { post }).with('status', 'Thank you for your comment.')
}
```

`post.related('comments').create()` makes the comment with the post's id as its `postId`. Its route joins the group of signed-in users with a verified address in `routes/web.ts`. Import the handler with `import * as comments from 'app/http/handlers/comments'`, and add this line to the group. `throttle()` allows ten comments a minute ([Rate limiting](rate-limiting.md)):

<!-- setup
import { authenticate, verified } from 'mimarjs/auth'
import { throttle } from 'mimarjs/http'
import type { Router } from 'mimarjs/routing'
import * as comments from 'app/http/handlers/comments'
declare const route: Router
route.group({ middleware: [authenticate(), verified()] }, (route) => {
/* sample */
})
-->
```ts
route.post('/posts/{post}/comments', comments.store).middleware(throttle({ perMinute: 10 }))
```

The form is a component, `resources/js/components/comment-form.tsx`. A guest gets a link to sign in instead:

```tsx
import { Form, Link } from '@inertiajs/react'
import { Button } from 'app/resources/js/components/button.tsx'

/** A form for a comment under the post, or a link to sign in. */
export function CommentForm({ slug, signedIn }: { slug: string; signedIn: boolean }) {
    if (!signedIn) {
        return (
            <p className="mt-6 text-sm">
                <Link href="/login" className="underline">
                    Sign in
                </Link>{' '}
                to comment.
            </p>
        )
    }
    return (
        <Form action={`/posts/${slug}/comments`} method="post" resetOnSuccess options={{ preserveScroll: true }} className="mt-6 grid gap-3">
            {({ errors, processing }) => (
                <>
                    <label htmlFor="comment" className="text-sm font-medium">
                        Your comment
                    </label>
                    <textarea id="comment" name="body" rows={4} required className="rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900" />
                    {errors.body !== undefined && <p className="text-sm text-red-600">{errors.body}</p>}
                    <div>
                        <Button disabled={processing}>Comment</Button>
                    </div>
                </>
            )}
        </Form>
    )
}
```

In `Posts/Show.tsx`, import `CommentForm` from `app/resources/js/components/comment-form.tsx`, add `auth` to the props the page reads, and render the form at the end of the comments section, after the list:

<!-- setup
import type { PageProps } from 'mimarjs/client'
import type { show } from 'app/http/handlers/posts'
import { CommentForm } from 'app/resources/js/components/comment-form.tsx'
export default function Show({ post, auth }: PageProps<typeof show>) {
    return (
        <section>
/* sample */
        </section>
    )
}
-->
```tsx
<CommentForm slug={post.slug} signedIn={auth.user !== null} />
```

Comment from the second user's window: the page lists the comment, and one of a single character is refused with a message under the field.

## 8. Telling the author, from the queue

A comment should tell the post's author. Mail takes a moment, and a request should not wait for a mail server, so the mail goes on the [queue](queues.md) and the worker that `npm run dev` started sends it. First the mailable, which is the message written once:

```bash
npx mimar make:mail NewComment --name=comments.new
```

`--name` is the mailable's identity on the queue, so queued messages are still found if the file moves later ([Mail](mail.md#writing-mailables)). Replace `app/mail/new-comment.ts`:

```ts
import { button, defineMail, mailLayout } from 'mimarjs/mail'
import { html } from 'mimarjs/view'

export const NewComment = defineMail({
    name: 'comments.new',
    subject: (data: { postTitle: string; postUrl: string; commenter: string; excerpt: string }) => `New comment on “${data.postTitle}”`,
    view: (data) =>
        mailLayout(
            html`<h1>A new comment on “${data.postTitle}”</h1>
<p>${data.commenter} wrote:</p>
<blockquote>${data.excerpt}</blockquote>
${button(data.postUrl, 'Read it')}`,
        ),
})
```

The view is an `html` template, so the data in it is escaped. The queue keeps its jobs in database tables, which the kit does not have yet. A migration makes them:

```bash
npx mimar make:migration add_queue_tables
```

```ts
import { queue } from 'mimarjs/queue'
import { defineMigration } from 'mimarjs/schema'

export default defineMigration(async () => {
    await queue.createTables()
})
```

```bash
npx mimar migrate
```

Now `store` in `app/http/handlers/comments.ts` queues the mail, unless the author wrote the comment. The data of a queued mail is plain data, such as a title and a URL, because the worker reads it later. Merge `url` into the import from `mimarjs/routing`, add the other two imports, and replace `store`:

```ts
import { mail } from 'mimarjs/mail'
import { redirectRoute, url } from 'mimarjs/routing'
import { NewComment } from 'app/mail/new-comment'
```

<!-- setup
import { auth } from 'mimarjs/auth'
import type { HttpRequest } from 'mimarjs/http'
import { mail } from 'mimarjs/mail'
import { redirectRoute, url } from 'mimarjs/routing'
import { authenticated, input, v } from 'mimarjs/validation'
import * as posts from 'app/http/handlers/posts'
import { NewComment } from 'app/mail/new-comment'
import { Post, published } from 'app/models/post'
const AddComment = input({ body: v.string().required().min(2).max(2000).label('comment') }).authorize(authenticated)
-->
```ts
export async function store(request: HttpRequest<{ post: string }>) {
    const post = await Post.query().scope(published).with('author').fromRoute(request, 'post')
    const form = await request.validate(AddComment)
    const commenter = auth.userOrFail()
    await post.related('comments').create({ body: form.body, userId: commenter.id })
    if (commenter.id !== post.userId) {
        await mail.to(post.author).queue(
            NewComment.with({
                postTitle: post.title,
                postUrl: url.route(posts.show, { post }),
                commenter: commenter.name,
                excerpt: form.body.slice(0, 200),
            }),
        )
    }
    return redirectRoute(posts.show, { post }).with('status', 'Thank you for your comment.')
}
```

`.with()` takes exactly the data the mailable declares, so a missing or misspelled field is a type error. Comment again from the second user's window and watch `npm run dev`: the `queue` lines show the worker taking the job and, since the kit's mailer is the log, the message it sends. A real mailer is a few lines in `.env` ([Mail](mail.md)).

## 9. Tests

`npx mimar test` runs every file in `tests/`. A test gets its own copy of the application and a database that is rolled back when it ends, so tests never see each other's rows ([Testing](testing.md), [Database testing](database-testing.md)). A test creates what it needs with factories. A factory makes rows of a model with believable fake values, and the kit has one for users. `make:factory` writes one for posts, with a fake value guessed for each column:

```bash
npx mimar make:factory Post
```

Check that `database/factories/post.ts` reads:

```ts
import { defineFactory } from 'mimarjs/factory'
import { Post } from 'app/models/post'

export const posts = defineFactory(Post, (fake) => ({
    title: fake.sentence(4),
    slug: fake.unique.slug(),
    body: fake.paragraphs(2),
    publishedAt: fake.past(),
}))
```

The post's `userId` is not in the definition: a post belongs to a user, so the user factory makes one when a test does not say whose the post is ([Factories](factories.md)). `npx mimar make:test posts` writes `tests/feature/posts.test.ts`. Replace its example with these tests:

```ts
import { now } from 'mimarjs'
import { posts } from 'app/database/factories/post'
import { users } from 'app/database/factories/user'
import { Post } from 'app/models/post'
import { test } from 'app/tests/setup'

test('the list shows published posts, ten to a page', async (app) => {
    const author = await app.create(users)
    await app.createMany(posts, 12, { userId: author.id })
    await app.create(posts, { userId: author.id, publishedAt: null })
    const response = await app.get('/posts')
    response.assertOk().assertInertia('Posts/Index', (page) => page.has('posts.data', 10).where('posts.total', 12))
})

test('an author writes a post, and the form refuses an empty title', async (app) => {
    const author = app.actingAs(await app.create(users))
    ;(await author.post('/posts', { form: { title: '', body: 'Text.' } })).assertInvalid(['title'])
    const response = await author.post('/posts', { form: { title: 'Hello, Mimar', body: 'My first post.', publish: 'on' } })
    response.assertRedirect('/posts/hello-mimar')
    await app.assertDatabaseHas(Post, { title: 'Hello, Mimar', slug: 'hello-mimar' })
})

test('only the author edits or deletes a post', async (app) => {
    const author = await app.create(users)
    const reader = app.actingAs(await app.create(users))
    const post = await Post.create({ userId: author.id, title: 'Hello', slug: 'hello', body: 'Text.', publishedAt: now() })
    const form = { title: 'Mine now', body: 'Text.' }
    ;(await reader.get('/posts/hello/edit')).assertForbidden()
    ;(await reader.put('/posts/hello', { form })).assertForbidden()
    ;(await reader.delete('/posts/hello')).assertForbidden()
    await app.assertDatabaseHas(Post, { id: post.id, title: 'Hello' })

    ;(await app.actingAs(author).delete('/posts/hello')).assertRedirect('/posts')
    await app.assertDatabaseMissing(Post, { id: post.id })
})
```

`app.actingAs(user)` gives a client whose requests are signed in as `user`, with no sign-in form to fill. `Post.create()` makes the post with the slug the test names. The comments get a file of their own, `npx mimar make:test comments`, which also checks the mail. `mail.fake()` catches mail instead of sending it, and for queued mail it keeps the message:

```ts
import { now } from 'mimarjs'
import { mail } from 'mimarjs/mail'
import { users } from 'app/database/factories/user'
import { NewComment } from 'app/mail/new-comment'
import { Comment } from 'app/models/comment'
import { Post } from 'app/models/post'
import { test } from 'app/tests/setup'

test('a reader comments, and the author is mailed', async (app) => {
    const sent = mail.fake()
    const author = await app.create(users)
    const reader = await app.create(users)
    const post = await Post.create({ userId: author.id, title: 'Hello', slug: 'hello', body: 'Text.', publishedAt: now() })

    const response = await app.actingAs(reader).post('/posts/hello/comments', { form: { body: 'Nice post.' } })

    response.assertRedirect('/posts/hello')
    await app.assertDatabaseHas(Comment, { postId: post.id, userId: reader.id, body: 'Nice post.' })
    sent.assertQueued(NewComment, (message) => message.hasTo(author))
})
```

Run them with `npx mimar test`. `npm run check` type-checks the server and the pages together and lints them: it catches a page that reads a prop its handler no longer sends.

## 10. Where to go next

You have a blog with sign-in, posts, comments, authorization, a queue and tests. Some ways to carry on, each with the guide that explains it:

- **Ship it.** [Deployment](deployment.md) covers the `Dockerfile`, running the server, the worker and the scheduler, and the release steps. Use PostgreSQL or MySQL in production ([Database](database.md)).
- **More from the queue.** [Queues](queues.md) covers retries, chains, batches and several workers. [Scheduling](scheduling.md) runs work on a timetable, such as publishing a post at the time its `publishedAt` says.
- **Show an author their drafts.** `user.related('posts')` is a query of one user's posts, drafts included, and `paginate()` works on it as on `Post.query()`.
- **Cover images.** [File uploads](uploads.md) and [Storage](storage.md).
- **Speed and safety.** [Cache](cache.md), [Performance](performance.md) and [Security](security.md).
- **An API.** `npx mimar install:api` adds bearer tokens and `routes/api.ts` ([API tokens](authentication.md#api-tokens)).
- **Live comments.** [Broadcasting](broadcasting.md) and [WebSockets](websockets.md) push a new comment to every reader's open page.

`npx mimar docs` lists the guides that came with your installed version.
