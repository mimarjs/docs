# HTTP client

The HTTP client sends requests to other services: an API you call, a webhook you deliver, a page you preview. It sits on Node's built-in `fetch`, adds timeouts, retries, typed errors and a guard for URLs your users give you, and lets your tests fake every outgoing request so that no test touches the network.

```ts
import { type HttpRequest, json } from 'mimarjs/http'
import { http } from 'mimarjs/http-client'

interface GitHubUser {
    login: string
    name: string | null
    public_repos: number
}

export async function show(request: HttpRequest<{ user: string }>) {
    const response = await http.get(`https://api.github.com/users/${encodeURIComponent(request.param('user'))}`, {
        headers: { accept: 'application/vnd.github+json' },
        timeout: '5s',
    })
    if (response.status === 404) return json({ message: 'No such user.' }, 404)
    const user = await response.throw().json<GitHubUser>()
    return json({ login: user.login, repositories: user.public_repos })
}
```

Requests are sent from handlers, commands, jobs and listeners: anywhere your application runs. Calling `http.get()` outside of these (in a file's top-level code, for example) throws, so that a test can never miss a request.

## Making requests

`http.get`, `http.head`, `http.post`, `http.put`, `http.patch` and `http.delete` take a URL and an options object, and resolve once the response's status and headers have arrived:

| Option | Does |
| --- | --- |
| `query` | Adds parameters to the URL: `{ page: 2, tag: ['a', 'b'] }` becomes `?page=2&tag=a&tag=b`. `null` and `undefined` are left out. |
| `headers` | Headers for this request. They replace the client's headers of the same name. |
| `timeout` | How long this request may take, response body included: `'5s'`. |
| `json` | A JSON body, sent as `application/json` |
| `form` | A URL-encoded form body, sent as `application/x-www-form-urlencoded` |
| `multipart` | A multipart body, for files: text fields and `Blob` or `File` values |
| `body`, `contentType` | A raw body: text, bytes, a `Blob` or a stream, with its content type |

A request has at most one body, and `get` and `head` take none; the compiler checks both. To send a file from disk without reading it into memory, open it as a `Blob`:

```ts
import { openAsBlob } from 'node:fs'
import { http } from 'mimarjs/http-client'

export async function uploadReport(path: string) {
    const report = new File([await openAsBlob(path)], 'report.csv', { type: 'text/csv' })
    return http.post('https://reports.example.com/uploads', { multipart: { title: 'Q3', report } })
}
```

## Responses

| Member | Is |
| --- | --- |
| `status`, `statusText` | The status code and the text the server sent with it |
| `ok` | Whether the status is 2xx |
| `headers` | The response's `Headers`: `response.headers.get('etag')` |
| `url` | The URL that answered, after any redirects (up to 20 are followed) |
| `await json<T>()` | The body parsed as JSON. `T` says what the service sends; it is not checked. |
| `await text()`, `await bytes()` | The body as text or as a `Uint8Array` |
| `stream()`, `events()` | The body as it arrives; see [Streaming responses](#streaming-responses) |
| `throw()` | Throws `HttpClientError` for a 4xx or 5xx status, or returns the response |

The body is read once and kept, so `json()`, `text()` and `bytes()` can be called more than once. A body you never read holds its connection until the request's timeout ends.

## Headers and authentication

A client sends the same headers with every request. Each of these returns a new client:

| Call | Sends |
| --- | --- |
| `http.withHeaders({ 'X-Tenant': 'acme' })` | the headers given |
| `http.withToken(token)` | `Authorization: Bearer <token>`; `withToken(token, 'Token')` for another scheme |
| `http.withBasicAuth(username, password)` | HTTP basic authentication |
| `http.acceptJson()` | `Accept: application/json` |

```ts
import { http } from 'mimarjs/http-client'

export async function repositories(token: string) {
    const response = await http.withToken(token).acceptJson().get('https://api.github.com/user/repos', { query: { per_page: 100 } })
    return response.json<{ name: string }[]>()
}
```

Keep tokens out of your code: read them from [your own settings](configuration.md).

## Reusable clients

When you call one API from several places, configure a client once. A client never changes: each modifier returns a new one, so a configured client is a template that every request to the API starts from. `baseUrl` lets the requests use paths:

```ts
import { config, defineConfig, defineProvider } from 'mimarjs'
import { type HttpClient, http } from 'mimarjs/http-client'

