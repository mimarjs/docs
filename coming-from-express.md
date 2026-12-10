# Coming from Express or Fastify

Express and Fastify give you a router and a way to run code around a request, and leave everything else to you: the folders, the database library, the validator, the session, the test setup. Mimar is the other kind of framework. It decides those things once, so every application looks alike and a colleague, or a coding agent, knows where to look. You still write plain functions in TypeScript, and the HTTP layer is built on the web-standard `Request` and `Response`, but the pieces you would normally choose and wire together are already there. This page shows what that changes.

## What maps to what

| In Express or Fastify | In Mimar | Guide |
| --- | --- | --- |
| `app.get('/posts/:id', fn)` | `route.get('/posts/{post}', posts.show)` | [Routing](routing.md) |
| `res.json(data)`, `reply.send(data)` | `return json(data)` | [Responses](responses.md) |
| `req.params`, `req.query`, `req.body` | `request.param()`, `request.validate(Input)` | [Requests](requests.md), [Validation](validation.md) |
| `app.use((req, res, next) => …)` | `(request, next) => …`, `defineMiddleware` | [Middleware](middleware.md) |
| `onRequest` and `preHandler` hooks | Middleware | [Middleware](middleware.md) |
| Fastify plugins and `register()` | Service providers | [Providers](providers.md) |
| Fastify decorators | The container: `resolve(Key)` | [Container](container.md) |
| Fastify JSON schema, `zod`, `joi` | `input()` and `v` | [Validation](validation.md) |
| `express-session`, `passport` | `session`, `auth` | [Session](session.md), [Authentication](authentication.md) |
| `csurf` | Built in, in the `web` group | [CSRF](csrf.md) |
| `helmet`, `cors`, `express-rate-limit` | `securityHeaders`, `cors`, `throttle` | [Security](security.md), [Rate limiting](rate-limiting.md) |
| A database library or ORM, hand-wired | `db`, the query builder and models | [Database](database.md), [Models](models.md) |
| `knex` migrations | `npx mimar migrate` | [Migrations](migrations.md) |
| `dotenv`, `process.env` | `.env` and `config/` | [Configuration](configuration.md) |
| Error-handling middleware `(err, req, res, next)` | Throw; `withExceptions` | [Error handling](errors.md) |
| `multer` | `v.file()` | [Uploads](uploads.md) |
| `bull`, `bullmq` | `defineJob` | [Queues](queues.md) |
| `node-cron` | `defineSchedule` | [Task scheduling](scheduling.md) |
| `nodemailer` | `mail` | [Mail](mail.md) |
| `pino` | `log` | [Logging](logging.md) |
| `supertest`, Fastify's `inject()` | `app.get()` in a test | [Testing](testing.md) |
| `app.listen()` | `npx mimar serve` | [Deployment](deployment.md) |

## The conventions

An Express application has the layout its author chose. A Mimar application has this one:

- `main.ts` starts the application, and `bootstrap/app.ts` sets it up: routes, middleware, error handling and providers.
- `routes/web.ts` and `routes/api.ts` map paths to handlers.
- `app/http/handlers/` holds one file of handlers per resource, `app/http/middleware/` the middleware, and `app/models/` one model per file.
- `config/` has a file per section, and `.env` holds what changes between machines.
- Files in `app/jobs/`, `app/events/`, `app/listeners/` and `app/console/commands/` are found when the application starts. You never register them.

[Directory structure](structure.md) lists every folder. `npx mimar make:handler photos --resource` and the other generators write a file in the right place, so you do not have to remember the layout.

## One route, three ways

Here is a route that reads a post and returns it as JSON, in Express and in Fastify:

```js
// Express
app.get('/posts/:post', async (req, res, next) => {
    try {
        const post = await db('posts').where({ slug: req.params.post }).first()
        if (!post) return res.status(404).json({ message: 'Not Found' })
        res.json({ data: post })
    } catch (error) {
        next(error)
    }
})
```

