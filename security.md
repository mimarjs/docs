# Security

How to report a vulnerability, which versions get fixes, the defaults that protect an application and the switch that turns each one off, the parts of the framework where a mistake would be a vulnerability and the tests that guard them, and how releases are made.

## Reporting a vulnerability

Report it privately, through GitHub's private vulnerability reporting: "Report a vulnerability" on the Security tab of [mimarjs/framework](https://github.com/mimarjs/framework/security). Do not open a public issue, discussion or pull request.

Say what is affected, how to reproduce it, and the impact you expect. You get an answer within five working days. A fix is released before the details are published, and you are credited unless you ask not to be.

## Supported versions

| Versions | Security fixes |
| --- | --- |
| 0.x (now) | The latest minor version. While Mimar is in alpha (0.0.x), that is the latest release |
| From 1.0 | The current minor version and the one before it |

A fix is a new patch release. The [upgrade guide](upgrade.md) says what changed.

## Protective defaults

Every setting starts at its safe value. Each protection can be turned off where an application has a reason to, and the switch is always written in the application's own code or `.env`, where a review finds it.

| Protection | Default | To turn it off or loosen it |
| --- | --- | --- |
| Values in `html` templates are escaped for where they land; event handlers, `srcdoc`, tag names, unquoted attributes and comments refuse values; a URL attribute's whole value must be an http, https, mailto, tel or relative URL; inside `<script>` a value is data in the code, never inside a string, comment or regular expression; SVG, MathML and `<noscript>` content is read as a browser reads it, and values in an SVG or MathML `<script>` or `<style>` are refused | On | `html.raw(text)` for one value ([Views](views.md)) |
| Every cookie is encrypted and bound to its name | On, `encryptCookies()` in the `web` stack | `encryptCookies({ except: ['name'] })`, or `{ raw: true }` when setting one cookie ([Session](session.md)) |
| Cookies are `HttpOnly`, `SameSite=Lax`, `Path=/`, and `Secure` on https | On | The cookie's options; `SESSION_SECURE_COOKIE`, `SESSION_SAME_SITE` for the session cookie |
| Forms from other sites are refused with 419 | On, `csrf()` in the `web` stack | `csrf({ except: ['/webhooks/*'] })` ([CSRF protection](csrf.md)) |
| Request bodies are limited: 2 MB of body, 16 MB of uploads, 1,000 fields, 20 files, JSON 32 levels deep, in middleware, mounted handlers and `request.stream()` too; a body is refused the moment it passes a limit, and the connection closes | On, every route | `.limits({ body: '10mb' })` on a route ([Routing](routing.md#safety-limits)) |
| A route that takes longer than 30 seconds, reading its body included, answers 503 and its signal aborts | On, every route | `.timeout('5 minutes')`, or `.timeout(false)` ([Routing](routing.md)) |
| An input cannot be validated until it says who may send it | On | `.authorize(anyone)` ([Validation](validation.md)) |
| A guest never reaches a policy ability; an ability that answers anything but `true` or an allowing decision denies | On | `allowGuests(ability)` ([Authorization](authorization.md)) |
| Sign-in takes the same time and says the same thing for an unknown address and a wrong password; a reset link request does not reveal whether an account exists | On | None |
| Passwords are hashed with Argon2id at 64 MiB and 3 passes | On | `HASH_COST` ([Hashing](hashing.md)); `low` is for tests and a startup warning in production |
| `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, and HSTS on https; the first three also on the health route and on answers made before the global stack | On, `securityHeaders()` in the global stack | `securityHeaders({ hsts: false, frameOptions: false })`, or remove it ([Middleware](middleware.md)) |
| Requests for a host other than `APP_URL`'s or its subdomains are refused | On except in `local` and `testing`, `trustHosts()` | Replace it with your list (`example.com`, `*.example.com`) ([Middleware](middleware.md#hosts)) |
| `cors()` never allows credentials for any origin | On | A list of origins ([Middleware](middleware.md#cors)) |
| `X-Forwarded-*` headers are ignored, and always for `app.fetch()` | On | `TRUSTED_PROXIES` ([Deployment](deployment.md)) |
| Only the framework's errors and errors with a `render()` method show their status and message; any other error is a reported 500 | On | Extend `HttpError` ([Errors](errors.md#how-an-error-becomes-a-response)) |
| Redirects go only to this site | On, `redirect()` and `back()` | `redirect.away(url)` for a target you chose ([Responses](responses.md)) |
| A social login callback must bring back the state its browser's session holds, once; the token exchange sends PKCE's verifier (every provider that documents PKCE: all but Facebook, LinkedIn and Bitbucket) and the callback URL the sign-in started with; an OpenID Connect ID token must name the issuer, this client and the sign-in's nonce; the callback URL must be on the site; each provider answer is at most 1 MB | On | `stateless()` drops the state, PKCE and the nonce, for routes without a session ([Social login](socialite.md)) |
| Files from a disk are sent with `nosniff`, and a page, SVG or XML file in a sandbox | On | None ([File storage](storage.md)) |
| Dotfiles are not served from `public/` or `route.static()`, except under `.well-known/` | On | A route of your own ([Routing](routing.md#registering-routes)) |
| Paths given to a disk never leave its root, and Windows device names are refused on every system | On | None |
| `image()` takes raster images only, never SVG | On | `.image({ svg: true })` ([File uploads](uploads.md)) |
| A stored job is at most 16 MB | On | None: pass ids ([Queues](queues.md)) |
| A workflow's resume and webhook URLs resume only the run that made them | On | `{ run: null }` ([Workflows](workflows.md#resume-urls)) |
| Commands that delete data ask for confirmation in production | On | `--force` ([Console commands](console.md)) |
| The WebSocket server accepts browsers only from `APP_URL`'s host, messages up to 10,000 bytes, and a limited number of channels per connection | On | `allowedOrigins`, `maxMessageSize` and the other limits of the application in `config/reverb.ts` ([The WebSocket server](websockets.md)) |

Some protections are not on by default, because they would get in the way of what most applications do. Turn them on where they apply:

- **URLs your users give you.** `http.get()` calls any address, follows redirects anywhere and reads any size of answer. For a webhook URL, an avatar URL or a page to preview, use `http.safe()`, which refuses private and cloud metadata addresses, checks every redirect and limits the answer ([HTTP client](http-client.md#urls-your-users-give-you)).
- **Rate limits.** Add `throttle()` to sign-in, password-reset and other routes that a script could try many times ([Rate limiting](rate-limiting.md)). The WebSocket server's rate limit is off until you turn it on.
- **A server-side session.** A new application keeps sessions in the database (`SESSION_DRIVER=database`), so signing out ends the session wherever its cookie was copied. With the `cookie` driver the whole session lives in the cookie: a copy keeps working after sign-out until it expires ([Session](session.md)).

## What the application must do

The framework cannot know these:

- Keep `APP_KEY` secret, different in each environment, and never shared between two applications. Everything encrypted or signed (cookies, sessions, signed URLs, encrypted columns) depends on it ([Encryption](encryption.md)).
- Check a column name that comes from a request against a list before giving it to `orderBy`, `select`, `groupBy` or `where`. Names are always quoted, so they cannot inject SQL, but any column of the table could be sorted on ([Query builder](queries.md)).
- Validate values from a JSON body to the column's type before they reach `where`.
- Authorize what a job, a workflow or a resume URL acts on: a stored job or a URL is input like any other. A resume URL can be requested again while its run waits, so give it `expires` when it goes by mail. Values set with `context.set()` travel with a job readable and unsigned; anything access depends on goes in `context.setHidden()` ([Queues](queues.md)).
- Keep the Redis server, the queue's store and the database reachable only by the application's own processes.

## Areas and their tests

Each area below parses what a client sends, decides who may do what, or keeps a secret. A change to one of them gets a second reviewer and tests for the ways it can fail. Fuzz tests feed the hand-written parsers random hostile input on every run; `FUZZ_RUNS=5000 pnpm test` runs more, and a failure prints the seed that repeats it (`FUZZ_SEED`).

| Area | Code | Tests |
| --- | --- | --- |
| Router and paths | `src/routing/`, `src/http/kernel.ts` | `tests/routing/`, `tests/routing/fuzz.test.ts` |
| Request bodies and limits | `src/http/request.ts`, `form.ts` | `tests/http/`, `tests/http/fuzz.test.ts` |
| Multipart uploads | `src/http/multipart.ts`, `uploads.ts` | `tests/integration/uploads.test.ts`, `tests/http/fuzz.test.ts` |
| Cookies | `src/http/cookies.ts` | `tests/http/cookies.test.ts`, `tests/integration/session.test.ts`, `tests/http/fuzz.test.ts` |
| Sessions | `src/session/` | `tests/integration/session.test.ts`, `tests/auth/auth.test.ts`, the session driver conformance suite |
| CSRF | `src/http/csrf.ts` | `tests/integration/protection.test.ts` |
| Authentication and authorization | `src/auth/`, `src/validation/input.ts` | `tests/auth/` |
| Signed URLs and redirects | `src/http/signature.ts`, `response.ts` | `tests/http/`, `tests/auth/` |
| Encryption | `src/crypt/` | `tests/crypt/` |
| Password hashing | `src/hash/` | `tests/hash/` |
| Social login | `src/socialite/` | `tests/socialite/`, against a local OpenID Connect provider |
| SQL generation and database TLS | `src/db/` | `tests/db/`, `tests/db/tls.test.ts`, the query builder conformance suite on SQLite, PostgreSQL and MySQL |
| HTML output | `src/view/html.ts`, `reader.ts`, `javascript.ts`, `head.ts` | `tests/view/`, `tests/view/fuzz.test.ts` |
| Mail headers | `src/mail/` | `tests/mail/` |
| Storage paths and MIME types | `src/storage/` | `tests/storage/`, `tests/storage/mime.test.ts`, `tests/storage/fuzz.test.ts` |
| `.env` files | `src/env/` | `tests/env/`, `tests/env/fuzz.test.ts` |
| Cron expressions | `src/schedule/cron.ts` | `tests/schedule/`, `tests/schedule/fuzz.test.ts` |
| Queue payloads | `src/queue/`, `src/support/data.ts` | `tests/queue/` |
| HTTP client | `src/http-client/` | `tests/http-client/` |
| WebSocket server | `src/reverb/` | `tests/reverb/`, `tests/reverb/fuzz.test.ts` |
| Broadcasting authorization | `src/broadcast/` | `tests/broadcast/` |
| Workflow resume URLs | `src/workflow/` | `tests/workflow/` |

## Releases

Packages are published from a GitHub Actions workflow in a protected environment, with npm's trusted publishing: no npm token exists to steal, and every package carries a provenance statement that ties it to the commit and the workflow that built it. Publishing is staged: nothing can be installed until the owner approves the release on npmjs.com. `npm view mimarjs dist.attestations` shows the provenance of a version.

## Dependencies

Mimar has two runtime dependencies, busboy and @clack/prompts. The drivers' libraries (pg, mysql2, redis, nodemailer, ws, kysely, vite) are optional peers, installed only by the applications that use them. On every pull request and on `main`, CI resolves all of them at the versions the framework allows and runs `npm audit` against that tree; an advisory of moderate severity or higher fails the build. The framework's own development tools are not part of it, since an application never installs them.
