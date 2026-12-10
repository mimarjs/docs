# Views

For the pages that do not need React (error pages, a guestbook, an admin screen, mail) a view is a function that returns HTML, built with the `html` tagged template. There is no template language and no file lookup: a layout is a function, a component is a function, and TypeScript checks them all.

```ts
import { type HttpRequest, view } from 'mimarjs/http'
import { type Html, head, html } from 'mimarjs/view'

function layout(body: Html): Html {
    return html`<!doctype html>
<html lang="en">
    <head>
        <meta charset="utf-8">
        ${head()}
    </head>
    <body>${body}</body>
</html>`
}

function postPage(post: { title: string; body: string; tags: string[] }): Html {
    return layout(html`<article>
        <h1>${post.title}</h1>
        <p>${post.body}</p>
        <ul>${post.tags.map((tag) => html`<li>${tag}</li>`)}</ul>
    </article>`)
}

export function show(_request: HttpRequest<{ post: string }>) {
    head.merge({ title: 'Hello <World>', description: 'The first post.' })
    return view(postPage, { title: 'Hello <World>', body: 'Welcome.', tags: ['news'] })
}
```

Keep views in `resources/views/` and import them as `app/resources/views/posts.ts`. `view(render, ...args)` calls the view and answers with its HTML.

## Escaping

Every value is escaped for the place it lands in, so text typed by a visitor cannot become markup:

| Where | What happens |
| --- | --- |
| Element text | `<`, `>`, `&`, quotes are escaped |
| A quoted attribute | Escaped. In `href`, `src`, `action` and the other URL attributes, the whole value is checked, static text and values together: `href="${base}${path}"` is checked as one URL. If its scheme is not `http`, `https`, `mailto`, `tel` or `cid` (or there is none), the whole value becomes `about:invalid#unsafe` (no `javascript:` links) |
| Inside a tag | An object of attributes: `<input ${{ name: 'email', required: true, disabled: false }}>` (`true` writes the bare name, `false` and `null` leave it out) |
| Inside `<script>` | A complete JSON literal, quotes included, that cannot end the script element (`<`, `>`, `&`, `'`, `` ` ``, `$` and `/` are written as escapes): write `const name = ${name}`, not `const name = "${name}"`, which is refused |
| `<title>`, `<textarea>`, `<iframe>`, `<xmp>` | Escaped as text |
| `<noscript>` | Read as markup, as a browser that runs no scripts reads it: each value is escaped and checked for the place it lands in |
| Inside `<svg>` and `<math>` | Read as browsers read SVG and MathML, where `<style>`, `<title>` and the like hold markup and `<![CDATA[ … ]]>` holds text. A value is escaped and checked as in HTML. In `<animate>`, `<set>`, `<animateMotion>` and `<animateTransform>`, `to`, `from` and `by` are checked as URLs, and so is each item of `values` |

`null`, `undefined` and `false` render nothing; arrays are joined; an `Html` value (from `html`) is inserted as it is.

Some places cannot be made safe by escaping, and a value there throws an error that says what to do instead: an event handler attribute (`onclick="…"`), `srcdoc`, an unquoted attribute, an attribute name, an `=` right after an object of attributes, a tag name (`<${tag}>`, `<h${level}>`), an HTML comment, `<!doctype …>`, `<![CDATA[ … ]]>` outside `<svg>` and `<math>`, `<style>`. For a tag that varies, write each tag out and choose between two templates: ``${link ? html`<a …>` : html`<button …>`}``. For `srcdoc`, serve the page at its own URL and use `src`. In `<meta http-equiv="refresh" content="0; url=${next}">`, the URL is checked like `href`.

Inside `<script>`, a value inside a JavaScript string, template literal, comment or regular expression is refused: put it in the code and join it there, `"Hello, " + ${name}`. A value in the code of a template literal's `${…}` is fine. A script whose `type` is neither JavaScript nor JSON, such as `text/x-template`, is not read as JavaScript. Write that `type` before any object of attributes, such as `${{ nonce }}`: an object could hold a `type` of its own, and a browser keeps the first, so after one the script is read as JavaScript.

Inside `<svg>` and `<math>`, a value is refused in `<script>` and `<style>` (a browser reads character references there; put the value in a `data-` attribute, or the script outside the `<svg>`), next to the `]]>` of a CDATA section, in the `encoding` of `<annotation-xml>`, and in an object of attributes on `<font>`. After markup that browsers may read in more than one way there, such as an end tag without its start tag, elements closed out of order or a table, every later value in the template is refused: close each element inside `<svg>` or `<math>` with its own end tag. So is every value after an `<svg>` or `<math>` inside a `<select>`, where browsers differ on whether it starts SVG or MathML content. Markup from `html.raw()` is read where it lands, so that later values are checked for where it leaves them: an exported SVG file with `<![CDATA[ … ]]>` in its `<style>` goes in as it is. Markup made by `html` from another template is read again only where it lands inside `<svg>`, `<math>`, `<noscript>`, `<select>` or an element whose content is not markup, or when it leaves one of them open; there it is refused where a browser would read it differently than its own template was checked. Inserted markup that ends inside a tag is refused, and after markup that ends inside a comment the rest of the template is read as the comment it is in.

A browser that runs scripts ends `<noscript>` at the first `</noscript`, even inside a comment, an attribute or a `<style>`. So inside `<noscript>`, a value cannot follow `<` or `</`, and after a `</noscript` that is not in the element's text, every later value is refused.

`style="${…}"` escapes the value but does not check the CSS, and `url(…)` there can load from any host, so a value in `style` must not come from visitors.

`html.raw(text)` inserts text without escaping. It is the one thing to search for in a security review.

## Forms

<!-- setup
import { route } from 'mimarjs/routing'
import { csrfField, errors, html, methodField, old } from 'mimarjs/view'
import * as posts from 'app/http/handlers/posts'
declare const post: { id: string; title: string }
void (
/* sample */
)
-->
```ts
html`<form method="post" action="${route(posts.update, { post: post.id })}">
    ${csrfField()}
    ${methodField('PUT')}
    <input ${{ name: 'title', 'aria-invalid': errors.has('title') ? 'true' : false }} value="${old('title', post.title)}">
    ${errors.has('title') ? html`<p class="error">${errors.first('title')}</p>` : null}
</form>`
```

| Helper | Gives |
| --- | --- |
| `csrfField()` | The hidden `_token` field ([CSRF protection](csrf.md)) |
| `methodField('PUT')` | The hidden `_method` field: browsers send only GET and POST, and the framework routes a POST with `_method` as PUT, PATCH or DELETE |
| `old(name, fallback?)` | What was typed in the field before the form failed validation; dotted paths for nested fields |
| `errors.first(name)`, `errors.get(name)`, `errors.has(name)`, `errors.any()`, `errors.all()` | The validation errors for the form; each takes an error bag name for pages with several forms |

## Head tags

Search engines and link previews read the first response, so the title, description, canonical URL and Open Graph tags are set on the server and written by `head()`. Three layers, each over the one before:

<!-- setup
import { head } from 'mimarjs/view'
import type { Registrar } from 'mimarjs/foundation'
import type { Router } from 'mimarjs/routing'
import * as posts from 'app/http/handlers/posts'
declare const app: Registrar
declare const route: Router
declare const post: { title: string; excerpt: string }
/* sample */
-->
```ts
app.head().defaults({ titleTemplate: '%s · Acme', og: { siteName: 'Acme' } })        // a service provider
route.get('/posts/{post}', posts.show).head({ og: { type: 'article' } })              // a route
head.merge({ title: post.title, description: post.excerpt, canonical: true })          // the handler
```

`canonical: true` is the page's URL without its query string, on the scheme, host and port of `APP_URL`, never on the request's `Host` header. A path in `APP_URL` is not kept, as in route URLs and the links in mail, and an `APP_URL` that is not an http or https URL fails with `E_INVALID_APP_URL`.

`head.with(markup)` writes the head tags followed by `markup`, such as the tags of a page rendered on the server. A title, a meta tag of the same name or property, or a canonical link in `markup` takes the place of the one `head()` would write.

## Translations

`t('Welcome, :name!', { name: user.name })` looks the text up in `lang/<locale>.json` for `APP_LOCALE` (`fr-CA` falls back to `fr`) and fills the placeholders; `:Name` and `:NAME` capitalize the value. Text without a translation is used as it is.

## Tracing renders

Every server render of an Inertia page publishes on the `mimar:view.render` channel, with the page's name, the renderer and where it ran (`worker` or `vite`). Subscribe to time them:

```ts
import { viewRenderChannel } from 'mimarjs/view'

