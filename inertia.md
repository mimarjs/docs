# Inertia

Inertia builds pages from React components while routing, handlers, validation and authentication stay on the server. A handler returns `inertia.render('Posts/Show', { post })` instead of HTML. The first visit gets an HTML page that carries the component's name and props. After that, the Inertia client makes the visits itself and gets the next page's props as JSON. The browser never reloads the document, and there is no API to write.

Mimar speaks the Inertia protocol to the official client adapters. The guide uses React; Vue and Svelte read the same responses.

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
import mimar from 'mimar/vite'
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
import { auth } from 'mimar/auth'
import { inertia } from 'mimar/inertia'

export const HandleInertiaRequests = inertia.middleware({
    share: () => ({
        auth: { user: auth.user() },
    }),
})
```

Then append it to the `web` stack in `bootstrap/app.ts`:

<!-- snippet -->
```ts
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
import type { HttpRequest } from 'mimar/http'
import { inertia } from 'mimar/inertia'
import { Post } from 'app/models/post'

export async function show(request: HttpRequest<{ post: string }>) {
    const post = await Post.fromRoute(request, 'post')
    return inertia.render('Posts/Show', { post })
}
```

The component is `resources/js/pages/Posts/Show.tsx`. It receives the props as they go over the wire: models as their columns, instants as ISO strings.

```tsx
import { Head, Link } from '@inertiajs/react'