export const services = defineConfig((env) => ({
    github: { token: env.required('GITHUB_TOKEN') },
}))

interface Repository {
    name: string
    stargazers_count: number
}

export class GitHub {
    private readonly client: HttpClient

    constructor(token: string) {
        this.client = http.baseUrl('https://api.github.com').withToken(token).acceptJson().timeout('10s').throw()
    }

    async repositories(owner: string): Promise<Repository[]> {
        const response = await this.client.get(`/users/${encodeURIComponent(owner)}/repos`, { query: { per_page: 100 } })
        return response.json<Repository[]>()
    }
}

export const AppServiceProvider = defineProvider({
    name: 'app',
    register(app) {
        app.singleton(GitHub, () => new GitHub(config(services).github.token))
    },
})
```

A handler then calls `resolve(GitHub).repositories('laravel')`. The base URL keeps its own path: with `https://api.example.com/v2`, `get('/users')` requests `https://api.example.com/v2/users`. An absolute URL ignores the base.

A client holds no connection and no fake of its own. It sends through the application it is used in, so tests fake the requests of a client built at boot like any other.

## Timeouts

A request may take 30 seconds, response body included, and 10 seconds to connect. Change the limit for a client with `timeout('5s')`, or for one request with the `timeout` option. A request that runs out of time rejects with `TimeoutError`:

```text
The GET request to https://api.example.com/reports did not finish within 5s.
```

A request also stops when its unit of work ends: when the visitor closes the page, or a job is stopped. It then rejects with a `ConnectionError` whose code is `E_HTTP_CLIENT_CANCELLED`.

## Retries

Services sometimes fail for a moment, and the same request succeeds a second later. `retry(times, backoff)` makes `times` attempts in all, waiting `backoff` between them. Give several waits to back off further each time; the last one repeats:

```ts
import { http } from 'mimarjs/http-client'

export async function deliver(url: string, payload: object) {
    return http.retry(4, ['200ms', '1s', '5s']).post(url, { json: payload, headers: { 'Idempotency-Key': crypto.randomUUID() } })
}
```

By default a retry follows a failed connection, a timeout, and a 4xx or 5xx response. To choose, give `when`, which receives the error and the response (`null` when none arrived):

```ts
import { http } from 'mimarjs/http-client'

const api = http.retry(3, '500ms', { when: (_error, response) => response === null || response.status === 429 || response.status >= 500 })
```

A 429 or 503 response often says when to come back, in its `Retry-After` header. The client waits at least that long before the next attempt. When the wait would be longer than the timeout, it stops retrying and gives you that response.

After the last attempt, a failed status resolves as usual (or rejects, with `throw()`), and a connection failure rejects. A request whose body is a stream cannot be retried, because a stream can be read only once; send bytes or a `Blob` instead.

> A retry sends the same request again. Retry only requests that are safe to repeat: a read, or a write the other service recognizes as a repeat, such as a payment with an idempotency key.

## Error handling

A 4xx or 5xx response is not an error by itself: the request resolves and you look at `response.status`. When your code cannot go on without a successful response, call `throw()` on the client, and such a response rejects with `HttpClientError`, or call `response.throw()` on a response you have.

| Error | When | Code |
| --- | --- | --- |
| `HttpClientError` | The status was 4xx or 5xx, with `throw()`. `error.response` is the response. | `E_HTTP_CLIENT_STATUS` |
| `ConnectionError` | No response arrived: the host could not be reached, TLS failed, the connection broke, or the unit of work ended | `E_HTTP_CLIENT_CONNECTION`, `E_HTTP_CLIENT_CANCELLED` |
| `TimeoutError` | The request took longer than its timeout. It is also a `ConnectionError`. | `E_HTTP_CLIENT_TIMEOUT` |
| `BlockedRequestError` | `http.safe()` refused the URL | `E_HTTP_CLIENT_BLOCKED` |
| `ResponseTooLargeError` | A response from `http.safe()` was larger than its limit | `E_HTTP_CLIENT_TOO_LARGE` |
| `StrayRequestError` | In a test, a request matched no `http.fake()` route after `preventStrayRequests()` | `E_HTTP_CLIENT_STRAY_REQUEST` |

```ts
import { ConnectionError, HttpClientError, http } from 'mimarjs/http-client'

export async function status(url: string): Promise<'up' | 'down' | 'unreachable'> {
    try {
        await http.throw().timeout('3s').get(url)
        return 'up'
    } catch (error) {
        if (error instanceof HttpClientError) return 'down'
        if (error instanceof ConnectionError) return 'unreachable'
        throw error
    }
}
```

