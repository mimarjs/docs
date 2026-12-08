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

Register route files in `bootstrap/app.ts`: `routing.web(web)` for browser routes, `routing.api(api)` for stateless routes under `/api` (errors there are always JSON), `routing.routes(file)` for routes with no middleware group (webhooks).

## Paths

| Pattern | Matches | The handler gets |
| --- | --- | --- |
| `/posts/{post}` | `/posts/42` | `{ post: string }` |
| `/posts/{post}/comments/{comment?}` | with or without the last segment | `{ post: string; comment?: string }` |
| `/files/{path...}` | the rest of the path | `{ path: string }` |

Static segments win over parameters, and parameters over the rest of the path, whatever the order you register them in. Two routes that answer the same request are a startup error that names both.

Constrain a parameter with `.where('post', where.number)`; other constraints are `where.uuid`, `where.ulid`, `where.in('a', 'b')` and `where.matches(/…/)`. A parameter that fails its constraint means the route does not match.

`request.path` is the path the router matched: repeated slashes are collapsed and percent-encoded letters, digits and `-._~` are decoded, so `//admin//users` and `/%61dmin/users` both read `/admin/users`. Once a route has matched, it is that route's path: a segment matched through another escape reads as the route writes it (`/a%2Bb/x` reads `/a+b/x` for the route `/a+b/x`), and a POST to `/admin/` that runs the route `/admin` reads `/admin`. Parameters keep the spelling they were sent with; `request.params` has them decoded. Global middleware runs before routing, so there `request.path` has only the first of these changes. `request.url` keeps the path as sent. A GET or HEAD with a trailing slash is answered 308 with the same path without it, always a path on your site.

Parameters arrive decoded: `/files/..%2Fsecret` gives `{name}` the value `../secret`. Never join a parameter to a folder yourself; use `route.static()` or a [storage disk](storage.md), which keep a path inside their root.

## Registering routes

<!-- snippet -->
```ts
route.get(path, handler)    route.post    route.put    route.patch    route.delete    route.options
route.match(['GET', 'POST'], path, handler)
route.resource('/photos', photos)          // index, create, store, show, edit, update, destroy
route.singleton('/profile', profile)       // show, create, store, edit, update, destroy without a parameter
route.group({ prefix: '/admin', middleware: [onlyAdmins] }, (route) => { … })
route.redirect('/old', '/new', 301)
route.static('/downloads', '/srv/downloads')
route.mount('/auth', webStandardHandler)   // a (request: Request) => Response handler, such as a Hono app
route.fallback(notFound)
```

Each registration returns the route for per-route settings: `.middleware(…)`, `.without(factory)`, `.where(…)`, `.limits({ body: '10mb' })`, `.timeout('5 minutes' | false)`.

`route.static()` and the `public/` folder serve files as they are, but never a dotfile: a path with a segment that starts with `.` (`/.env`, `/.git/config`, `/css/.cache`) is 404, whatever its spelling (`/%2eenv`). `.well-known/` is the exception, for files such as `/.well-known/security.txt`. To serve a dotfile on purpose, give it a route of its own that returns `file(path)`.

`resource` registers whichever of the seven actions the object exports. The parameter is the last segment without its trailing `s`, in snake case (`photos` → `{photo}`, `blog-posts` → `{blog_post}`), or `{ parameter: 'name' }`. `npx mimar make:handler photos --resource` writes the seven handlers and prints the line to add ([Console commands](console.md#generators)).

## Links come from handlers, not names

Routes have no names. A link is made from the handler itself, so renaming a handler or a parameter breaks the build, not a page:

<!-- snippet -->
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

A model passed as a parameter gives its `id`. `route()` refuses a parameter that is empty, `.` or `..` (for `{path...}`, any segment that is) with `E_INVALID_ROUTE_PARAMETER`, so a value cannot change which path a link points at. `url.to()` makes http and https URLs on your site only: a URL on another site (`//evil.com`, another host or scheme), or of another kind (`blob:`, `javascript:`), is refused with `E_EXTERNAL_URL`, so a path taken from input cannot become a link elsewhere. `npx mimar route:list` shows every route.

## Safety limits

| Limit | Default | Over it |
| --- | --- | --- |
| Body size | `2mb` | 413 |
| JSON nesting | 32 levels | 400 |
| Route timeout | `30s` | 503; the request's signal aborts |

A mounted handler (`route.mount()`) keeps to its route's limits too: its request's body stream fails past the body limit, and the answer is then 413 whatever the handler made of it; a body whose `Content-Length` is over the limit is refused before the handler runs. Give a mount that takes large bodies a larger limit: `route.mount('/files', tus).limits({ body: '1gb' }).timeout('1 hour')`.

The timeout runs from the route's first middleware until its handler answers, so a body that arrives slowly counts against it wherever it is read: by `csrf()`, by the checks before the handler, or by the handler. A form body that `spoofMethod()` reads before routing gets the longest timeout of the routes at its path (none if one of them has `.timeout(false)`, and the default `30s` at a path without routes for POST, PUT, PATCH or DELETE).

## Coming from Laravel

`Route::get('/posts/{post}', [PostController::class, 'show'])->name('posts.show')` becomes `route.get('/posts/{post}', posts.show)`, and `route('posts.show', $post)` becomes `route(posts.show, { post })`.