```js
// Fastify
fastify.get('/posts/:post', async (request, reply) => {
    const post = await db('posts').where({ slug: request.params.post }).first()
    if (!post) return reply.code(404).send({ message: 'Not Found' })
    return { data: post }
})
```

In Mimar the handler returns the response, and a missing row is thrown, not checked:

```ts
import { type HttpRequest, json } from 'mimarjs/http'
import { Post } from 'app/models/post'

export async function show(request: HttpRequest<{ post: string }>) {
    const post = await Post.fromRoute(request, 'post')
    return json({ data: post })
}
```

```ts
import type { Router } from 'mimarjs/routing'
import * as posts from 'app/http/handlers/posts'

export default (route: Router) => {
    route.get('/posts/{post}', posts.show)
}
```

Four differences show up even in this small route:

- **The handler returns.** There is no `res` to call, so a handler that forgets to answer is a type error and not a request that hangs.
- **Parameters are typed.** `HttpRequest<{ post: string }>` says what the path supplies, and the router checks at compile time that each path does.
- **A missing row is an error that renders itself.** `fromRoute()` throws `ModelNotFoundError`, which answers 404. You do not catch errors to pass them on; see below.
- **The query is a model.** `Post` declares its columns, so `post.title` is typed and nothing here depends on a query library you chose.

## Handlers return responses

A handler is a function of the request that returns a response, or a promise of one: `json()`, `redirect()`, `text()`, `view()`, `file()` and the rest. A response is an object you can add headers to (`json(data).header('x-total', '3')`), not a stream you write to. Because the response is a value, middleware can change it on the way out, and a test can read it without a server. See [Responses](responses.md).

## Middleware

An Express middleware is `(req, res, next)`, and it must call `next()` or answer. A Fastify hook is attached to a point in the request's life, such as `onRequest` or `preHandler`. A Mimar middleware is one function that wraps the rest: code before `await next(request)` runs before the handler, code after it sees the finished response.

```js
app.use((req, res, next) => {
    if (req.get('x-api-key') !== process.env.API_KEY) return res.status(401).end()
    res.on('finish', () => console.log('answered', res.statusCode))
    next()
})
```

```ts
import { abort } from 'mimarjs'
import { defineMiddleware } from 'mimarjs/http'

export const requireApiKey = defineMiddleware(
    (expected: string) => async (request, next) => {
        if (request.header('x-api-key') !== expected) abort(401, 'A valid X-Api-Key header is required.')
        const response = await next(request)
        return response.header('x-checked', 'api-key')
    },
    'requireApiKey',
)
```

`defineMiddleware` is for middleware that takes options. You attach it to a route, a group, or a stack in `bootstrap/app.ts`, and a route can opt out with `.without(requireApiKey)`. Every request passes the `global` stack, then the `web` or `api` group, then its route's middleware, in an order you can read in one place. A Fastify plugin that adds routes, decorators and hooks has no single counterpart: registering services is the job of a [service provider](providers.md), and the hooks are middleware.

## Routing

Paths use `{name}` for parameters, `{name?}` for optional ones and `{path...}` for the rest of the path. Groups share a prefix and middleware, and `route.resource('/photos', photos)` registers the seven resource actions from an object that exports them. Two routes that answer the same request are a startup error, so the order you write them in never decides the winner. `npx mimar route:list` shows what the application serves. See [Routing](routing.md).

## Validation is built in

Express leaves validation to a package, and Fastify to a JSON schema. Here an input is a value that says what is accepted and who may send it, and `request.validate()` returns typed values or stops the request.

```ts
import { type HttpRequest, json } from 'mimarjs/http'
import { anyone, input, v } from 'mimarjs/validation'

export const SignGuestbook = input({
    name: v.string().required().max(80),
    message: v.string().required().max(500),
}).authorize(anyone)

export async function store(request: HttpRequest) {
    const entry = await request.validate(SignGuestbook)
    // entry.name and entry.message are strings
    return json({ data: entry }, 201)
}
```

A failure answers 422 with the errors for a JSON client, and redirects a browser form back with the errors and old input flashed to the session. See [Validation](validation.md).

