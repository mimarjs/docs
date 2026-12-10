# Pagination

A list that can grow is read a page at a time. `paginate()` on a model query reads one page of rows and the total, and returns them with the links a client needs to move between pages.

```ts
import { type HttpRequest, json } from 'mimarjs/http'
import { column, Model } from 'mimarjs/model'

class Post extends Model('posts', {
    id: column.id(),
    title: column.string(),
    ...column.timestamps(),
}) {}

export async function index(_request: HttpRequest) {
    const posts = await Post.query().latest().paginate(20)
    return json(posts)
}
```

The page comes from the request's `?page=`: `/posts?page=3` reads rows 41 to 60. A missing page, or one that is not a whole number of at least 1, reads page 1. The response is:

```ts
const response = {
    data: [ /* the posts */ ],
    currentPage: 3, perPage: 20, total: 134, lastPage: 7, from: 41, to: 60,
    path: '/posts',
    firstPageUrl: '/posts?page=1', lastPageUrl: '/posts?page=7',
    nextPageUrl: '/posts?page=4', prevPageUrl: '/posts?page=2',
    links: [
        { url: '/posts?page=2', label: '« Previous', page: 2, active: false },
        { url: '/posts?page=1', label: '1', page: 1, active: false },
        // … each page, with '...' gaps when there are many …
        { url: '/posts?page=4', label: 'Next »', page: 4, active: false },
    ],
}
```

Pagination is on model and relationship queries: `Post.query()`, `user.related('posts')`. The default is 15 rows per page.

## Three kinds

| Call | Queries | Gives | Use it for |
| --- | --- | --- | --- |
| `paginate(perPage, options?)` | A count and the page | Page numbers, the total, the last page | Lists with numbered pages |
| `simplePaginate(perPage, options?)` | The page only (it reads one row more to know whether another page follows) | Previous and next, no total | Large tables, where counting is slow |
| `cursorPaginate(perPage, options?)` | The page only | Previous and next, by position | Feeds and infinite scroll, APIs |

`simplePaginate()` returns the same JSON without `total`, `lastPage` and `lastPageUrl`.

## Cursor pagination

`cursorPaginate()` does not count rows or skip them with an offset. It remembers where the page ended, by the values of the ordering columns, and continues from there. Rows added or removed while someone pages do not shift the pages, and a deep page is as fast as the first.

<!-- setup
import { Post } from 'app/models/blog'
-->
```ts
const posts = await Post.query().orderByDesc('createdAt').cursorPaginate(20)
// { data, perPage, path, nextCursor, prevCursor, nextPageUrl: '/posts?cursor=eyJ…', prevPageUrl }
```

The position travels in `?cursor=`, signed with the application key: a cursor changed by the client reads as no cursor, so the first page. The primary key is added to the order, so rows with equal values always come in the same order.

The query must be ordered by columns of the model. `orderByRaw()` and `inRandomOrder()` cannot continue from a position, a query that selects columns must select the ordering ones, and a row that holds `null` in an ordering column cannot be continued from: leave those rows out with `whereNotNull()`. Each of these is an error that says so.

## Options

| Option | Default | Meaning |
| --- | --- | --- |
| `page` | The request's `?page=` | The page to read; required outside a request |
| `pageName` | `page` | The query-string parameter that holds the page |
| `cursor` | The request's `?cursor=` | For `cursorPaginate()`: where to start |
| `cursorName` | `cursor` | The parameter that holds the cursor |
| `path` | The request's path | Where the links point |
| `query` | none | More query-string parameters for the links |

The links keep only the page parameter. A list with filters passes them in `query`, so the next page keeps them:

```ts
import { type HttpRequest, json } from 'mimarjs/http'
import { column, Model } from 'mimarjs/model'
import { v } from 'mimarjs/validation'

class Post extends Model('posts', {
    id: column.id(),
    title: column.string(),
    ...column.timestamps(),
}) {}

export async function index(request: HttpRequest) {
    const filters = await request.query({ search: v.string().max(100) })
    const posts = await Post.query()
        .when(filters.search, (query, search) => query.whereLike('title', `%${search}%`))
        .latest()
        .paginate(20, { query: { search: filters.search } })
    return json(posts)
}
```

An array value becomes `key[]` parameters. Outside a request, as in a command or a job, pass the page: `paginate(15, { page: 2 })`; otherwise the call fails and says so.

## Working with a page

<!-- setup
import { Post } from 'app/models/blog'

const posts = await Post.query().latest().paginate(20)
-->
```ts
for (const post of posts) console.info(post.title)            // a paginator is iterable
const cards = posts.map((post) => ({ id: post.id, title: post.title }))   // the same page, rows changed
posts.data                                                     // the rows
posts.hasPages(); posts.hasMorePages(); posts.onFirstPage(); posts.onLastPage(); posts.isEmpty()
posts.url(5)                                                   // '/posts?page=5'
```

`map()` keeps the page and its links and changes only the rows, for a response that sends less than whole rows. `hasPages()`, `onLastPage()` and `url()` are on `paginate()`'s result; the other two kinds have `hasMorePages()`, `onFirstPage()` and `isEmpty()`, and `simplePaginate()` also has `url()`.

## Reference

| Member | `paginate` | `simplePaginate` | `cursorPaginate` |
| --- | --- | --- | --- |
| `data`, `perPage`, `path`, `nextPageUrl`, `prevPageUrl` | yes | yes | yes |
| `currentPage`, `from`, `to`, `firstPageUrl`, `links` | yes | yes | |
| `total`, `lastPage`, `lastPageUrl` | yes | | |
| `nextCursor`, `prevCursor` | | | yes |
| `map`, iteration, `hasMorePages()`, `onFirstPage()`, `isEmpty()` | yes | yes | yes |
| `hasPages()`, `onLastPage()` | yes | | |
| `url(page)` | yes | yes | |

`PageOptions` and `CursorOptions` are the option types of the three calls, as in the table above; the application's own function that wraps a list can take them:

```ts
import type { PageOptions, Paginator } from 'mimarjs/model'
import { Post } from 'app/models/blog'

export function listPosts(perPage: number, options?: PageOptions): Promise<Paginator<Post>> {
    return Post.query().latest().paginate(perPage, options)
}
```

From `mimarjs/model`:

| Type | Describes |
| --- | --- |
| `Paginator<T>`, `SimplePaginator<T>`, `CursorPaginator<T>` | What `paginate()`, `simplePaginate()` and `cursorPaginate()` return |
| `PageOptions`, `CursorOptions` | The options: `page`, `pageName`, `path` and `query` for the first two; `cursor`, `cursorName`, `path` and `query` for the cursor |
| `PageQuery` | The `query` option: extra query-string parameters for the links, where a value may be a string, number, boolean, `null`, `undefined` or an array of strings and numbers |
| `PaginationLink` | One entry of `links`: `url`, `label`, `page` and `active` |
| `PaginatorInit<T>`, `SimplePaginatorInit<T>`, `CursorPaginatorInit<T>` | What the paginator classes' constructors take. For the framework, and for a test that builds a page by hand. |

| Error | When |
| --- | --- |
| `InvalidPageError` | A page size that is not a whole number of at least 1, a page or parameter name that is not valid, or no page given outside a request |

## Coming from Laravel

The same three methods and the same JSON, with camelCase keys (`currentPage`, `nextPageUrl`) instead of snake_case, and labels `« Previous` and `Next »`. There is no `paginate()` on `DB::table()` here: paginate a model query. Links do not carry the request's other query parameters by default, as `withQueryString()` would; pass them in `query`. There is no built-in Blade-style `links()` view: render `links` yourself.
