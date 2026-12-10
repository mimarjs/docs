# Coming from NestJS or AdonisJS

NestJS and AdonisJS are the structured Node frameworks, and each has an idea Mimar shares. NestJS has conventions, a container and a place for everything. AdonisJS is, like Mimar, inspired by Laravel, and is the closest relative: its folders, its ORM, its CLI and its providers will look familiar. The biggest difference from NestJS is that Mimar uses no decorators and no dependency injection by type: a handler is a function, and a service is looked up with `resolve(Key)`. The biggest difference from AdonisJS is that Mimar declares what it could otherwise discover, so the compiler checks more. This page maps the vocabulary of both, then covers the differences that matter.

## NestJS

| NestJS | Mimar | Guide |
| --- | --- | --- |
| `@Module()` | The application, plus [providers](providers.md) for packages | [Application lifecycle](lifecycle.md) |
| `@Controller()`, `@Get()` | Handler functions and `route.get()` | [Routing](routing.md) |
| `@Injectable()` and constructor injection | `app.singleton(Key, factory)` and `resolve(Key)` | [Container](container.md) |
| Providers array of a module | `defineProvider` | [Providers](providers.md) |
| DTO with `class-validator` and `ValidationPipe` | `input()` and `v` | [Validation](validation.md) |
| `@Req()`, `@Param()`, `@Body()` | `request`, `request.param()`, `request.validate()` | [Requests](requests.md) |
| Guards | Middleware for who is signed in, policies for what they may do | [Middleware](middleware.md), [Authorization](authorization.md) |
| Interceptors | Middleware | [Middleware](middleware.md) |
| Pipes | Typed parameters and `input()` | [Validation](validation.md) |
| Exception filters | `abort()`, `HttpError`, `withExceptions` | [Error handling](errors.md) |
| `@nestjs/config` | `config/` files and `.env` | [Configuration](configuration.md) |
| TypeORM, Prisma, MikroORM | Models, the query builder and `db` | [Models](models.md), [Queries](queries.md) |
| Migrations from your ORM's CLI | `npx mimar migrate` | [Migrations](migrations.md) |
| `@nestjs/schedule` and `@Cron()` | `defineSchedule` | [Task scheduling](scheduling.md) |
| `@nestjs/bullmq` queues | `defineJob` | [Queues](queues.md) |
| `@nestjs/event-emitter` | `defineEvent` and `listen` | [Events](events.md) |
| `@nestjs/passport` | `auth` | [Authentication](authentication.md) |
| `@nestjs/throttler` | `throttle()` | [Rate limiting](rate-limiting.md) |
| `@nestjs/websockets` | Broadcasting and Reverb | [Broadcasting](broadcasting.md), [WebSockets](websockets.md) |
| Nest CLI `nest generate` | `npx mimar make:…` | [Console commands](console.md) |
| `Test.createTestingModule()`, Jest | `defineTests()` on `node:test` | [Testing](testing.md) |

## AdonisJS

| AdonisJS | Mimar | Guide |
| --- | --- | --- |
| Ace (`node ace`) | `npx mimar` | [Console commands](console.md) |
| `start/routes.ts` | `routes/web.ts`, `routes/api.ts` | [Routing](routing.md) |
| Controllers | Handler functions in `app/http/handlers/` | [Routing](routing.md) |
| HTTP context `ctx` | The `request` argument, with `auth`, `session` and the rest imported | [Requests](requests.md) |
| Middleware, `middleware/kernel.ts` | `(request, next)` functions, stacks in `bootstrap/app.ts` | [Middleware](middleware.md) |
| VineJS validators | `input()` and `v` | [Validation](validation.md) |
| Lucid models | Models with declared columns | [Models](models.md), [Relationships](relationships.md) |
| Lucid query builder | `db.table()` and `Model.query()` | [Queries](queries.md) |
| Lucid migrations, seeders, factories | The same, as values | [Migrations](migrations.md), [Seeding](seeding.md), [Factories](factories.md) |
| Edge templates | `html` views, or Inertia pages | [Views](views.md), [Inertia](inertia.md) |
| `@adonisjs/auth` | `auth` | [Authentication](authentication.md) |
| Bouncer | `definePolicy`, `authorize`, `can` | [Authorization](authorization.md) |
| `@adonisjs/session`, Shield | `session`, CSRF in the `web` group | [Session](session.md), [CSRF](csrf.md) |
| `@adonisjs/mail` | `defineMail` | [Mail](mail.md) |
| Drive | `storage` | [Storage](storage.md) |
| `@adonisjs/limiter` | `throttle()` and `rateLimit` | [Rate limiting](rate-limiting.md) |
| Ally | `socialite` | [Socialite](socialite.md) |
| Providers in `adonisrc.ts` | `defineProvider`, listed in `bootstrap/app.ts` | [Providers](providers.md) |
| IoC container, `@inject()` | `resolve(Key)` | [Container](container.md) |
| Environment validation in `start/env.ts` | `config/` files that read `.env` | [Configuration](configuration.md) |
| Japa | `node:test` with Mimar's helpers | [Testing](testing.md) |

