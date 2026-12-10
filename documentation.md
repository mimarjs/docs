# Mimar documentation

The guides for this version of Mimar. Each guide covers one feature: what it is for, the smallest complete example, the common tasks, and a reference table.

| Guide | Covers |
| --- | --- |
| [Installation](installation.md) | Requirements, creating and running an application |
| [Tutorial: build a blog](tutorial.md) | From an empty folder to a blog with accounts, posts, comments, an author-only policy, queued mail and tests, on the React starter kit |
| [Upgrade guide](upgrade.md) | What changes between releases, and what to change in your application |
| [Coming from Laravel](coming-from-laravel.md) | Where each Laravel feature lives in Mimar, and the differences that matter: handlers, declared columns, imports instead of facades, Temporal |
| [Coming from Express or Fastify](coming-from-express.md) | The conventions Mimar adds to a Node server: handlers that return responses, middleware, validation, the database, sessions, testing without a server |
| [Coming from NestJS or AdonisJS](coming-from-nestjs.md) | Functions instead of modules and decorators, the container, inputs instead of DTOs, models, jobs and commands |
| [Directory structure](structure.md) | Where each kind of file goes, and importing your own files as `app/…` |
| [Starter kits](starter-kits.md) | The base application and the React starter kit: what each gives you, and choosing one |
| [Deployment](deployment.md) | Releasing, optimizing, running the processes on a container platform or a server, and hardening them |
| [Performance](performance.md) | The performance budgets CI holds the framework to, how they are measured and reproduced, and Laravel's benchmark application |
| [Application setup and lifecycle](lifecycle.md) | `bootstrap/app.ts`, the boot order, startup checks, serving and stopping |
| [Configuration](configuration.md) | The environment, the `config/` files, `config()`, `config:show` and `config:publish` |
| [The service container](container.md) | `singleton`, `bind`, `instance`, `resolve` |
| [Service providers](providers.md) | `defineProvider` and its `config`, `register` and `boot` hooks |
| [Packages](packages.md) | Installing and writing packages: what a provider can contribute, options, precedence, frontend files under `/vendor/`, install commands for pages, conformance suites for drivers, testing with a fixture application |
| [Routing](routing.md) | Route files, paths, resources, groups, links made from handlers |
| [Requests](requests.md) | What a handler receives |
| [Responses](responses.md) | JSON, redirects, streams, files, and what JSON sends |
| [Middleware](middleware.md) | `defineMiddleware`, the stacks, the built-in middleware |
| [Validation](validation.md) | Inputs, rules, failures for forms and JSON, Precognition |
| [Session](session.md) | Session values, flash data, drivers, encrypted cookies |
| [CSRF protection](csrf.md) | How forms from other sites are refused |
| [Rate limiting](rate-limiting.md) | `throttle()` on routes, `rateLimit` for anything else |
| [Cache](cache.md) | `cache.remember`, `flexible`, the stores, atomic locks |
| [Queues](queues.md) | `defineJob`, dispatching, retries and timeouts, workers, failed jobs, job middleware |
| [Events](events.md) | `defineEvent` and `listen`, queued listeners, waiting for commit, model events |
| [Task scheduling](scheduling.md) | `defineSchedule`, frequencies and time zones, overlaps and single-server tasks, `schedule:run` |
| [Workflows](workflows.md) | `defineWorkflow`: processes of several steps that keep each step's result, retries per step, the rules of code outside steps, starting runs once per key, reading runs, the stores |
| [HTTP client](http-client.md) | Calling other services: timeouts, retries, streaming, URLs users give you, faking requests in tests |
| [Views](views.md) | Server-rendered HTML with `html`, forms, head tags, translations |
| [Asset bundling](vite.md) | Vite: the tags `vite()` writes, the development server, CSP nonces |
| [Inertia](inertia.md) | Pages as React components: rendering, shared props, partial reloads, deferred, merged and live props, testing |
| [File uploads](uploads.md) | Validating and keeping uploaded files |
| [File storage](storage.md) | Disks on this machine and on S3, serving files, temporary URLs, faking disks in tests |
| [Mail](mail.md) | Mailables, SMTP, Resend, SES and failover, queued mail, attachments and inline images, faking mail in tests |
| [Notifications](notifications.md) | One message through mail, stored rows and broadcasts, chosen per recipient, queued deliveries, reading and marking notifications, your own channels, faking them in tests |
| [Feature flags](feature-flags.md) | `defineFeature` for users, teams or the whole application, rolling out with `lottery`, rich values, `requireFeature` on routes, changing and purging stored values, faking them in tests |
| [Broadcasting](broadcasting.md) | Events sent to browsers over WebSockets through Reverb or Pusher: channels, `routes/channels.ts`, presence, `toOthers`, live props, notifications, your own driver, faking broadcasts in tests |
| [The WebSocket server](websockets.md) | `mimar reverb:start` for Echo and pusher-js: `reverb:install`, credentials, allowed origins, private, presence and cache channels, client events, limits, several applications, running behind a proxy, several servers through Redis, the HTTP API |
| [Error handling](errors.md) | `abort`, how errors become responses, error pages, maintenance mode |
| [Database](database.md) | Connections, raw SQL with `sql`, transactions, value conversion, watching queries |
| [Query builder](queries.md) | `db.table()`: where clauses, joins, aggregates, writes, reading many rows |
| [Migrations](migrations.md) | `defineMigration`, creating and changing tables, the `migrate` commands, schema dumps |
| [Models](models.md) | Declaring columns, reading and writing rows, hooks, scopes, route binding |
| [Relationships](relationships.md) | `belongsTo`, `hasMany`, `belongsToMany` and the others; loading them without N+1 queries |
| [Pagination](pagination.md) | `paginate`, `simplePaginate`, `cursorPaginate` and their links |
| [Factories](factories.md) | `defineFactory`, states, related rows, fake values |
| [Seeding](seeding.md) | `defineSeeder`, `db:seed` |
| [Redis](redis.md) | `redis.connection()`, the connections and their settings |
| [Console commands](console.md) | `defineCommand`, arguments and flags, the io object |
| [Context](context.md) | Values that follow one request, job or command: `contextKey`, `context`, `once`, `defer`, hidden values, binding callbacks to the scope |
| [Helpers](helpers.md) | `str` for strings, `time` for dates and durations, `task` for retries, timeouts and running work together |
| [Logging](logging.md) | Structured logs, channels, levels, redaction |
| [Tracing](tracing.md) | Spans of every request, query and job, sent to an OpenTelemetry collector; the tracing channels |
| [Health checks](health.md) | The health route for load balancers: checks of the database, cache, queue and Redis, your own, timeouts |
| [Security](security.md) | Reporting a vulnerability, supported versions, the protective defaults and how to turn each off, the areas that matter and their tests, releases and the dependency audit |
| [Authentication](authentication.md) | Signing in and out, protecting routes, "remember me", API tokens |
| [Authorization](authorization.md) | Policies, `authorize` and `can`, 403 and 404, authorizing input |
| [Resetting passwords](passwords.md) | Reset links by mail, without revealing who has an account |
| [Email verification](verification.md) | Signed links, `verified()`, resending |
| [Social login](socialite.md) | Sign-in with GitHub, Google, Microsoft, Facebook, X, LinkedIn, GitLab, Bitbucket, Slack or any OpenID Connect provider; state, PKCE and ID tokens checked |
| [Hashing](hashing.md) | `Password`, `hash`, password columns, the cost presets |
| [Encryption](encryption.md) | `crypt`, encrypted columns, signing, `APP_KEY` and rotating it |
| [Testing](testing.md) | One application per test, requests, assertions, time |
| [Database testing](database-testing.md) | A test database per process, a transaction per test, database assertions, counting queries |