## The database and models

Mimar talks to SQLite, PostgreSQL, MySQL and MariaDB, and a new application starts on SQLite with nothing to install. You query with SQL written in the `sql` tag, with the query builder, or with models; all three share connections and transactions. Migrations, seeders and factories are part of the framework, run with `npx mimar migrate`, `db:seed` and the factories in tests. There is no choice of ORM to make. See [Database](database.md), [Queries](queries.md) and [Models](models.md).

## Sessions, authentication and security

Browser routes in `routes/web.ts` have a session, cookies and a CSRF check. `api` routes have none of these. `auth.attempt()` signs a user in, `auth.user()` reads who is signed in, and `authenticate()` guards routes. Security headers, CORS, rate limiting and trusted proxies are built-in middleware and settings, not packages you add. A new application has no sign-in pages; the React starter kit adds them. See [Session](session.md), [Authentication](authentication.md) and [Security](security.md).

## Errors are thrown

In Express you pass errors to `next(error)` and write an error-handling middleware; in Fastify you set an error handler. Here a handler throws, and the framework turns what it threw into a response in one place: `abort(404)` or an `HttpError` of your own gives its status, a validation failure gives 422, and anything else is a 500 that never leaks its message when `APP_DEBUG=false`. You customise it in `bootstrap/app.ts`:

<!-- setup
import { json } from 'mimarjs/http'
import { HttpError } from 'mimarjs'
class CardDeclined extends HttpError {}
declare const builder: { withExceptions(configure: (exceptions: import('mimarjs').Exceptions) => void): unknown }
builder
/* sample */
-->
```ts
.withExceptions((exceptions) => {
    exceptions.render(CardDeclined, () => json({ message: 'Your card was declined.' }, 402))
    exceptions.report((error) => console.error(error))
})
```

See [Error handling](errors.md).

## Testing without a server

Express projects reach for `supertest`, Fastify has `inject()`. Mimar's test helper does the same without a port: `defineTests()` makes a `test` function whose application is a client with assertions, fresh for each test.

```ts
import { test } from 'app/tests/setup'

test('a visitor reads a post', async (app) => {
    const response = await app.get('/posts/1')
    response.assertOk()
})
```

Tests run on Node's built-in `node:test` with `npx mimar test`. Helpers fake the clock, mail, queues, events and outgoing HTTP requests, and `refreshDatabase: true` wraps each test in a transaction. See [Testing](testing.md).

## Configuration and `.env`

You do not read `process.env` throughout the code. Each section in `config/` reads its variables once, with a default and a type, and the rest of the application reads the typed result with `config(section)`. `.env` holds the values, is not committed, and loses to the real process environment. See [Configuration](configuration.md).

## Calling the application from another server

The application is a function from a web `Request` to a `Response`. `app.fetch(request)` answers one without opening a port, which is how tests call it and how you embed it in another server or runtime:

```ts
import { app } from 'app/bootstrap/app'

export default {
    fetch: (request: Request) => app.fetch(request),
}
```

```ts
import { app } from 'app/bootstrap/app'

const response = await app.fetch(new Request('http://localhost/up'))
console.log(response.status)
```

`app.fetch()` never believes `X-Forwarded-*` headers, since it has no peer address; see [Application lifecycle](lifecycle.md#reference). For a normal deployment, `npx mimar serve` listens on `SERVER_HOST` and `SERVER_PORT`, and `SERVER_WORKERS` runs several processes ([Deployment](deployment.md)).

## What Mimar does not do

- It is not minimal. You get one way to do each thing, and swapping the validator or the ORM for another is not a supported path.
- It does not run on every runtime. It needs Node 26 and is written in TypeScript.
- There is no plugin ecosystem of its own the way Fastify has. Reusable code is a [package](packages.md) with a service provider.
- A handler does not receive `res`. Code that streams by writing to a response object must return a response that carries the stream instead.
- Some features are not available yet, for example auth events and two-factor authentication. Each guide's "What it does not do" section says what it leaves out.