## Functions instead of modules and decorators

A NestJS feature is a module with a controller, a service and DTOs, wired together by decorators and metadata. A Mimar feature is a handler file, and a service is a plain function or a class you bind yourself. There are no modules to import into each other; a handler imports what it needs.

```typescript
@Controller('posts')
export class PostsController {
    constructor(private readonly posts: PostsService) {}

    @Post()
    create(@Body() dto: CreatePostDto) {
        return this.posts.create(dto)
    }
}
```

```ts
import { auth } from 'mimarjs/auth'
import { type HttpRequest, json } from 'mimarjs/http'
import type { Router } from 'mimarjs/routing'
import { slug } from 'mimarjs/str'
import { anyone, input, v } from 'mimarjs/validation'
import { Post } from 'app/models/post'

export const CreatePost = input({
    title: v.string().required().max(255),
    body: v.string().required(),
}).authorize(anyone)

export async function create(request: HttpRequest) {
    const values = await request.validate(CreatePost)
    const post = await Post.create({
        userId: auth.userOrFail().id,
        title: values.title,
        slug: slug(values.title),
        body: values.body,
    })
    return json({ data: post }, 201)
}

export default (route: Router) => {
    route.post('/posts', create)
}
```

The path is registered in a route file, not on the method, so `npx mimar route:list` and one file show the whole surface. Nothing depends on `emitDecoratorMetadata` or reflection, and a handler file is an ordinary module that a test can import.

## The container looks things up, it does not inject

NestJS builds a class by reading its constructor's types. Mimar's container, which AdonisJS's IoC container resembles more closely, does not read types: you bind a key to a factory, and code asks for the key. A key is a class, so `resolve(Stripe)` is typed as a `Stripe`.

```ts
import { config, defineConfig, defineProvider, resolve } from 'mimarjs'

export const services = defineConfig((env) => ({ stripe: { key: env.string('STRIPE_KEY', '') } }))

export class Stripe {
    private readonly key: string

    constructor(key: string) {
        this.key = key
    }

    charge(amount: number): string {
        return `${this.key.length}:${amount}`
    }
}

export const BillingProvider = defineProvider({
    name: 'billing',
    register(app) {
        app.singleton(Stripe, () => new Stripe(config(services).stripe.key))
    },
})

export function checkout(amount: number) {
    return resolve(Stripe).charge(amount)
}
```

Providers keep two phases, `register` and `boot`, as in AdonisJS, and they are listed by hand in `bootstrap/app.ts`: the list is the whole startup sequence. Stateless logic needs no container at all, so write a function. Replacing a service in a test is `app.swap(Billing, new FakeBilling())`; there is no testing module to compose. See [Container](container.md) and [Providers](providers.md).

## DTOs, pipes, guards and filters

Four NestJS ideas map onto two Mimar ones.

**Pipes and DTOs** become `input()`. The rules are methods on `v`, the values come back typed, and a failure answers 422 for a JSON client or redirects a form back with the errors. The input also says who may send it, which does the work of a guard on the route.

**Guards** split in two. Who is signed in is middleware: `authenticate()`, `guest()` and `verified()`. What they may do with a record is a policy, an object of functions checked with `authorize(PostPolicy.update, post)`, where a misspelt ability or a wrong record is a compile error.

**Interceptors** are middleware. One function wraps the rest of the request: code before `await next(request)` runs before the handler, and code after it sees the response.

```ts
import { defineMiddleware } from 'mimarjs/http'
import { log } from 'mimarjs/log'

export const logSlowRequests = defineMiddleware(
    (limitMs: number) => async (request, next) => {
        const started = performance.now()
        const response = await next(request)
        const took = performance.now() - started
        if (took > limitMs) log.warning('Slow request', { path: request.path, took })
        return response
    },
    'logSlowRequests',
)
```

