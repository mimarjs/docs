# Validation

A handler reads input through validation. An input is a shape of rules plus a statement of who may send it; `request.validate()` returns the values, typed by their rules, or stops the request with the errors.

```ts
import { type HttpRequest, json } from 'mimarjs/http'
import { anyone, input, v } from 'mimarjs/validation'

export const StorePost = input({
    title: v.string().required().max(255),
    body: v.string().required(),
    publishedAt: v.instant(),
    tags: v.array(v.string().max(30)).max(5),
}).authorize(anyone)

export async function store(request: HttpRequest) {
    const post = await request.validate(StorePost)
    // post.title: string, post.publishedAt: Temporal.Instant | null, post.tags: string[] | null
    return json({ data: post }, 201)
}
```

Keep an input in the handler file that uses it, and name it after what it does: `StorePost`, `UpdateProfile`, `SignGuestbook`. When several handlers share one, move it to `app/http/inputs/`, one file per input. Export an input when a page needs its type ([typed forms](inertia.md#forms)).

## What a failure does

| The request came from | It gets |
| --- | --- |
| A browser form | A redirect back to the form (303), with the errors and the input flashed to the session. Password fields are never flashed. |
| A JSON client (`Accept: application/json`, or an `api` route) | 422 with `{ "message": "…", "errors": { "title": ["The title field is required."] } }`, Laravel's shape |
| A Precognition request | 422 with the errors, or 204 when the input passes; the handler does not run (see below) |

The message is the first error, followed by "(and 2 more errors)" when there are more. Show the errors and the old input in the form with `errors.first('title')` and `old('title')` ([Views](views.md)).

## Who may send it

An input cannot be validated until it says who may send it. That is the first thing a reviewer reads:

<!-- snippet -->
```ts
input({ ... }).authorize(anyone)               // a sign-up form, a contact form
input({ ... }).authorize(authenticated)        // any signed-in user
input({ ... }).authorize(() => can(PostPolicy.create))   // whoever the policy allows (Authorization)
input({ ... }).authorize((request, values) => values.amount < 100 || { allowed: false, message: 'Ask an admin.' })
```

A refusal answers 403 ("This action is unauthorized.", or your message); `{ allowed: false, status: 404 }` hides that the record exists. [Authorization](authorization.md) covers policies.

## Rules

Every field is optional unless it is `.required()`: blank or missing input becomes `null`, and the type says so. `.sometimes()` lets the key be left out entirely (for PATCH: absent means "leave it", `null` means "clear it"). Strings are trimmed.

| Rule | Methods |
| --- | --- |
| `v.string()` | `min`, `max`, `length`, `email`, `url`, `uuid`, `ulid`, `ip`, `alpha`, `alphaNum`, `alphaDash`, `regex`, `startsWith`, `endsWith`, `in`, `notIn`, `lowercase`, `uppercase`, `trim(false)`, `confirmed`, `same`, `different`, `timezone`, `hexColor`, `json` |
| `v.number()` | `min`, `max`, `between`, `integer`, `positive`, `multipleOf`, `gt`, `gte`, `lt`, `lte` (another field), `digits`, `in` |
| `v.boolean()` | `accepted`, `declined` |
| `v.date()`, `v.instant()`, `v.time()` | A `Temporal.PlainDate` from `2026-06-01`, a `Temporal.Instant` from an ISO 8601 time with its offset (`2026-06-01T09:30:00Z`), a `Temporal.PlainTime` from `09:30` or `09:30:15`. Other text, and dates that do not exist (`2026-02-30`), fail. `after`, `afterOrEqual`, `before`, `beforeOrEqual` (a value or another field), `past`, `future` |
| `v.enum(['draft', 'published'])`, `v.literal('yes')` | One of the values, typed as their union |
| `v.array(rule)`, `v.object(shape)`, `v.record(rule)` | Nested input; arrays take `min`, `max`, `length`, `distinct` |
| `v.password()` | A `Password` value, at least 8 characters, that cannot be logged or sent as JSON ([Hashing](hashing.md)); `min`, `letters`, `mixedCase`, `numbers`, `symbols`, `confirmed` |
| `v.file()` | An upload: `maxSize`, `mimes`, `extensions`, `image`, `dimensions` ([File uploads](uploads.md)) |
| `v.json()`, `v.any()` | Anything, unchecked |

On every rule: `required`, `sometimes`, `check(fn)` (return a message to fail; may be async), `message`, `label`, `requiredIf`, `requiredUnless`, `requiredWith`, `requiredWithout`, `prohibitedIf`, `excludeIf`. A second `min` or `max` replaces the first: `v.password().min(1)` takes a password of any length, for a sign-in form.

Two rules check the database through a [model](models.md#validation-rules): `unique(User, 'email')` on strings and numbers fails when a row already holds the value (`{ ignore: user }` when editing that row), and `exists(Team)` fails when no row does.

Form and query input is text, so numbers, booleans and dates are read from text; JSON input is taken as it is.

## Messages

<!-- snippet -->
```ts
v.string().required().max(255).message({ max: 'Keep the title short.' })
v.string().required().label('e-mail address')     // "The e-mail address field is required."

input({ ... })
    .messages({ 'title.required': 'Give the post a title.' })
    .refine((values) => (values.endsAt < values.startsAt ? { endsAt: 'The end comes after the start.' } : undefined))
    .authorize(anyone)
```

Failures raised by hand use the same shape: `throw ValidationError.withMessages({ email: 'These credentials do not match our records.' })`.

## Query strings

<!-- snippet -->
```ts
const { page, sort } = await request.query({ page: v.number().integer().min(1), sort: v.enum(['new', 'top']) })
```

Reading is authorized by the route, so there is no `authorize` step. An invalid optional field becomes `null`, so a mangled link still loads; an invalid required field answers 400.

## Precognition

A client that sends `Precognition: true` (Laravel Precognition, Inertia's `<Form>`) gets the validation result alone: 204 when the input passes, 422 with the errors when it does not. The handler stops at `request.validate()`, before it changes anything. `Precognition-Validate-Only: email,name` limits the check to those fields, for validating as the user types.

## Validating other data

`await StorePost.validate(data)` validates data that did not come from a request; `validate(shape, data)` does the same without an input. Any [Standard Schema](https://standardschema.dev) works in place of a shape: `input(zodSchema).authorize(anyone)`.

## Coming from Laravel

`input()` is a Form Request: `authorize()` and `rules()` in one value, with the rules as methods instead of strings (`'required|max:255'` is `v.string().required().max(255)`). The validated values are typed, and there is no `$request->input()`: a handler reads only what it validated.
