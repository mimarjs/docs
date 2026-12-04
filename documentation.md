# Mimar documentation

The guides for this version of Mimar. Each guide covers one feature: what it is for, the smallest complete example, the common tasks, and a reference table.

| Guide | Covers |
| --- | --- |
| [Installation](installation.md) | Requirements, creating and running an application |
| [Directory structure](structure.md) | Where each kind of file goes, and importing your own files as `app/…` |
| [Application setup and lifecycle](lifecycle.md) | `bootstrap/app.ts`, the boot order, startup checks, serving and stopping |
| [Configuration](configuration.md) | The environment, `config/` files, `config()` |
| [The service container](container.md) | `singleton`, `bind`, `instance`, `resolve` |
| [Service providers](providers.md) | `defineProvider` and its `config`, `register` and `boot` hooks |
| [Routing](routing.md) | Route files, paths, resources, groups, links made from handlers |
| [Requests](requests.md) | What a handler receives |
| [Responses](responses.md) | JSON, redirects, streams, files, and what JSON sends |
| [Middleware](middleware.md) | `defineMiddleware`, the stacks, the built-in middleware |
| [Validation](validation.md) | Inputs, rules, failures for forms and JSON, Precognition |
| [Session](session.md) | Session values, flash data, drivers, encrypted cookies |
| [CSRF protection](csrf.md) | How forms from other sites are refused |
| [Rate limiting](rate-limiting.md) | `throttle()` on routes, `rateLimit` for anything else |
| [Views](views.md) | Server-rendered HTML with `html`, forms, head tags, translations |
| [File uploads](uploads.md) | Validating and keeping uploaded files |
| [Error handling](errors.md) | `abort`, how errors become responses, error pages, maintenance mode |
| [Console commands](console.md) | `defineCommand`, arguments and flags, the io object |
| [Logging](logging.md) | Structured logs, channels, levels, redaction |
| [Testing](testing.md) | One application per test, requests, assertions, time |
