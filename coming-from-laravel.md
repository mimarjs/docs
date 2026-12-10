# Coming from Laravel

Mimar keeps Laravel's shape: the folders, the commands, the vocabulary and most of the behaviour carry over. What changes is the language underneath. Mimar is TypeScript on Node, so a class is often a value or a function, strings that Laravel looks up at run time (rules, route names, config keys, policy abilities) are checked by the compiler, and nothing is found by reflection or magic methods. This page maps what you know to where it lives here, then explains the differences that matter most. Each guide ends with its own "Coming from Laravel" section for the details.

## What maps to what

| Laravel | Mimar | Guide |
| --- | --- | --- |
| `php artisan` | `npx mimar` | [Console commands](console.md) |
| `laravel new` | `npm create mimar@latest` | [Installation](installation.md), [Starter kits](starter-kits.md) |
| Controllers | Handler functions in `app/http/handlers/` | [Routing](routing.md), [Requests](requests.md) |
| `routes/web.php`, `routes/api.php` | `routes/web.ts`, `routes/api.ts` | [Routing](routing.md) |
| Middleware | `(request, next)` functions; `defineMiddleware` for options | [Middleware](middleware.md) |
| Form Requests | `input()` and `v` | [Validation](validation.md) |
| Responses, `redirect()` | `json()`, `redirect()`, `view()` | [Responses](responses.md) |
| Blade | `html` views, or Inertia pages | [Views](views.md), [Inertia](inertia.md) |
| Vite | `vite()` and `mimarjs/vite` | [Asset bundling](vite.md) |
| Eloquent models | Models with declared columns | [Models](models.md), [Relationships](relationships.md) |
| Query builder, `DB::` | `db.table()`, `db` and `sql` | [Queries](queries.md), [Database](database.md) |
| Migrations, seeders, factories | The same, as values | [Migrations](migrations.md), [Seeding](seeding.md), [Factories](factories.md) |
| Pagination | `paginate()` on a model query | [Pagination](pagination.md) |
| Carbon | `Temporal`, through `mimarjs/time` | [Helpers](helpers.md) |
| `Str`, `Arr`, `retry()`, `Sleep` | `mimarjs/str`, `mimarjs/task` | [Helpers](helpers.md) |
| Facades | Imports | [Facades become imports](#facades-become-imports) |
| The service container | `resolve(Key)` | [Container](container.md) |
| Service providers | `defineProvider` | [Providers](providers.md) |
| `config()`, `env()` | `config(section)`, `.env` | [Configuration](configuration.md) |
| Queues and jobs | `defineJob` | [Queues](queues.md) |
| Events and listeners | `defineEvent` and `listen` | [Events](events.md) |
| The scheduler | `defineSchedule` | [Task scheduling](scheduling.md) |
| Mail | `defineMail` | [Mail](mail.md) |
| Notifications | `defineNotification` | [Notifications](notifications.md) |
| Authentication | `auth` and `withAuth` | [Authentication](authentication.md) |
| Gates and policies | `definePolicy`, `authorize`, `can` | [Authorization](authorization.md) |
| Password resets, email verification | `passwords`, `verification` | [Passwords](passwords.md), [Verification](verification.md) |
| Sanctum personal access tokens | `npx mimar install:api` | [Authentication](authentication.md) |
| Socialite | `socialite` | [Socialite](socialite.md) |
| Session, CSRF | `session`, `flash`, the `web` group | [Session](session.md), [CSRF](csrf.md) |
| Cache, Redis | `cache`, `redis` | [Cache](cache.md), [Redis](redis.md) |
| Filesystem, uploads | `storage`, `v.file()` | [Storage](storage.md), [Uploads](uploads.md) |
| Rate limiting | `throttle()`, `rateLimit` | [Rate limiting](rate-limiting.md) |
| Broadcasting, Reverb | `defineEvent` with `broadcast`, `npx mimar reverb:start` | [Broadcasting](broadcasting.md), [WebSockets](websockets.md) |
| Pennant | `defineFeature` | [Feature flags](feature-flags.md) |
| `Http::` | `http` | [HTTP client](http-client.md) |
| Logging, Telescope | `log`, built-in tracing | [Logging](logging.md), [Tracing](tracing.md) |
| Pest, PHPUnit | `node:test` with Mimar's helpers | [Testing](testing.md), [Database testing](database-testing.md) |
| Exception handler | `withExceptions` | [Error handling](errors.md) |
| Health route | `routing.health('/up')` | [Health checks](health.md) |
| Deployment | `npx mimar optimize`, `queue:restart` | [Deployment](deployment.md) |

## Handlers instead of controllers

A controller method becomes an exported function. A file of handlers plays the part of a controller class, and you import it as a namespace. The request is the only argument; there is no dependency injection into the signature.

```php
class PostController extends Controller
{
    public function store(StorePostRequest $request)
    {
        $post = Post::create($request->validated() + ['user_id' => $request->user()->id]);

        return redirect()->route('posts.show', $post);
    }
}
```

<!-- setup
import { slug } from 'mimarjs/str'
-->
```ts
import { auth } from 'mimarjs/auth'
import { type HttpRequest, redirect } from 'mimarjs/http'
import { anyone, input, v } from 'mimarjs/validation'
import { Post } from 'app/models/post'

export const StorePost = input({
    title: v.string().required().max(255),
    body: v.string().required(),
}).authorize(anyone)

export async function store(request: HttpRequest) {
    const values = await request.validate(StorePost)
    const post = await Post.create({
        userId: auth.userOrFail().id,
        title: values.title,
        slug: slug(values.title),
        body: values.body,
    })
    return redirect(`/posts/${post.slug}`)
}
```

Three things changed. The Form Request class is a value made by `input()`, kept beside the handler that uses it. It cannot be created without saying who may send it, so `authorize()` is never forgotten. And the handler reads only `values`, what the input validated, typed by the rules: there is no `$request->input()` or `$request->all()`. A route registers the handler directly, with `route.post('/posts', posts.store)`, and a link to it is `route(posts.show, { post })` instead of a name string. See [Routing](routing.md#coming-from-laravel) and [Validation](validation.md#coming-from-laravel).

## Models declare their columns

Eloquent finds a table's columns at run time, so `$post->title` is whatever the database gave. A Mimar model writes the columns down once, and every row is typed from that declaration.

```php
class Post extends Model
{
    protected $fillable = ['title', 'body'];
    protected $casts = ['published_at' => 'datetime'];

    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }
}

$posts = Post::where('votes', '>', 100)->latest()->with('author')->get();
```

```ts
import { belongsTo, column, Model } from 'mimarjs/model'
import { User } from 'app/models/user'

export class Article extends Model('articles', {
    id: column.id(),
    userId: column.foreignId(),
    title: column.string(),
    votes: column.integer().default(),
    publishedAt: column.timestamp().nullable(),
    ...column.timestamps(),
}) {
    override relations() {
        return { author: belongsTo(() => User, { foreignKey: 'userId' }) }
    }
}

const articles = await Article.query().where('votes', '>', 100).latest().with('author').get()
```

The consequences are the ones you would expect from a typed language:

- `publishedAt` is a `Temporal.Instant | null`, and `where('votes', 'many')` does not compile. A misspelt column is a compile error.
- There is no `save()`, `fill()`, `$fillable` or attribute setter. `Article.create({ … })` inserts and `row.update({ … })` writes. Only declared columns are accepted, so mass assignment cannot happen.
- There is no lazy loading. Reading `article.author` without `.with('author')` is not a hidden query; the relation is not loaded, and the types say so. This removes the N+1 problem by construction.
- `$hidden` is `.hidden()` on a column, casts are the column types, and accessors are methods. Observers are listeners of `Post.created`, `Post.updated` and `Post.deleted`.
- Route model binding is `Post.fromRoute(request, 'post')`, called in the handler, not an implicit parameter type.

Migrations keep Laravel's `Blueprint` methods but have no `down()`: in development use `migrate:fresh`. See [Models](models.md#coming-from-laravel), [Relationships](relationships.md#coming-from-laravel) and [Migrations](migrations.md#coming-from-laravel).

## Facades become imports

A facade is a static name that resolves a service behind the scenes. Mimar has the same call shapes, but each service is an import, so your editor can follow it and a test can still replace it.

```php
Cache::remember('rates', 600, fn () => $this->fetchRates());
Log::info('Order placed', ['order' => $order->id]);
Mail::to($user)->send(new OrderShipped($order));
```

```ts
import { cache } from 'mimarjs/cache'
import { log } from 'mimarjs/log'
import { mail } from 'mimarjs/mail'
import { OrderShipped } from 'app/mail/order-shipped'
import type { User } from 'app/models/user'

export async function ship(user: User, orderId: number, fetchRates: () => Promise<number>) {
    const rate = await cache.remember('rates', '10 minutes', fetchRates)
    log.info('Order placed', { orderId, rate })
    await mail.to(user).send(OrderShipped.with({ orderId, url: `https://shop.example.com/orders/${orderId}` }))
}
```

Two habits change. A duration is a unit, `'10 minutes'`, never a number of seconds. And anything that touches a file, the network or a database is awaited. A service of your own goes in the [container](container.md), with `resolve(Key)` instead of constructor injection. Keys are classes, never strings, and nothing is wired by reflection.

`Facade::fake()` has its counterparts: `mail.fake()`, `queue.fake()`, `events.fake()`, `http.fake()`, `log.fake()` and `storage.fake()`. Each lasts for the test's application only.

## Carbon becomes Temporal

Carbon is a mutable object with many helpers. Mimar uses `Temporal`, Node's standard date and time types, which are immutable, and wraps the clock in `mimarjs/time` so a test can move it.

```php
$expires = now()->addDays(2)->startOfDay();
$label = $post->published_at->diffForHumans();
```

```ts
import { ago, now, today } from 'mimarjs/time'

const expires = today().add({ days: 2 })
const later = now().add({ hours: 48 })
const label = ago(later)
```

`now()` returns an instant, `today()` a plain date in `APP_TIMEZONE`, and `Carbon::setTestNow()` is `app.clock.freeze()` in a test. See [Helpers](helpers.md#coming-from-laravel).

## Jobs, events and the schedule are values

Each of these is a class in Laravel and a value made by a `define…` function here. Their payloads are plain data, never serialized models, so you pass an id and load the row in the job.

```php
PublishPost::dispatch($post)->onQueue('posts')->delay(now()->addMinutes(5));
```

<!-- setup
import { Post } from 'app/models/post'
declare const post: Post
-->
```ts
import { PublishPost } from 'app/jobs/publish-post'

await PublishPost.dispatch({ postId: post.id })
```

Jobs are found in `app/jobs/`, events in `app/events/`, listeners in `app/listeners/` and commands in `app/console/commands/`, as Laravel discovers them. The scheduler is `app/console/schedule.ts` instead of `routes/console.php`, with Laravel's method names (`daily()`, `hourly()`, `withoutOverlapping()`), and one cron entry runs `npx mimar schedule:run`. Dispatching inside a transaction waits for the commit, the way Laravel's `after_commit` does. See [Queues](queues.md#coming-from-laravel), [Events](events.md#coming-from-laravel) and [Task scheduling](scheduling.md#coming-from-laravel).

## Views

Blade has no counterpart. For pages that need no React, a view is a function that returns HTML, built with the `html` tagged template; components and layouts are functions too, and TypeScript checks their arguments. `@csrf` is `csrfField()`, `{!! !!}` is `html.raw()`, and `@error('title')` is `errors.first('title')`. For full pages, [Inertia](inertia.md) works as it does in Laravel: the protocol is the same, so the official client adapters run unchanged, and page props are typed from the handler.

## Authentication, authorization and tokens

The session guard is built in: `auth.attempt()`, `auth.user()`, `auth.logout()` and the `authenticate()`, `guest()` and `verified()` middleware. A new application has no sign-in pages; the React starter kit adds them. There is one session guard, not several named ones. Sanctum has no package here: `npx mimar install:api` writes the token code into your application, and you own it from there. Policies are `definePolicy({ … })` objects of functions, imported where they are used and checked with `authorize()` and `can()`. There is no `Gate::define` with string names and no policy auto-discovery. See [Authentication](authentication.md#coming-from-laravel) and [Authorization](authorization.md#coming-from-laravel).

## Testing

Tests run on Node's built-in `node:test`; there is no PHPUnit, Pest or mocking library. `npx mimar test` is `php artisan test`, and the test application is a client with Laravel's assertions.

```php
it('shows a post', function () {
    $user = User::factory()->create();

    $this->actingAs($user)->get('/posts/1')->assertOk();
});
```

```ts
import { users } from 'app/database/factories/user'
import { test } from 'app/tests/setup'

test('shows a post', async (app) => {
    const user = await app.create(users)
    const response = await app.actingAs(user).get('/posts/1')
    response.assertOk()
})
```

Instead of `RefreshDatabase`, set `refreshDatabase: true` in `defineTests()`: the suite migrates once and each test runs in a transaction. See [Testing](testing.md#coming-from-laravel) and [Database testing](database-testing.md).

## Where Mimar goes its own way

- **No reflection, no auto-wiring.** A handler does not receive services as parameters, and nothing is resolved from a type hint.
- **No string registries.** Policies, jobs, commands, routes and configuration sections are imported values, so renaming one is a refactor, not a search.
- **Migrations go one way.** There is no `down()` and no `migrate:rollback`.
- **Configuration is typed.** `config('app.name')` is `config().app.name`, and a section of your own is `config(services)`.
- **Some Laravel features are not here.** Auth events, two-factor authentication and password confirmation are not available yet, bcrypt hashes are not read, and Mimar's default hash is Argon2id. Each guide's "What it does not do" section lists what it leaves out.

Laravel's [configuration](configuration.md#coming-from-laravel) files keep their names, with `filesystems.php` called `storage.ts` and `logging.php` called `log.ts`; [Directory structure](structure.md#coming-from-laravel) lists the folders.