An `HttpClientError` that reaches your error handler is reported and answered with a 500, never with the other service's status. Its message names the URL and starts the body, so the log says what went wrong:

```text
The POST request to https://api.example.com/users returned 422 Unprocessable Entity: {"message":"The email has already been taken."}
```

URLs in messages leave out credentials and the query string, where API keys often are.

## Concurrent requests

When you need several responses that do not depend on each other, send them at once. `http.pool()` takes a function per request, runs at most `concurrency` of them at a time (10 unless you say), and returns their results in order:

```ts
import { http } from 'mimarjs/http-client'

export async function dashboard(token: string) {
    const github = http.baseUrl('https://api.github.com').withToken(token).throw()
    const [repository, release] = await http.pool([
        () => github.get('/repos/laravel/framework').then((response) => response.json<{ stargazers_count: number }>()),
        () => github.get('/repos/laravel/framework/releases/latest').then((response) => response.json<{ tag_name: string }>()),
    ])
    return { stars: repository.stargazers_count, latest: release.tag_name }
}
```

`http.pool(requests, { concurrency: 3 })` changes the limit. Each result keeps its own type. The first failure stops the requests not yet started and is thrown once the running ones have settled.

## Streaming responses

`json()`, `text()` and `bytes()` hold the whole body in memory. For a large download, or a service that answers in pieces, read `response.stream()`. While a body streams, the timeout limits each wait for the next piece rather than the whole body, so a long stream that keeps sending never times out:

```ts
import { createWriteStream } from 'node:fs'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { http } from 'mimarjs/http-client'

export async function downloadExport(path: string) {
    const response = await http.throw().get('https://example.com/exports/orders.csv')
    await pipeline(Readable.fromWeb(response.stream()), createWriteStream(path))
}
```

### Server-sent events

Many AI and real-time APIs stream their replies as server-sent events. `response.events()` gives each event once it is complete, with its `event` type (`message` unless the stream names one), its `data`, its `id`, and `json()` to parse the data:

```ts
import { http } from 'mimarjs/http-client'

interface Chunk {
    choices: { delta: { content?: string } }[]
}

export async function complete(apiKey: string, prompt: string): Promise<string> {
    const response = await http
        .withToken(apiKey)
        .throw()
        .post('https://api.example.com/v1/chat/completions', { json: { stream: true, messages: [{ role: 'user', content: prompt }] } })
    let reply = ''
    for await (const event of response.events()) {
        if (event.data === '[DONE]') break
        reply += event.json<Chunk>().choices[0]?.delta.content ?? ''
    }
    return reply
}
```

A body is read one way: after `stream()` or `events()`, `json()` fails, and the other way round.

## URLs your users give you

A webhook endpoint, an avatar URL, a page to preview: when a user chooses the URL, they can point it at your own network, such as an admin service on `10.0.0.5` or the cloud metadata service on `169.254.169.254`, which hands out credentials. Send these requests through `http.safe()`:

```ts
import { http } from 'mimarjs/http-client'

export async function deliverWebhook(endpoint: string, event: object) {
    return http.safe().timeout('10s').retry(3, ['1s', '10s']).post(endpoint, { json: event })
}
```

A safe client:

- requests `http://` and `https://` URLs only, and refuses a host written as an address that is not public, in any form (`127.1`, `0x7f.1`, `2130706433`, `[::ffff:127.0.0.1]`);
- resolves the host once, refuses it when any of its addresses is private, loopback, link-local, multicast, reserved or a metadata address (IPv4 and IPv6, including IPv4 addresses inside IPv6 ones and addresses with a zone such as `fe80::1%eth0`), and the Azure platform address `168.63.129.16`, and connects to the address it checked, so a DNS answer that changes in between cannot send it elsewhere;
- checks every redirect the same way, and closes a redirect's connection without reading its body;
- stops reading a response larger than 10 MB: `http.safe({ maxResponseSize: '50mb' })` changes the limit.

A redirect to another origin drops the `Authorization`, `Cookie` and `Proxy-Authorization` headers, as fetch does. Any other header you set, such as `X-Api-Key` or a webhook signature, goes on to the new origin, and so does the body of a 307 or 308 redirect: put a secret that belongs to one host in `Authorization`, or sign the body instead of sending a key. A redirect from `https://` to `http://` is followed, as fetch follows it.

