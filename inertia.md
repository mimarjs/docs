# Inertia

Inertia builds pages from React components while routing, handlers, validation and authentication stay on the server. A handler returns `inertia.render('Posts/Show', { post })` instead of HTML. The first visit gets an HTML page that carries the component's name and props. After that, the Inertia client makes the visits itself and gets the next page's props as JSON. The browser never reloads the document, and there is no API to write.

Mimar speaks the Inertia protocol to the official client adapters. The guide uses React; Vue and Svelte read the same responses, and the [Vue and Svelte starter kits](starter-kits.md#the-vue-and-svelte-starter-kits) set them up.

## Setting up

Install the client and Vite's React plugin:

```sh
npm install @inertiajs/react react react-dom
npm install --save-dev @vitejs/plugin-react
```

Add `react()` to `vite.config.ts` and make the client's entry point the input (see [Asset bundling](vite.md)):

```ts
import react from '@vitejs/plugin-react'
import laravel from 'laravel-vite-plugin'
import mimar from 'mimarjs/vite'
import { defineConfig } from 'vite'

export default defineConfig({
    plugins: [laravel({ input: ['resources/css/app.css', 'resources/js/app.tsx'] }), mimar(), react()],
})
```

`resources/js/app.tsx` starts the client and finds pages in `resources/js/pages`:

```tsx
import { createInertiaApp } from '@inertiajs/react'
import type { ComponentType } from 'react'
import { createRoot } from 'react-dom/client'

const pages = import.meta.glob<{ default: ComponentType }>('./pages/**/*.tsx', { eager: true })

createInertiaApp({
    resolve: (name) => pages[`./pages/${name}.tsx`]!,
    setup({ el, App, props }) {
        createRoot(el).render(<App {...props} />)
    },
})
```

The middleware turns rendered pages into responses. Write it in `app/http/middleware/handle-inertia-requests.ts`, with the props every page shares:

```ts
import { auth } from 'mimarjs/auth'
import { inertia } from 'mimarjs/inertia'

export const HandleInertiaRequests = inertia.middleware({
    share: () => ({
        auth: { user: auth.user() },
    }),
})

declare module 'mimarjs' {
    interface Register {
        inertia: typeof HandleInertiaRequests
    }
}
```

The `Register` entry gives every page the type of the shared props (see [Typed pages](#typed-pages)). Then append it to the `web` stack in `bootstrap/app.ts`:

```ts
import { Application } from 'mimarjs'
import { HandleInertiaRequests } from 'app/http/middleware/handle-inertia-requests'

export const app = Application.configure({ basePath: import.meta.dirname })
    .withMiddleware((middleware) => {
        middleware.web.append(HandleInertiaRequests)
    })
    .create()
```

## Rendering a page

A handler renders a page component with its props:

```ts
import type { HttpRequest } from 'mimarjs/http'
import { inertia } from 'mimarjs/inertia'
import { Post } from 'app/models/post'

export async function show(request: HttpRequest<{ post: string }>) {
    const post = await Post.fromRoute(request, 'post')
    return inertia.render('Posts/Show', { post })
}
```

The component is `resources/js/pages/Posts/Show.tsx`. It receives the props as they go over the wire: models as their columns, instants as ISO strings. Their type comes from the handler (see [Typed pages](#typed-pages)), and links come from the generated routes (see [Links in the browser](#links-in-the-browser)):

```tsx
import { Head, Link } from '@inertiajs/react'
import { routes } from 'app/generated/routes'
import type { show } from 'app/http/handlers/articles'
import type { PageProps } from 'mimarjs/client'

export default function Show({ post }: PageProps<typeof show>) {
    return (
        <article>
            <Head title={post.title} />
            <h1>{post.title}</h1>
            <p>{post.body}</p>
            <Link href={routes.posts.index()}>All posts</Link>
        </article>
    )
}
```

In the local and testing environments, `render()` checks that the component's file exists. A typo fails at once, with the closest names: `The page component Posts/Shwo does not exist … Did you mean Posts/Show?`.

What `render()` returns is a response. `.status(201)`, `.header()`, `.cookie()` and `.with()` work on it, and it stays a page.

The first visit gets the root view: an HTML document whose body holds the page object, `<script data-page="app" type="application/json">…</script><div id="app"></div>`. The JSON in it is escaped so that no prop can end the script. The client mounts on `#app`. Every later visit from the client sends `X-Inertia: true` and gets the page object as JSON.

## Shared props

`share` returns the props every page gets, such as the signed-in user. It runs after the handler, once per page, and may be async. A page's own prop of the same name wins. Validation errors are always shared, as `errors`.

A package adds props from its provider's `boot` with `inertia.share(() => ({ … }))`. The middleware's own `share` comes after it and wins.

A top-level prop name with dots is placed inside the nested props: `'auth.user.can': { edit: true }` puts `can` inside the shared `auth.user`.

## Props

Each prop is a value, or a function that runs only when the response includes the prop. These wrappers change when a prop is sent:

| Prop | Sent |
| --- | --- |
| A value or function | With every response that includes it |
| `inertia.optional(fn)` | Only when a partial reload asks for it |
| `inertia.always(value)` | Always, even on a partial reload that names other props |
| `inertia.defer(fn, { group, rescue })` | Right after the page shows, in one request per group |
| `inertia.merge(value, { at, matchOn })`, `inertia.prepend(…)` | Added to the end (or the start) of what the client has, on a reload |
| `inertia.deepMerge(value, { matchOn })` | Merged deeply into what the client has |
| `inertia.once(fn, { key, ttl, fresh })` | Once; the client remembers it and does not ask again |
| `inertia.scroll(paginator, { wrapper, matchOn })` | A page of an `<InfiniteScroll>` list |
| `inertia.live(value).on(event, payload)` | With every response that includes it; the page reloads it when the event is broadcast |

They combine: `inertia.defer(fn).merge()`, `inertia.optional(fn).once()`, `inertia.scroll(fn).defer()`. A live prop does not combine with the others.

### Partial reloads

`router.reload({ only: ['users'] })` asks for some props again and keeps the rest. Only the named props are evaluated, so a slow function that is not asked for never runs. `except: ['users']` asks for all but those. A path reaches into a prop: `only: ['auth.user']`. A function's result is sent whole once it runs.

### Deferred props

A deferred prop is left out of the first response. The client asks for it right after the page shows, so a slow query does not hold the page up:

```ts
import type { HttpRequest } from 'mimarjs/http'
import { inertia } from 'mimarjs/inertia'
import { Post } from 'app/models/post'

export async function dashboard(_request: HttpRequest) {
    return inertia.render('Dashboard', {
        latest: await Post.query().latest().limit(5).get(),
        popular: inertia.defer(() => Post.query().limit(10).get()),
        drafts: inertia.defer(() => Post.query().whereNull('publishedAt').get(), { group: 'drafts' }),
    })
}
```

Props in the same group come in one request; each group is its own request. The page shows a fallback until they arrive:

<!-- setup
import { Deferred } from '@inertiajs/react'
declare function PopularPosts(): null
export const page = (
/* sample */
)
-->
```tsx
<Deferred data="popular" fallback={<p>Loading…</p>}>
    <PopularPosts />
</Deferred>
```

With `{ rescue: true }`, a deferred prop that fails is reported and left out, and `<Deferred rescue>` shows its error state. Without it the whole request fails.

### Merging props

A merge prop is added to what the client has on a partial reload, instead of replacing it: a "load more" list. `at` merges inside the prop, such as a paginator's `data`. `matchOn` names the key that identifies an item, so an item sent again replaces its older copy:

<!-- setup
import { inertia } from 'mimarjs/inertia'
import { Post as Message } from 'app/models/post'
export async function index() {
    return inertia.render('Messages', {
/* sample */
    })
}
-->
```ts
messages: inertia.merge(await Message.query().latest().paginate(50), { at: 'data', matchOn: 'id' })
```

`router.reload({ reset: ['messages'] })` sends the prop whole, to replace the list.

### Infinite scroll

`inertia.scroll()` takes a paginator from `paginate()`, `simplePaginate()` or `cursorPaginate()`. Its rows are appended as the visitor scrolls down, and prepended when the page started further in and they scroll up:

<!-- setup
import { inertia } from 'mimarjs/inertia'
import { Post } from 'app/models/post'
export async function index() {
/* sample */
}
-->
```ts
return inertia.render('Posts/Index', { posts: inertia.scroll(await Post.query().latest().paginate(20)) })
```

<!-- setup
import { InfiniteScroll } from '@inertiajs/react'
declare const posts: { data: { id: number }[] }
declare function PostCard(props: { post: { id: number } }): null
export const page = (
/* sample */
)
-->
```tsx
<InfiniteScroll data="posts">
    {posts.data.map((post) => <PostCard key={post.id} post={post} />)}
</InfiniteScroll>
```

For a value that is not a paginator, give the page numbers yourself: `{ metadata: (value) => ({ pageName, previousPage, nextPage, currentPage }) }`.

### Once props

A once prop is sent the first time and remembered by the client, which tells the server what it has. Shared data that rarely changes, such as a list of plans, then costs one query per visit instead of one per page. `ttl` lets the client forget it: `inertia.once(loadPlans, { ttl: '1 day' })`. `fresh: true` sends it anyway.

### Live props

A live prop reloads when an event it listens for is [broadcast](broadcasting.md). An order's page shows the new status the moment the warehouse changes it, with no polling:

```ts
// app/events/order-status-changed.ts
import { privateChannel } from 'mimarjs/broadcast'
import { defineEvent } from 'mimarjs/events'

export const OrderStatusChanged = defineEvent<{ orderId: number }>('orders.status-changed', {
    broadcast: { on: ({ orderId }) => privateChannel(`orders.${orderId}`) },
})
```

```ts
import type { HttpRequest } from 'mimarjs/http'
import { inertia } from 'mimarjs/inertia'
import { OrderStatusChanged } from 'app/events/order-status-changed'
import { Order } from 'app/models/order'

export async function show(request: HttpRequest<{ order: string }>) {
    const order = await Order.findOrFail(request.param('order'))
    return inertia.render('Orders/Show', {
        trackingUrl: order.trackingUrl,
        status: inertia.live(() => order.status).on(OrderStatusChanged, { orderId: order.id }),
    })
}
```

Each time `OrderStatusChanged.dispatch({ orderId })` broadcasts for that order, every page showing it asks for `status` again with a partial reload. The rest of the page and its state stay as they are. The page needs nothing of its own: it reads `status` as any prop.

`.on(event, payload)` listens on the channels the event's `broadcast.on` gives for that payload, for the name the event goes out under: its `as`, or its name. Call `.on()` again to listen for more events. When the payload holds more than the channels need, name the channels instead: ``.on(OrderShipped, privateChannel(`orders.${order.id}`))``. A [message without an event](broadcasting.md#broadcasting-without-an-event) is heard by its name and channels: `.on('Released', channel('status'))`.

`.on()` refuses an event that is not broadcast, and a payload its `on` gives no channel for. A live prop that listens for nothing fails the response, saying so.

Build a live prop's channels from a loaded model, as `findOrFail` does above, not from a route parameter. When the payload still hands the event's `broadcast.on` a request value no channel name can hold, such as one with a space or a colon or one too long, the response is a 404, as for a missing record, and nothing is reported. With `APP_DEBUG` on, the 404's message names the channel and what is wrong with it, so a channel name the code itself spoils shows up while you develop. The event behind a live prop still sends its whole payload to every subscriber of its channel, unless `with` trims it.

The page subscribes through Echo, so a private channel needs a callback in `routes/channels.ts` that lets the user in. Inertia's client does the rest:

- Events that arrive together cause one request. `.throttle('5 seconds')` makes a prop wait at least that long between reloads.
- A tab in the background reloads when it is shown again.
- After a dropped connection comes back, every live prop reloads, so an event missed meanwhile leaves nothing stale.

Give the client Echo once, in `createInertiaApp()`. `npx mimar reverb:install` adds these lines, with `@inertiajs/vue3/echo` or `@inertiajs/svelte/echo` in a Vue or Svelte application:

```tsx
import { createInertiaApp } from '@inertiajs/react'
import { echo } from '@inertiajs/react/echo'

void createInertiaApp({
    live: echo(),
    // …
})
```

`echo({ throttle, pauseWhenHidden })` sets the wait between reloads for every prop (in milliseconds) and whether a hidden tab waits. The page object lists each live prop's channels and events under `liveProps`, as the [protocol](https://inertiajs.com/the-protocol) describes.

## Typed pages

`PageProps<typeof handler>` is the type of the props a page receives from that handler. The page imports the handler with `import type`, which leaves no server code in the bundle:

```tsx
import type { show } from 'app/http/handlers/articles'
import type { PageProps } from 'mimarjs/client'

export default function Show({ post, comments, auth }: PageProps<typeof show>) {
    // post.publishedAt: string | null   (a Temporal.Instant on the server)
    // post.user.password                (a type error: the column is hidden)
    // comments?: …                      (deferred: missing until it arrives)
    // auth.user                         (shared by the middleware)
}
```

Change a prop in the handler, and every page that reads it fails to type-check. The props are typed as the page receives them, after the [wire rules](responses.md#what-json-sends) have been through them:

| On the server | In the page |
| --- | --- |
| A Temporal value, a `bigint` | `string` |
| A `Uint8Array` | A base64 `string` |
| A vector column | `number[]` |
| A model row | Its columns and loaded relationships, without hidden columns and methods |
| A paginator | `data`, `currentPage`, `perPage`, `total`, `links` and the rest of its JSON |
| A `Map`, a `Set` | An object, an array |
| An object with `toJSON()` | What `toJSON()` returns |
| A function, `undefined` | Left out; a key that may be `undefined` is optional |
| A `Password` | `never`: it is refused on the wire |

A prop that is a function has the type of its result. `inertia.defer()` and `inertia.optional()` props are optional keys, since the first response does not have them; the other kinds have their value's type. A handler that also redirects is fine: only what it renders counts. A page that two handlers render takes the union, `PageProps<typeof create | typeof edit>`.

The shared props come from the middleware's `share`, once `Register` names the middleware (see [Setting up](#setting-up)). A page's own prop of the same name wins, and `errors` is always there. `SharedProps` alone types a layout that reads them with `usePage<SharedProps>()`. A dotted prop name (`'auth.user.can'`) reaches the page, but the type does not show it.

A Svelte page types its props the same way: `let { post }: PageProps<typeof show> = $props()`. Vue's compiler needs each prop's name when it compiles the page and cannot work them out of `PageProps`, so a Vue page names its props and types each from it: `type Props = PageProps<typeof show>`, then `defineProps<{ post: Props['post'] }>()`. `vue-tsc` and `svelte-check` check them against the handler as `tsc` checks a React page.

## Links in the browser

Server code links by handler: `route(posts.show, { post })`. Browser code cannot import handlers, so `mimar types` writes the links into `.mimar/routes.ts`, and the page imports them from `app/generated/routes`:

```tsx
import { Form, Link } from '@inertiajs/react'
import { routes } from 'app/generated/routes'

export function PostLinks({ post }: { post: { id: number; title: string } }) {
    return (
        <>
            <Link href={routes.posts.show({ post: post.id })}>{post.title}</Link>
            <Form action={routes.posts.store()}>
                <input name="title" />
                <button type="submit">Publish</button>
            </Form>
        </>
    )
}
```

A route called with its parameters gives `{ url, method }`, the pair `<Link>`, `<Form>` and `router.visit()` accept. It also has:

| | Is |
| --- | --- |
| `routes.posts.show.url({ post: 42 }, { tab: 'comments' })` | `'/posts/42?tab=comments'` |
| `routes.posts.show.method` | `'get'` |
| `routes.posts.show.path` | `'/posts/{post}'` |

The parameters are typed from the handler's request, as for `route()` on the server: a missing or misspelled one is a type error, and a model or an object with an `id` gives its id. Query values go in the second argument. The URL is built the same way as on the server.

A route's key is its handler's file in `app/http/handlers`, camelCased, then the export's name: `auth/register.ts` gives `routes.auth.register.store`, `password-reset.ts` gives `routes.passwordReset.create`. Only named exports of those files have links. `npx mimar types --verbose` lists the routes left out, such as an inline function. A handler on several routes links to the first.

The file is generated, so keep `.mimar/` out of git. The `mimar()` Vite plugin writes it when the development server starts, again when a handler, a route file or `bootstrap/` changes, and before every `vite build` (see [Asset bundling](vite.md#running-it-in-development)). Run `npx mimar types` before `tsc` elsewhere, as in CI:

```sh
npx mimar types && npx tsc --noEmit
```

`npx mimar types --check` writes nothing, and exits with 1 when the file is missing or out of date. Use it in CI if you commit the file.

`app/generated/routes` resolves through the application's `package.json`, which maps `./generated/*` to `./.mimar/*.ts` (see [Directory structure](structure.md#importing-your-own-files)).

## Forms

A form posts with `useForm` or `<Form>`. When validation fails, the request redirects back, even though the client made it with `fetch`: Inertia requests never get a 422. The page then has the errors, the first message of each field:

<!-- setup
import { useForm } from '@inertiajs/react'
export function Create() {
/* sample */
}
-->
```tsx
const form = useForm({ title: '' })
// form.post('/posts') … form.errors.title
```

`InputOf<typeof input>` types a form from its [validation input](validation.md): the fields the server accepts, as the browser sends them. Dates are strings, uploads are `File`s and a password is a string. Export the input from its handler file:

```tsx
import { useForm } from '@inertiajs/react'
import type { StorePost } from 'app/http/handlers/articles'
import { routes } from 'app/generated/routes'
import type { InputOf } from 'mimarjs/client'

const form = useForm<InputOf<typeof StorePost>>({ title: '', publishOn: '' })
form.submit(routes.posts.store())
```

`withAllErrors: true` in the middleware's options sends every message. A form with `errorBag: 'createPost'` gets its errors under that name. Errors flashed to a named bag arrive by bag.

After a PUT, PATCH or DELETE, a redirect must be a 303 so the client follows it with a GET. Mimar's redirects after any non-GET request are 303 already, and the middleware turns an explicit 302 into a 303. A handler that returns an empty response sends the client back where it came from. A redirect to a URL with a fragment (`/posts/1#comment-5`) is sent as a 409 with `X-Inertia-Redirect`, because the client cannot see a redirect's fragment.

## Flash data

`inertia.flash()` passes data to the next page the client shows, after a redirect too. The page has it as `page.flash` (`usePage().flash`), and only that page:

<!-- setup
import { redirect } from 'mimarjs/http'
import { inertia } from 'mimarjs/inertia'
import { Post } from 'app/models/post'
export async function publish(post: Post) {
/* sample */
}
-->
```ts
inertia.flash({ toast: 'Post published.' })
return redirect(`/posts/${post.slug}`)
```

## Another site, or a full page load

`inertia.location(url)` makes the browser go to `url` as a full page load: another site, or a page the client cannot show, such as a download. An Inertia visit gets a 409 with `X-Inertia-Location`; any other request gets an ordinary redirect.

## Asset versioning

Every page carries the asset version: by default the hash of Vite's build manifest, so it changes with every build. When a visit comes from a page built from older assets, the middleware answers 409 with `X-Inertia-Location`, and the client reloads the whole page to pick up the new build. The handler does not run, and flashed data is kept for the reload. `version` in the middleware's options sets it yourself: a string, a number or a function.

## History

`inertia.encryptHistory()` encrypts the page's entry in the browser history, so its props cannot be read after signing out. `INERTIA_ENCRYPT_HISTORY=true` encrypts every page, and `inertia.encryptHistory(false)` opts one out. `inertia.clearHistory()` clears the encrypted history on the next page; call it when signing out.

A redirect drops the URL's fragment. `inertia.preserveFragment()` keeps it on the page after the redirect.

## Error pages

With `errorPage: 'Error'` in the middleware's options, an error renders that component with `status` and `message`, at the error's status. This happens outside debug mode, for an Inertia visit or a browser's first visit. A server error's message is `Server Error`, never the error's own, as on the built-in error pages. An unknown URL renders it too, with the middleware's options but without its shared props. JSON requests, API routes and the application's own error renderers keep their responses (see [Error handling](errors.md)).

An expired page (419) on an Inertia visit goes back with `page.flash.message` set to `The page expired. Please try again.`

## The root view

The default root view holds the head tags, React's refresh preamble, `vite('resources/js/app.tsx')` and the page. `rootView` replaces it, for another entry point (Vue's `resources/js/app.ts`) or a layout of your own. `head` is the tags from [`head()`](views.md#head-tags), with a server-rendered page's own in place of the same ones, and `body` is the page:

```ts
import { inertia } from 'mimarjs/inertia'
import { html } from 'mimarjs/view'
import { vite } from 'mimarjs/vite'

export const HandleInertiaRequests = inertia.middleware({
    rootView: ({ head, body }) => html`<!doctype html>
<html lang="en">
    <head>
        <meta charset="utf-8">
        ${head}
        ${vite('resources/js/app.tsx')}
    </head>
    <body>${body}</body>
</html>`,
})
```

## Server-side rendering

With `INERTIA_SSR=true`, a first visit's page is rendered on the server. The HTML arrives with the page's markup, for search engines and link previews, and the page shows before its scripts load. React then hydrates that markup instead of rendering it again. The visits after it are unchanged.

The server entry, `resources/js/ssr.tsx`, is Inertia's `createServer()` around the page renderer:

```tsx
import { createInertiaApp } from '@inertiajs/react'
import createServer from '@inertiajs/react/server'
import type { ComponentType } from 'react'
import { renderToString } from 'react-dom/server'

const pages = import.meta.glob<{ default: ComponentType }>('./pages/**/*.tsx', { eager: true })

export default createServer((page) =>
    createInertiaApp({
        page,
        render: renderToString,
        resolve: (name) => pages[`./pages/${name}.tsx`]!,
        setup: ({ App, props }) => <App {...props} />,
    }),
)
```

`createServer()` would start a separate render server. The `mimar()` Vite plugin makes it return the render function instead, because Mimar renders in its own process, and the default export is what the application calls. In `resources/js/app.tsx`, hydrate a page that arrived rendered:

<!-- setup
import { createInertiaApp } from '@inertiajs/react'
import { createRoot, hydrateRoot } from 'react-dom/client'
void createInertiaApp({
    resolve: () => ({ default: () => null }),
/* sample */
})
-->
```tsx
setup({ el, App, props }) {
    if (el.hasAttribute('data-server-rendered')) hydrateRoot(el, <App {...props} />)
    else createRoot(el).render(<App {...props} />)
},
```

Build the server bundle beside the browser's. Add `ssr: 'resources/js/ssr.tsx'` to `laravel()` in `vite.config.ts`, and build both:

```sh
vite build && vite build --ssr
```

The bundle is `bootstrap/ssr/ssr.js`. In production it runs in a few worker threads of the application (`INERTIA_SSR_WORKERS`), so a render never holds up other requests, and there is nothing else to deploy or start. A worker starts when a page first needs one and loads the bundle once, so restart the application after building again. While Vite's development server runs, it renders the pages instead, through the `/__inertia_ssr` endpoint the `mimar()` plugin serves from `resources/js/ssr.tsx`. The pages are then the components you are editing.

Server-side rendering never fails a request. When a render throws, takes longer than `INERTIA_SSR_TIMEOUT`, or loses its worker, the error is reported and the page goes out for the browser to render, as it would without SSR. A render that runs too long has its worker stopped, and a worker that stops is replaced. A missing or broken bundle is reported once, and the browser renders every page until it is fixed.

The tags `<Head>` renders go into `<head>`. Its title, a meta tag of the same name or property, or a canonical link takes the place of the one `head()` would write. The middleware's `ssr` option leaves pages to the browser: `false`, or a function of the request such as `(request) => !request.url.pathname.startsWith('/admin')`.

Each render is traced on the `mimar:view.render` channel with `{ name, renderer: 'inertia', via }`, where `via` is `'worker'` or `'vite'`.

With Inertia's own Vite plugin (`@inertiajs/vite`) in the config, it serves the development endpoint, and the `mimar()` plugin leaves it alone. The production `createServer()` call it writes starts nothing either.

## Testing

`assertInertia()` reads the page from a first visit or an Inertia visit alike:

<!-- setup
import type { TestFunction } from 'mimarjs/testing'
declare const test: TestFunction
-->
```ts
test('a post shows with its comments deferred', async (app) => {
    const response = await app.get('/posts/hello')
    response.assertInertia('Posts/Show', (page) =>
        page.where('post.title', 'Hello').missing('comments').deferred('default', ['comments']),
    )
    const loaded = await response.loadDeferredProps()
    loaded.assertInertia('Posts/Show', (page) => page.has('comments', 3))
})
```

`await response.inertiaReload({ only, except, reset })` asks for the page again as a partial reload, and `await response.loadDeferredProps(...groups)` loads its deferred props. `response.inertiaPage()` returns the page object itself, with the live props' listeners in `liveProps`.

| Assertion | Checks |
| --- | --- |
| `component(name)`, `url(url)`, `version(version)` | the page |
| `has(path, length?)`, `hasAll(...paths)`, `missing(path)`, `missingAll(...paths)` | which props are there |
| `where(path, value)`, `where(path, (value) => boolean)` | a prop's value, as the client receives it |
| `deferred(group, props)` | the props a group defers |
| `hasFlash(key, value?)`, `missingFlash(key)` | `page.flash` |
| `prop(path?)`, `page` | the props and the page object, to read |

## Reference

| Function | Does |
| --- | --- |
| `inertia.render(component, props?)` | Renders a page |
| `inertia.middleware(options)` | The middleware, with the options below |
| `inertia.always`, `optional`, `defer`, `merge`, `prepend`, `deepMerge`, `once`, `scroll`, `live` | The prop kinds |
| `inertia.location(url)` | A full page load of `url` |
| `inertia.flash(key, value)`, `inertia.flash({ … })` | Data for the next page |
| `inertia.encryptHistory(encrypt?)`, `inertia.clearHistory()`, `inertia.preserveFragment()` | History flags |
| `inertia.share(fn)` | Props on every page, for a package |

Also from `mimarjs/inertia`, the classes behind the prop kinds and the response, for code that tells them apart or builds on them:

| Name | What it does |
| --- | --- |
| `InertiaProp` | The base class of every prop kind. A function that takes any prop kind uses it as the type |
| `AlwaysProp`, `OptionalProp`, `DeferProp`, `MergeProp`, `OnceProp`, `ScrollProp`, `LiveProp` | What `inertia.always()`, `optional()`, `defer()`, `merge()`, `once()`, `scroll()` and `live()` return. `defer()` and `optional()` results also have `.once()`, and a deferred one has `.merge()`; `ScrollProp` has `.defer(group?)`; `LiveProp` has `.on()` and `.throttle()` |
| `InertiaResponse` | What `inertia.render()` returns: an HTTP response that carries the component's name and its props. `.status()`, `.header()`, `.cookie()`, `.with()`, `.withErrors()` and `.withInput()` return another `InertiaResponse` |
| `inertiaOptionsOf(middleware)` | The options a middleware from `inertia.middleware()` was made with, or `undefined` for any other middleware. The framework uses it to find the web stack's Inertia options for pages it renders outside the middleware, such as an unknown URL |

| Type | Describes |
| --- | --- |
| `InertiaMiddleware<Shared>` | The middleware `inertia.middleware()` makes; `Shared` is the type of the props its `share` adds. `Register` names it for [typed pages](#typed-pages) |
| `InertiaOptions<Shared>` | The options of `inertia.middleware()`, listed below |
| `InertiaPage` | The page object the client receives: `component`, `props`, `url`, `version`, and the flags for history and flash data |
| `RootView` | What a `rootView` function gets: `page`, `head` and `body` |
| `InertiaSettings` | The settings an `Inertia` instance is built from. The framework makes it from the application's configuration; an application rarely needs it |
| `Lazy<T>` | A function that returns a prop's value, or a promise of it |
| `MergeOptions` | The options of `inertia.merge()` and `prepend()`: `at` and `matchOn` |
| `OnceOptions` | The options of `inertia.once()`: `key`, `ttl` and `fresh` |
| `ScrollOptions<T>` | The options of `inertia.scroll()`: `wrapper`, `matchOn` and `metadata` |
| `ScrollMetadata` | What `<InfiniteScroll>` needs to load the next and previous pages: `pageName`, `previousPage`, `nextPage` and `currentPage` |
| `LiveChannel`, `LiveListener` | In a live prop's `listeners`, and in the page object's `liveProps`: a channel (its name without the prefix, and whether it is public, private or presence) and the events on it that refresh the prop |

| From `mimarjs/client` | Is |
| --- | --- |
| `PageProps<typeof handler>` | The props a page gets from the handler, shared props included |
| `SharedProps` | The shared props |
| `InputOf<typeof input>` | The fields a form sends for a validation input |
| `Wire<T>` | The type of a server value once it reaches the browser |
| `ClientRoute`, `clientRoute(method, path)` | A link in `app/generated/routes` |
| `RouteTarget<M>` | What a link gives `<Link href>` and `<Form action>`: `{ url, method }` |

| Middleware option | Default | Is |
| --- | --- | --- |
| `share(request)` | none | Props every page gets |
| `version` | the build manifest's hash | The asset version |
| `errorPage` | none | The component that renders errors |
| `rootView(root)` | the root view above | The HTML of a first visit |
| `withAllErrors` | `false` | Every validation message of a field, not the first |
| `pages` | `resources/js/pages` | Where `render()` looks for components; `false` turns the check off |
| `ssr` | `true` | Whether a first visit is rendered on the server when `INERTIA_SSR` is on; a function decides per request |

## Coming from Laravel

The protocol is the same, so the official adapters work unchanged. `Inertia::render()` is `inertia.render()`. The `HandleInertiaRequests` class is a call to `inertia.middleware()`: its `share()`, `version()` and `$rootView` become the options of the same names. The prop kinds keep their names. `MergeProp::append('data', 'id')` is `inertia.merge(value, { at: 'data', matchOn: 'id' })`, and `shareOnce()` is `share` returning `inertia.once()`.

Some things differ:

- The version is checked before the handler runs, so a page that would be thrown away is never built.
- Big integers go over the wire as strings, as everywhere in Mimar, so there is no `preserveBigIntegers`.
- Visits are not stored as the previous URL; `back()` follows the `Referer` header.
- An expired page (419) goes back with a flash message by default, and `errorPage` replaces `handleExceptionsUsing()`.
- Server-side rendering runs inside the application, on worker threads, so there is no `inertia:start-ssr` server to run and keep alive. `INERTIA_SSR=true` turns it on. `Inertia::withoutSsr()` and `disableSsr()` are the middleware's `ssr` option.
- `Inertia::live($value, on: new OrderShipped($order))` is `inertia.live(value).on(OrderShipped, payload)`: the payload stands in for the event's constructor, and the channels and name come from its `broadcast` options, as Laravel takes them from `broadcastOn()` and `broadcastAs()`. `on: 'order.created', channel: …` is `.on('order.created', channels)`, and `throttle: 5000` is `.throttle('5 seconds')`. Only plain props can be live: there is no `->live()` on deferred, optional or merge props. A live prop is always reloaded, so there is no `Inertia::broadcastProps()` to send its value inside the broadcast.
- Page props are typed from the handler, so there is no hand-written props type to keep in step. The generated `routes` play the part of Wayfinder's functions. They are generated from the running application's routes instead of from the source.
