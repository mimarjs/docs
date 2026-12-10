# Routing

A route file maps paths to handlers. A handler is a function that takes the request and returns a response; the router checks, at compile time, that each path supplies the parameters its handler needs.

```ts
import { type HttpRequest, json } from 'mimarjs/http'
import type { Router } from 'mimarjs/routing'

export function index(_request: HttpRequest) {
    return json({ posts: [] })
}

export function show(request: HttpRequest<{ post: string }>) {
    return json({ id: request.paramInt('post') })
}

export default (route: Router) => {
    route.get('/posts', index)
    route.get('/posts/{post}', show)
}
```

A route file exports a function of the router, a `RouteFile`. Register route files in `bootstrap/app.ts`, in `.withRouting((routing) => …)`; a provider reaches the same object as `app.routing()`:

| Call | Registers |
| --- | --- |
| `routing.web(file)` | Browser routes, in the `web` middleware group (cookies, session, CSRF) |
| `routing.api(file, { prefix })` | Stateless routes under `/api`, or under `prefix`, in the `api` group; errors there are always JSON |
| `routing.routes(file)` | Routes with no middleware group and no prefix, such as webhooks |
| `routing.channels(file)` | Who may subscribe to private and presence channels ([Broadcasting](broadcasting.md)) |
| `routing.health(path, checks?)` | The health route, answered before any middleware ([Health checks](health.md)) |
| `routing.assets(directory)` | From a provider: built files served under `/vendor/<provider name>/` ([Packages](packages.md#frontend-files)) |

## Paths

| Pattern | Matches | The handler gets |
| --- | --- | --- |
| `/posts/{post}` | `/posts/42` | `{ post: string }` |
| `/posts/{post}/comments/{comment?}` | with or without the last segment | `{ post: string; comment?: string }` |
| `/files/{path...}` | the rest of the path | `{ path: string }` |

Static segments win over parameters, and parameters over the rest of the path, whatever the order you register them in. Two routes that answer the same request are a startup error that names both.

Constrain a parameter with `.where('post', where.number)`; other constraints are `where.uuid`, `where.ulid`, `where.in('a', 'b')` and `where.matches(/…/)`. A parameter that fails its constraint means the route does not match.

A constraint is an object with a `name` and a `test(value)` function (the `Constraint` type), so you can write your own:

<!-- setup
import { where, type Router } from 'mimarjs/routing'
import * as posts from 'app/http/handlers/posts'
declare const route: Router
-->
```ts
route.get('/posts/{post}', posts.show).where('post', where.number)
route.get('/archive/{year}', posts.index).where('year', { name: 'year', test: (value) => /^\d{4}$/.test(value) })
```

`PathParams<'/posts/{post}'>` is the type a path supplies, `{ post: string }`, for a handler that is not written next to its route: `HttpRequest<PathParams<'/posts/{post}'>>`. `parsePath(path)` checks a path's syntax and returns its segments (`Segment`: a static piece, a parameter, optional or not, or a rest), `normalizePath(path)` turns `posts/` into `/posts`, and `joinPaths(prefix, path)` joins a group's prefix to a path. They are for code that reads route paths, such as a package that adds its own routes.

`request.path` is the path the router matched: repeated slashes are collapsed and percent-encoded letters, digits and `-._~` are decoded, so `//admin//users` and `/%61dmin/users` both read `/admin/users`. Once a route has matched, it is that route's path: a segment matched through another escape reads as the route writes it (`/a%2Bb/x` reads `/a+b/x` for the route `/a+b/x`), and a POST to `/admin/` that runs the route `/admin` reads `/admin`. Parameters keep the spelling they were sent with; `request.params` has them decoded. Global middleware runs before routing, so there `request.path` has only the first of these changes. `request.url` keeps the path as sent. A GET or HEAD with a trailing slash is answered 308 with the same path without it, always a path on your site.

Parameters arrive decoded: `/files/..%2Fsecret` gives `{name}` the value `../secret`. Never join a parameter to a folder yourself; use `route.static()` or a [storage disk](storage.md), which keep a path inside their root.

## Registering routes

<!-- setup
import type { Handler, Middleware } from 'mimarjs/http'
import type { Router } from 'mimarjs/routing'
import * as photos from 'app/http/handlers/photos'
import * as posts from 'app/http/handlers/posts'
declare const route: Router
declare const contact: Handler
declare const profile: { show: Handler; edit: Handler; update: Handler }
declare const onlyAdmins: Middleware
declare const webStandardHandler: (request: Request) => Response
declare const notFound: Handler
-->
```ts
route.get('/posts', posts.index)           // also route.post, route.put, route.patch, route.delete and route.options
route.match(['GET', 'POST'], '/contact', contact)
route.any('/ping', contact)                // every method
route.resource('/photos', photos)          // index, create, store, show, edit, update, destroy
route.singleton('/profile', profile)       // show, create, store, edit, update, destroy without a parameter
route.group({ prefix: '/admin', middleware: [onlyAdmins] }, (route) => {
    route.get('/posts', posts.index)       // /admin/posts
})
route.redirect('/old', '/new', 301)
route.static('/downloads', '/srv/downloads', { maxAge: 3600, immutable: true })
route.mount('/auth', webStandardHandler)   // a (request: Request) => Response handler, such as a Hono app
route.fallback(notFound)
```

Each registration returns the route for per-route settings: `.middleware(…)`, `.without(factory)`, `.where(…)`, `.limits({ body: '10mb' })`, `.timeout('5 minutes' | false)` and `.head({ … })` for the page's [head tags](views.md#head-tags).

A group takes the same settings for all its routes. Every key is optional:

<!-- setup
import { where, type Router } from 'mimarjs/routing'
import * as posts from 'app/http/handlers/posts'
import { requireApiKey } from 'app/http/middleware/require-api-key'
import { apiToken } from 'app/http/middleware/api-token'
declare const route: Router
-->
```ts
route.group(
    {
        prefix: '/admin',                      // put in front of every path
        middleware: [apiToken()],              // run for every route in the group
        without: [requireApiKey],              // middleware factories to leave out
        where: { post: where.number },         // a constraint for every parameter of that name
        limits: { body: '10mb' },              // see Safety limits below
        timeout: '1 minute',                   // or false for none
    },
    (route) => {
        route.get('/posts/{post}', posts.show)
    },
)
```

The seven actions of `resource` and the six of `singleton` are typed by `ResourceHandlers` and `SingletonHandlers`: each is optional, and `show`, `edit`, `update` and `destroy` of a resource receive its parameter.

`route.static()` sends `Cache-Control: public, max-age=3600` (`maxAge` is in seconds; `immutable: true` adds `immutable`). It and the `public/` folder serve files as they are, but never a dotfile: a path with a segment that starts with `.` (`/.env`, `/.git/config`, `/css/.cache`) is 404, whatever its spelling (`/%2eenv`). `.well-known/` is the exception, for files such as `/.well-known/security.txt`. To serve a dotfile on purpose, give it a route of its own that returns `file(path)`.

`resource` registers whichever of the seven actions the object exports. The parameter is the last segment without its trailing `s`, in snake case (`photos` → `{photo}`, `blog-posts` → `{blog_post}`), or `{ parameter: 'name' }`. `npx mimar make:handler photos --resource` writes the seven handlers and prints the line to add ([Console commands](console.md#generators)).

## Links come from handlers, not names

Routes have no names. A link is made from the handler itself, so renaming a handler or a parameter breaks the build, not a page:

<!-- setup
import * as downloads from 'app/http/handlers/downloads'
import * as posts from 'app/http/handlers/posts'
import * as unsubscribe from 'app/http/handlers/unsubscribe'
import { Post } from 'app/models/post'
declare const post: Post
-->
```ts
import { redirectRoute, route, signedRoute, temporarySignedRoute, url } from 'mimarjs/routing'

route(posts.show, { post: 42 })                  // '/posts/42'
route(posts.index, {}, { page: 2 })              // '/posts?page=2'
redirectRoute(posts.show, { post })              // 303 after a POST, 302 after a GET
url.route(posts.show, { post: 42 })              // absolute: 'https://example.com/posts/42'
url.to('/pricing')                               // absolute: 'https://example.com/pricing'
signedRoute(unsubscribe.show, { user: 7 })       // checked with validateSignature() or request.hasValidSignature()
temporarySignedRoute(downloads.show, '30 minutes', { file: 'report.pdf' })
```

A parameter takes a string or a number, or a model, which is a `RouteKey`: it gives its `id`, or the column its class names in `static routeKey` (`slug` for a post that is found by its slug). The arguments after the handler (`RouteArgs`) are required when the path has parameters, and typed by them. `route()` refuses a parameter that is empty, `.` or `..` (for `{path...}`, any segment that is) with `E_INVALID_ROUTE_PARAMETER`, so a value cannot change which path a link points at. `url.to()` makes http and https URLs on your site only: a URL on another site (`//evil.com`, another host or scheme), or of another kind (`blob:`, `javascript:`), is refused with `E_EXTERNAL_URL`, so a path taken from input cannot become a link elsewhere. `npx mimar route:list` shows every route.

### Signed links

`signedRoute()` and `temporarySignedRoute()` add a `signature` to the link, made with your application key, so a link that was sent in an email (an unsubscribe link) cannot be changed to point at someone else's account. Add `validateSignature()` to the route, or ask `request.hasValidSignature()` in the handler. A link that fails the check is answered 403, "Invalid signature." (`InvalidSignatureError`, `E_INVALID_SIGNATURE`): the signature is missing, wrong or past its `expires`. The signature covers the path and the query, not the host, and links signed before an `APP_KEY` rotation still pass.

To sign a URL you built yourself, use `signUrl(url, expires?)` and check it with `verifySignedUrl(url)`:

<!-- setup
import { now } from 'mimarjs'
-->
```ts
import { signUrl, verifySignedUrl } from 'mimarjs/http'

const link = signUrl(new URL('https://example.com/invite?team=7'), now().add({ hours: 24 }))
verifySignedUrl(link)   // true, until the day is over or the path or query changes
```

## Safety limits

| Limit | Default | Over it |
| --- | --- | --- |
| Body size | `2mb` | 413 |
| JSON nesting | 32 levels | 400 |
| Route timeout | `30s` | 503; the request's signal aborts |

A mounted handler (`route.mount()`) keeps to its route's limits too: its request's body stream fails past the body limit, and the answer is then 413 whatever the handler made of it; a body whose `Content-Length` is over the limit is refused before the handler runs. Give a mount that takes large bodies a larger limit: `route.mount('/files', tus).limits({ body: '1gb' }).timeout('1 hour')`.

The timeout runs from the route's first middleware until its handler answers, so a body that arrives slowly counts against it wherever it is read: by `csrf()`, by the checks before the handler, or by the handler. A form body that `spoofMethod()` reads before routing gets the longest timeout of the routes at its path (none if one of them has `.timeout(false)`, and the default `30s` at a path without routes for POST, PUT, PATCH or DELETE).

## Watching requests

Every request is traced on the diagnostics channel `mimar:http.request`, which `httpRequestChannel` is, except the health route, which a load balancer asks every few seconds. Each event has the `request`; when a request ends, `result` is its response, and a request that fails publishes `error`. Use it to time requests or send them to a tracing tool:

```ts
import { type HttpResponse, httpRequestChannel } from 'mimarjs/http'

httpRequestChannel.subscribe({
    asyncEnd: (event) => console.log(event.request.method, event.request.path, (event.result as HttpResponse).statusCode),
    error: (event) => console.error('failed', event.request.path, event.error),
})
```

## Reference

From `mimarjs/routing`:

| Name | What it does |
| --- | --- |
| `Routing` | What `.withRouting()` and `app.routing()` give: `web`, `api`, `routes`, `channels`, `health` and `assets`, as in the table at the top. The framework makes it; its `collect()` runs the route files. |
| `RouterRecorder` | The `Router` that records one route file's routes as `RouteDefinition`s. For a test or a tool that reads a route file without starting an application: `new RouterRecorder('web')`, then `.definitions`. |
| `RouteTable` | The routes compiled for matching, in the application's container. It answers `match()`, and `list()` for `route:list`, `linkable()` for `mimar types` and `routeOf(handler)` for `route()`; `problems()` lists conflicting routes. For the framework and tools. |
| `describeHandlers(table)` | The handlers a table knows, written as text for an error message, so that a mistyped handler can be found |
| `VendorAssets` | Serves the files packages bring, for one application: `serve(request, path)` answers a GET for `/vendor/<name>/<file>`, `url(name, file)` makes the link `vendorAsset()` returns. The framework makes it. |
| `parsePath(path)` | Checks a route path and gives its `Segment`s; throws `E_INVALID_ROUTE_PATH` for a path that cannot be routed |
| `normalizePath(path)` | `posts/` and `/posts/` become `/posts`; repeated slashes collapse |
| `joinPaths(prefix, path)` | A group's prefix and a path, as one path |

| Type | Describes |
| --- | --- |
| `RouteFile` | A route file: `(route: Router) => void` |
| `RoutingOptions` | What `new Routing()` takes: `provider`, a function that names the provider whose `register()` is running |
| `AssetFolder` | A folder `assets()` was given: its `directory` and the `provider` that gave it (null for the application) |
| `GroupOptions` | What `route.group()` takes: `prefix`, `middleware`, `without`, `where`, `limits`, `timeout` |
| `Constraint` | A `name` and a `test(value)` function: what `where.number` and the others are, and what `.where()` takes |
| `ResourceHandlers`, `SingletonHandlers` | The actions a resource and a singleton take, each optional |
| `RouteDefinition` | One recorded route: methods, path, handler, middleware, constraints, limits, timeout, group and where it was registered |
| `RouteListing` | One row of `route:list`: methods, path, handler, middleware, group and source |
| `PathParams`, `Segment` | The parameters a path supplies, as a type; one piece of a parsed path |
| `RouteArgs`, `RouteKey` | The arguments `route()` takes after the handler; what a path parameter accepts (a string, a number or a model) |
| `VendorAssetsOptions` | What `new VendorAssets()` takes: the `folders` of each provider, the `publicDirectory`, the `assetUrl` and whether to `watch` files |

From `mimarjs/http`:

| Name | What it does |
| --- | --- |
| `signUrl(url, expires?)`, `verifySignedUrl(url)` | Sign a URL and check one; see [Signed links](#signed-links) |
| `InvalidSignatureError` | The 403 for a URL whose signature is missing, wrong or expired |
| `defaultLimits`, `defaultTimeout` | The limits and the timeout a route has unless it says otherwise: [Safety limits](#safety-limits) |
| `httpRequestChannel` | The diagnostics channel of [Watching requests](#watching-requests) |
| `HttpKernel` | Turns a request into a response: the middleware stacks, the router, errors, the `public/` folder and the health route. `kernel.fetch(request)` takes a web `Request` (what `app.fetch` and the test client use), `kernel.listener` is a Node request listener, and `inFlight` and `drain()` serve a graceful shutdown. The framework builds it. |
| `HttpServer` | Listens on a port with a kernel: `listen()` resolves with the address, `stop()` stops accepting connections and waits for requests in flight. `npx mimar serve` and `mimar dev` use it. |

| Type | Describes |
| --- | --- |
| `Handler`, `Method` | A handler, `(request) => response` and the HTTP methods a route takes |
| `Limits` | The safety limits of a route: `body`, `uploads`, `fields`, `files`, `jsonDepth` |
| `ResolvedRoute` | A route as the router resolved it for a request, `request.route`: methods, path, handler, middleware, limits, timeout, group, kind and source |
| `MatchResult`, `RouteMatcher` | What a router answers a request with (`found`, `method-not-allowed` or `not-found`), and the router as the kernel sees it: for a package that brings its own router |
| `KernelOptions` | What `new HttpKernel()` takes: the application, matcher, middleware stacks, error handling, trusted proxies, `APP_URL`, health route, public folder and log |
| `IncomingRequest` | The request as the kernel receives it from a server or `app.fetch`: method, target, headers, remote address, body, and an abort signal |
| `ErrorHandling` | How the kernel renders and reports errors: the application's renderers and pages, `report()` and `debug` |
| `HealthCheck` | A check of the [health route](health.md): a `name`, a `timeout` and `run(signal)` |
| `ServerOptions` | What `new HttpServer()` takes: `host`, `port`, `shutdownTimeoutMs` and the header and request timeouts |

## Coming from Laravel

`Route::get('/posts/{post}', [PostController::class, 'show'])->name('posts.show')` becomes `route.get('/posts/{post}', posts.show)`, and `route('posts.show', $post)` becomes `route(posts.show, { post })`.