A refused request rejects with `BlockedRequestError` and is never sent:

```text
The request to http://internal.example.com/admin was refused: internal.example.com resolves to 10.0.0.5, a private address.
```

Use the ordinary client for the services you chose yourself: a safe client cannot reach a service on your own network on purpose either.

## Watching requests

Each attempt of a request is published on the `mimar:httpClient.request` tracing channel, with `method`, `url`, `headers`, `attempt` and, once the response arrives, `status`. A subscriber's `start` handler may add headers before the request is sent: this is how a tracer adds `traceparent`, so that the service you call can join the trace.

```ts
import diagnostics from 'node:diagnostics_channel'
import type { HttpClientRequestEvent } from 'mimarjs/http-client'

const channel = diagnostics.tracingChannel<HttpClientRequestEvent>('mimar:httpClient.request')
channel.subscribe({
    start: (event) => event.headers.set('x-request-source', 'shop'),
    end: () => {},
    asyncStart: () => {},
    asyncEnd: (event) => console.log(event.method, new URL(event.url).host, event.status),
    error: () => {},
})
```

## Testing

`http.fake()` answers your application's requests in the test instead of the network, and records each one. Give it URL patterns: `*` matches anything, a pattern may match the end of a URL, and the first pattern that matches answers:

```ts
import { http } from 'mimarjs/http-client'
import { test } from 'app/tests/setup'

test('the profile shows the GitHub login', async (app) => {
    const github = http.fake({
        'api.github.com/users/*': http.response({ login: 'octocat', name: 'The Octocat', public_repos: 8 }),
        'api.stripe.com/*': http.response({ error: 'card_declined' }, 402),
        '*': http.response('Hello'),
    })

    const response = await app.get('/users/octocat')

    response.assertOk().assertJson({ login: 'octocat' })
    github.assertSentCount(1)
})
```

| Answer | Gives |
| --- | --- |
| `http.response(body?, status?, headers?)` | A response. Text and bytes are the body as they are; anything else is sent as JSON. The status defaults to 200. |
| `http.sequence([a, b, …], { whenEmpty? })` | Each answer in turn. After the last, `whenEmpty`, or the request fails the test. |
| `http.failedConnection(message?)` | A failure to connect: the request rejects with `ConnectionError` |
| `(request) => answer` | The answer a function chooses for the request, such as by its headers |

A request that no pattern matches gets an empty 200 response. Calling `http.fake()` again in the same test adds routes to the same fake.

Faked requests go through the client as real ones do: headers, retries, `throw()` and the tracing channel. They do not wait between retries; under a frozen clock (`app.freezeTime()`) the clock moves by each wait instead, so a test can check a backoff:

<!-- setup
import assert from 'node:assert/strict'
import { http } from 'mimarjs/http-client'
import { test } from 'app/tests/setup'
-->
```ts
// The route charges with http.retry(3, ['100ms', '200ms']).post('https://api.stripe.com/v1/charges', …)
test('a charge is retried after a server error', async (app) => {
    const start = app.freezeTime()
    const stripe = http.fake({
        'api.stripe.com/*': http.sequence([http.response({}, 500), http.failedConnection(), http.response({ id: 'ch_1' })]),
    })

    await app.post('/orders', { json: { total: 20 } })

    stripe.assertSentCount(3)
    assert.equal(app.clock.now().since(start).total('millisecond'), 300)
})
```

### Inspecting requests

The fake records every request, each retry included. `assertSent(check)` passes when `check` returns true for one of them; `assertNotSent(check)`, `assertSentCount(n)` and `assertNothingSent()` do what they say, and `sent(check?)` returns them. A request, in assertions and in route functions, has:

| Member | Is |
| --- | --- |
| `method`, `url` | The method, and the full URL with its query string |
| `headers`, `hasHeader(name, value?)` | Its headers |
| `body`, `text()`, `json<T>()` | The body as it would have been sent |
| `data()` | The fields: a JSON object's properties, or a form's or multipart body's text fields |
| `hasFile(field, filename?)` | Whether a multipart body attached a file under `field` |

<!-- setup
import { type HttpFake } from 'mimarjs/http-client'
declare const github: HttpFake
-->
```ts
github.assertSent((request) => request.method === 'POST' && request.hasHeader('X-Tenant', 'acme') && request.data().name === 'Taylor')
github.assertSent((request) => request.hasFile('report', 'q3.pdf'))
```