**Exception filters** are error rendering. A handler throws; `abort(404)` or an `HttpError` of your own sets the status, and `withExceptions` in `bootstrap/app.ts` changes how an error class is rendered or reported. See [Middleware](middleware.md), [Authorization](authorization.md) and [Error handling](errors.md).

## Data: models instead of an ORM you choose

NestJS leaves the data layer to TypeORM, Prisma or MikroORM, and AdonisJS ships Lucid. Mimar ships a layer closer to Lucid and Eloquent: the model declares its columns, rows are typed, and there is no entity decorator or generated client. There is also no lazy loading. You load relations with `.with('author')`, and a relation that was not loaded is not on the row's type.

```typescript
// Lucid
export default class Post extends BaseModel {
    @column({ isPrimary: true })
    declare id: number

    @column()
    declare title: string

    @column.dateTime({ autoCreate: true })
    declare createdAt: DateTime
}
```

```ts
import { column, Model } from 'mimarjs/model'

export class Note extends Model('notes', {
    id: column.id(),
    title: column.string(),
    ...column.timestamps(),
}) {}

const note = await Note.findOrFail(1)
const titles = await Note.query().latest().pluck('title')
```

Dates are `Temporal` values, not Luxon's `DateTime`. Migrations have no `down()`. See [Models](models.md), [Relationships](relationships.md) and [Queries](queries.md).

## Jobs, events and the schedule

Where NestJS uses decorators (`@Cron()`, `@OnEvent()`, `@Processor()`), Mimar uses definitions found by folder. A schedule is written in `app/console/schedule.ts`, and one cron entry on the server runs `npx mimar schedule:run`. A job is `defineJob`, an event is `defineEvent`, a listener is `listen`; each is found in its folder when the application starts, and the payload is checked wherever you dispatch it.

```ts
import { defineEvent, listen } from 'mimarjs/events'
import { log } from 'mimarjs/log'
import { defineSchedule } from 'mimarjs/schedule'
import { PublishPost } from 'app/jobs/publish-post'

export const PostPublished = defineEvent<{ postId: number }>('posts.published')

export const logPublished = listen(PostPublished, ({ postId }) => {
    log.info('Post published', { postId })
})

export const schedule = defineSchedule((schedule) => {
    schedule.job(PublishPost, { postId: 1 }).hourly().onOneServer()
})
```

In AdonisJS, scheduling and queues come from separate packages; here both are part of the framework. See [Queues](queues.md), [Events](events.md) and [Task scheduling](scheduling.md).

## Views and the frontend

NestJS leaves views to a template engine, and AdonisJS uses Edge. Mimar has no template language: a view is a function that returns HTML built with the `html` tagged template, and for full pages [Inertia](inertia.md) renders React components from a handler, with props typed from the handler. See [Views](views.md).

## Commands and tests

`node ace make:controller` becomes `npx mimar make:handler`, and Ace's commands have counterparts in `defineCommand`, with typed arguments and flags. For tests, Japa's `client` and Nest's `Test.createTestingModule` both become the `app` that `defineTests()` gives each test: `app.get()`, `app.actingAs(user)` and assertions on the response, on Node's built-in runner.

```ts
import { users } from 'app/database/factories/user'
import { test } from 'app/tests/setup'

test('a user lists their posts', async (app) => {
    const user = await app.create(users)
    const response = await app.actingAs(user).get('/posts')
    response.assertOk()
})
```

See [Console commands](console.md) and [Testing](testing.md).

## What Mimar does differently or does not do

- **No decorators and no modules.** Nothing is configured by metadata, so there is no module graph to keep in step with the files.
- **No injection by type.** A handler does not receive services as parameters. It calls `resolve(Key)`.
- **Not tied to a platform adapter.** Mimar runs on Node and answers web `Request` objects through `app.fetch()`; it has its own HTTP kernel instead of running on Express or Fastify, so there are no adapters to choose.
- **No microservice transports or GraphQL layer.** Mimar is an HTTP, queue and command framework.
- **One session guard.** Named guards and several user tables are not supported.
- **Some features are not available yet,** for example auth events and two-factor authentication. Each guide's "What it does not do" section says what it leaves out.