viewRenderChannel.subscribe({
    start() {},
    end() {},
    asyncStart() {},
    asyncEnd(message) {
        console.log('rendered', message.name, 'in', message.via)
    },
    error() {},
})
```

`viewRenderChannel` is the same channel as `diagnostics.tracingChannel('mimar:view.render')`, typed: `message` is a `ViewRenderEvent`.

## Reference

From `mimarjs/view`:

| Name | What it does |
| --- | --- |
| `isHtml(value)` | Whether a value is `Html` made by `html` or `html.raw()`. |
| `safeUrl(url)` | The URL when its scheme is `http`, `https`, `mailto`, `tel` or `cid`, else `about:invalid#unsafe`. `html` does this for URL attributes; call it for a URL you put somewhere else. |
| `UnsafeInterpolationError` | Thrown for a value placed where it cannot be made safe. The message says what to write instead. |
| `HeadManager` | Holds the application's head defaults and each request's additions. The framework makes one; use `app.head()` and `head.merge()`. |
| `Translator` | Holds the translations by locale. `t()` uses it; an application rarely needs it. |
| `viewRenderChannel` | The tracing channel `mimar:view.render` (see above). |

| Type | Describes |
| --- | --- |
| `HeadData` | What `head.merge()`, `app.head().defaults()` and a route's `.head()` take: `title`, `titleTemplate`, `description`, `canonical`, `robots`, `og`, `twitter`, `meta`. |
| `OpenGraph` | The `og` field of `HeadData`: `type`, `title`, `description`, `image`, `url`, `siteName`. |
| `Catalogue` | One locale's translations: text to its translation. |
| `ViewRenderEvent` | What the render channel publishes: `name`, `renderer` and `via`. |

## Coming from Laravel

Blade's `{{ }}` is an interpolation, `@csrf` is `csrfField()`, `@method('PUT')` is `methodField('PUT')`, `@error('title')` is `errors.first('title')`, and `{!! !!}` is `html.raw()`. Components and layouts are functions. For full pages, Inertia with React is the default.