### Stray requests

To make sure a test fakes every request it makes, call `preventStrayRequests()`. A request that no pattern matches then fails the test, naming itself:

```text
The test sent POST https://api.stripe.com/v1/charges, which no http.fake() route matches, and stray requests are prevented. Add a route for it: http.fake({ 'api.stripe.com/v1/charges': http.response(…) }).
```

`preventStrayRequests: true` in `defineTests()` turns this on for every test, so no test reaches the network by accident. A test then fakes what it calls with `http.fake({ … })`.

The fake answers requests sent with `http`. A library that makes its own requests with `fetch` (an SDK, for example) is not faked: give it a client of yours, or replace it in the container in your tests.

## What it does not do

- It keeps no cookies between requests, and has no `withOptions` for proxies, client certificates or a private certificate authority. The ordinary client sends through Node's `fetch`, so `NODE_USE_ENV_PROXY=1` and `NODE_EXTRA_CA_CERTS` apply to it; a safe client connects directly, never through a proxy.
- It does not check that a response matches the type you give `json<T>()`.
- It does not log requests; subscribe to the tracing channel to.
- `http.safe()` does not let you allow a private address on purpose, and does not limit ports.

## Reference

From `mimarjs/http-client`:

| Name | What it does |
| --- | --- |
| `http` | The client every request starts from: `http.get()`, `http.withToken()`, `http.fake()` and the rest of this guide |
| `HttpClient` | The type of a configured client, such as `http.baseUrl(…)`. It has the same methods as `http`, except the ones for tests. |
| `HttpResponse` | A response to an outgoing request: `status`, `ok`, `headers`, `json()`, `text()`, `bytes()`, `stream()`, `events()` and `throw()` |
| `ServerSentEvent` | One event of `response.events()`, with `event`, `data`, `id` and `json()` |
| `HttpClientError`, `ConnectionError`, `TimeoutError`, `BlockedRequestError`, `ResponseTooLargeError` | The errors in [Error handling](#error-handling) |
| `StrayRequestError` | What a test fails with when a request matches no `http.fake()` route after `preventStrayRequests()` |
| `httpClientRequestChannel` | The tracing channel of [Watching requests](#watching-requests), as a value: `httpClientRequestChannel.subscribe(…)` instead of looking it up by name |
| `HttpClientManager` | The framework uses it: it holds an application's fake and transports. An application rarely needs it. |
| `HttpFake` | What `http.fake()` returns: the assertions and `sent()` of [Testing](#testing) |
| `FakeResponse`, `FailedConnection`, `ResponseSequence` | What `http.response()`, `http.failedConnection()` and `http.sequence()` return; build them with those functions rather than with `new` |
| `RecordedRequest` | A request the fake received, as `assertSent()` and route functions see it |

| Type | Describes |
| --- | --- |
| `HttpClientRequestEvent` | An attempt on the tracing channel: `method`, `url`, `headers`, `attempt` and `status` |
| `HttpRetryOptions` | The third argument of `retry()`: `when` |
| `HttpSafeOptions` | The argument of `safe()`: `maxResponseSize` |
| `HttpPoolOptions` | The second argument of `http.pool()`: `concurrency` |
| `HttpQueryOptions`, `HttpRequestOptions` | The options of `get()` and `head()`, and of `post()`, `put()`, `patch()` and `delete()`: see [Making requests](#making-requests) |
| `HttpRequestBase`, `NoBody`, `JsonBody`, `FormBody`, `MultipartBody`, `RawBody` | The parts those options are built from: one body at most, in one of these forms |
| `MultipartValue`, `ParameterValue` | A value of a multipart body (text, `Blob` or `File`), and of a `query` parameter |
| `FakeAnswer`, `FakeRoute`, `FakeRoutes` | What a fake route answers with, and the routes of `http.fake()` |

## Coming from Laravel

`Http::get()` is `http.get()`, and the client is immutable as Laravel's pending requests are not: `http.withToken()` returns a new client. `throw()` is chosen before the request is sent, or called on the response. A response's body is read with `await`, because it may still be arriving. `Http::pool()` takes a function per request. `Http::fake()`, `Http::response()`, `Http::sequence()`, `Http::failedConnection()`, `assertSent` and `preventStrayRequests` work as in Laravel, except that a request no pattern matches gets an empty response instead of reaching the network. `http.safe()` has no Laravel counterpart.