export default function Show({ post }: { post: { title: string; body: string } }) {
    return (
        <article>
            <Head title={post.title} />
            <h1>{post.title}</h1>
            <p>{post.body}</p>
            <Link href="/posts">All posts</Link>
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

They combine: `inertia.defer(fn).merge()`, `inertia.optional(fn).once()`, `inertia.scroll(fn).defer()`.

### Partial reloads

`router.reload({ only: ['users'] })` asks for some props again and keeps the rest. Only the named props are evaluated, so a slow function that is not asked for never runs. `except: ['users']` asks for all but those. A path reaches into a prop: `only: ['auth.user']`. A function's result is sent whole once it runs.

### Deferred props

A deferred prop is left out of the first response. The client asks for it right after the page shows, so a slow query does not hold the page up:

```ts
import type { HttpRequest } from 'mimar/http'
import { inertia } from 'mimar/inertia'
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

```tsx
<Deferred data="popular" fallback={<p>Loading…</p>}>
    <PopularPosts />
</Deferred>
```

With `{ rescue: true }`, a deferred prop that fails is reported and left out, and `<Deferred rescue>` shows its error state. Without it the whole request fails.

### Merging props

A merge prop is added to what the client has on a partial reload, instead of replacing it: a "load more" list. `at` merges inside the prop, such as a paginator's `data`. `matchOn` names the key that identifies an item, so an item sent again replaces its older copy:

<!-- snippet -->
```ts
messages: inertia.merge(await Message.query().latest().paginate(50), { at: 'data', matchOn: 'id' })
```

`router.reload({ reset: ['messages'] })` sends the prop whole, to replace the list.

### Infinite scroll

`inertia.scroll()` takes a paginator from `paginate()`, `simplePaginate()` or `cursorPaginate()`. Its rows are appended as the visitor scrolls down, and prepended when the page started further in and they scroll up:

<!-- snippet -->
```ts
return inertia.render('Posts/Index', { posts: inertia.scroll(await Post.query().latest().paginate(20)) })
```

```tsx
<InfiniteScroll data="posts">
    {posts.data.map((post) => <PostCard key={post.id} post={post} />)}
</InfiniteScroll>
```

For a value that is not a paginator, give the page numbers yourself: `{ metadata: (value) => ({ pageName, previousPage, nextPage, currentPage }) }`.

### Once props

A once prop is sent the first time and remembered by the client, which tells the server what it has. Shared data that rarely changes, such as a list of plans, then costs one query per visit instead of one per page. `ttl` lets the client forget it: `inertia.once(loadPlans, { ttl: '1 day' })`. `fresh: true` sends it anyway.

## Forms

A form posts with `useForm` or `<Form>`. When validation fails, the request redirects back, even though the client made it with `fetch`: Inertia requests never get a 422. The page then has the errors, the first message of each field:

```tsx
const form = useForm({ title: '' })
// form.post('/posts') … form.errors.title
```

`withAllErrors: true` in the middleware's options sends every message. A form with `errorBag: 'createPost'` gets its errors under that name. Errors flashed to a named bag arrive by bag.

After a PUT, PATCH or DELETE, a redirect must be a 303 so the client follows it with a GET. Mimar's redirects after any non-GET request are 303 already, and the middleware turns an explicit 302 into a 303. A handler that returns an empty response sends the client back where it came from. A redirect to a URL with a fragment (`/posts/1#comment-5`) is sent as a 409 with `X-Inertia-Redirect`, because the client cannot see a redirect's fragment.

## Flash data

`inertia.flash()` passes data to the next page the client shows, after a redirect too. The page has it as `page.flash` (`usePage().flash`), and only that page:

<!-- snippet -->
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

The default root view holds the head tags from [`head()`](views.md), React's refresh preamble, `vite('resources/js/app.tsx')` and the page. `rootView` replaces it, for another entry point (Vue's `resources/js/app.ts`) or a layout of your own:

```ts
import { inertia } from 'mimar/inertia'
import { html } from 'mimar/view'
import { vite } from 'mimar/vite'

export const HandleInertiaRequests = inertia.middleware({
    rootView: ({ body }) => html`<!doctype html>
<html lang="en">
    <head>
        <meta charset="utf-8">
        ${vite('resources/js/app.tsx')}
    </head>
    <body>${body}</body>
</html>`,
})
```

## Testing

`assertInertia()` reads the page from a first visit or an Inertia visit alike:

<!-- snippet -->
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

`await response.inertiaReload({ only, except, reset })` asks for the page again as a partial reload, and `await response.loadDeferredProps(...groups)` loads its deferred props. `response.inertiaPage()` returns the page object itself.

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
| `inertia.always`, `optional`, `defer`, `merge`, `prepend`, `deepMerge`, `once`, `scroll` | The prop kinds |
| `inertia.location(url)` | A full page load of `url` |
| `inertia.flash(key, value)`, `inertia.flash({ … })` | Data for the next page |
| `inertia.encryptHistory(encrypt?)`, `inertia.clearHistory()`, `inertia.preserveFragment()` | History flags |
| `inertia.share(fn)` | Props on every page, for a package |

| Middleware option | Default | Is |
| --- | --- | --- |
| `share(request)` | none | Props every page gets |
| `version` | the build manifest's hash | The asset version |
| `errorPage` | none | The component that renders errors |
| `rootView(root)` | the root view above | The HTML of a first visit |
| `withAllErrors` | `false` | Every validation message of a field, not the first |
| `pages` | `resources/js/pages` | Where `render()` looks for components; `false` turns the check off |

## Coming from Laravel

The protocol is the same, so the official adapters work unchanged. `Inertia::render()` is `inertia.render()`. The `HandleInertiaRequests` class is a call to `inertia.middleware()`: its `share()`, `version()` and `$rootView` become the options of the same names. The prop kinds keep their names. `MergeProp::append('data', 'id')` is `inertia.merge(value, { at: 'data', matchOn: 'id' })`, and `shareOnce()` is `share` returning `inertia.once()`.

Some things differ:

- The version is checked before the handler runs, so a page that would be thrown away is never built.
- Big integers go over the wire as strings, as everywhere in Mimar, so there is no `preserveBigIntegers`.
- Visits are not stored as the previous URL; `back()` follows the `Referer` header.
- An expired page (419) goes back with a flash message by default, and `errorPage` replaces `handleExceptionsUsing()`.
- Server-side rendering is not in this version.
