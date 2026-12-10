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

<!-- setup
import { can } from 'mimarjs/auth'
import { anyone, authenticated, input, v } from 'mimarjs/validation'
import { PostPolicy } from 'app/policies/post-policy'
const shape = { amount: v.number().required() }
void [
/* sample */
]
-->
```ts
input(shape).authorize(anyone),               // a sign-up form, a contact form
input(shape).authorize(authenticated),        // any signed-in user
input(shape).authorize(() => can(PostPolicy.create)),   // whoever the policy allows (Authorization)
input(shape).authorize((request, values) => values.amount < 100 || { allowed: false, message: 'Ask an admin.' }),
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
| `v.array(rule)`, `v.object(shape)`, `v.record(rule)` | Nested input; arrays take `min`, `max`, `length`, `distinct`; records take `maxKeys` |
| `v.password()` | A `Password` value, at least 8 characters or the application's [password defaults](#password-defaults), that cannot be logged or sent as JSON ([Hashing](hashing.md)); `min`, `letters`, `mixedCase`, `numbers`, `symbols`, `confirmed` |
| `v.file()` | An upload: `maxSize`, `mimes`, `extensions`, `image`, `dimensions` ([File uploads](uploads.md)) |
| `v.json()`, `v.any()` | Anything, unchecked |

On every rule: `required`, `sometimes`, `check(fn)` (return a message to fail; may be async), `rule(name)` (a [rule a provider registered](#rules-by-name)), `message`, `label`, `requiredIf`, `requiredUnless`, `requiredWith`, `requiredWithout`, `prohibitedIf`, `excludeIf`. A second `min` or `max` replaces the first: `v.password().min(1)` takes a password of any length, for a sign-in form.

Two rules check the database through a [model](models.md#validation-rules): `unique(User, 'email')` on strings and numbers fails when a row already holds the value (`{ ignore: user }` when editing that row, `{ where: (query) => query.where('teamId', team.id) }` to count only some rows), and `exists(Team)` fails when no row does.

Form and query input is text, so numbers, booleans and dates are read from text; JSON input is taken as it is.

## Inputs tied to a model

`input({ fills: Post }, { ... })` takes the model first: a key that is not one of the model's columns does not compile, so a renamed column shows up as an error here.

```ts
import { anyone, input, v } from 'mimarjs/validation'
import { Post } from 'app/models/post'

export const UpdatePost = input({ fills: Post }, {
    title: v.string().required().max(255),
    body: v.string(),
}).authorize(anyone)
```

## Messages

```ts
import { anyone, input, v } from 'mimarjs/validation'

v.string().required().max(255).message({ max: 'Keep the title short.' })
v.string().required().label('e-mail address')     // "The e-mail address field is required."

input({
    title: v.string().required(),
    startsAt: v.instant().required(),
    endsAt: v.instant().required(),
})
    .messages({ 'title.required': 'Give the post a title.' })
    .refine((values) => (Temporal.Instant.compare(values.endsAt, values.startsAt) < 0 ? { endsAt: 'The end comes after the start.' } : undefined))
    .authorize(anyone)
```

Two more settings on an input: `.errorBag('login')` names the error bag, for a page with several forms (`errors.first('email', 'login')` reads it), and `.stopOnFirstFailure()` reports only the first failing field.

Failures raised by hand use the same shape: `throw ValidationError.withMessages({ email: 'These credentials do not match our records.' })`.

## Messages in other languages

The messages are English until a service provider registers them in another language. `APP_LOCALE` chooses which, as it does for [`t()`](views.md#translations):

```ts
import { defineProvider } from 'mimarjs'

export const AppServiceProvider = defineProvider({
    name: 'app',
    register(app) {
        app.validation().messages('fr', {
            required: 'Le champ :attribute est obligatoire.',
            email: 'Le champ :attribute doit être une adresse e-mail valide.',
            'max.string': 'Le champ :attribute ne doit pas dépasser :max caractères.',
            summary: ':message (et :count autre erreur)',
            summaryPlural: ':message (et :count autres erreurs)',
            unauthorized: "Cette action n'est pas autorisée.",
        })
    },
})
```

The keys are the ones in `english`: a rule's name, with the kind after a dot for the size rules (`min.string`, `max.array`), and three that are not rules: `summary` and `summaryPlural` (the "(and 1 more error)" of a failure's message) and `unauthorized` (a refused sender's 403). A message the locale lacks is the English one, so a catalogue can be added to bit by bit. With `APP_LOCALE=fr-CA`, messages registered for `fr-CA` come first, then those for `fr`. Messages registered for `en` change the built-in English wording. A later provider's messages replace an earlier one's, key by key, and messages on a rule or an input still win over all of them.

`:attribute` is the field's key in words, or its `label()`. Labels are not translated: give a field a `label()` in the application's language when its key does not read well.

## Password defaults

Every form that sets a password should ask for the same strength. A service provider says what that is, and `v.password()` checks it instead of 8 characters:

<!-- setup
import { defineProvider } from 'mimarjs'
import { v } from 'mimarjs/validation'
-->
```ts
export const AppServiceProvider = defineProvider({
    name: 'app',
    register(app) {
        app.validation().passwords(() =>
            app.config.app.environment === 'production' ? v.password().min(12).mixedCase().numbers() : v.password(),
        )
    },
})
```

A registration or reset form's `v.password().required().confirmed()` then needs 12 characters, both cases and a number in production. Its own `confirmed()`, and any `check()` or `rule()`, still run. The function runs once, when the provider registers, and the last provider to set defaults wins, so the application's provider has the last word over a package's.

A rule that sets its own strength, with `min`, `letters`, `mixedCase`, `numbers` or `symbols`, checks only what it says. That is what keeps a sign-in form working: its `v.password().required().min(1)` takes any password, so a user whose password was chosen before the defaults grew stronger can still sign in. Do the same for a field that asks for the current password, such as on a form that deletes the account.

## Rules by name

A check used across an application, or shipped by a package, is registered once under a name. A service provider registers it with its message, and declares its name and the type of value it checks:

<!-- setup
import { defineProvider } from 'mimarjs'
-->
```ts
declare module 'mimarjs/validation' {
    interface CustomRules {
        vatNumber: string
    }
}

export const VatServiceProvider = defineProvider({
    name: 'vat',
    register(app) {
        app.validation()
            .rule('vatNumber', {
                message: 'The :attribute field must be a VAT number.',
                passes: (value) => /^[A-Z]{2}[0-9A-Z]{8,12}$/.test(value),
            })
            .messages('fr', { vatNumber: 'Le champ :attribute doit être un numéro de TVA.' })
    },
})
```

An input uses it with `rule(name)`:

```ts
import { anyone, input, v } from 'mimarjs/validation'

export const UpdateCompany = input({
    name: v.string().required(),
    vat: v.string().required().rule('vatNumber'),
}).authorize(anyone)
```

The declaration is what lets `rule('vatNumber')` compile, and only on a rule of the value it checks: `v.number().rule('vatNumber')` does not. `passes` runs on a present value, once the field has been read as its type, and may be async. When it returns false, the field fails with the rule's message, which `.message({ vatNumber: … })`, an input's `.messages({ 'vat.vatNumber': … })` and the messages of the application's language can change. That is the difference from `check()`, whose message is fixed where it is written: use `check()` for a check one form needs, and a named rule for one that is shared, translated or replaced.

A rule's name is letters and digits, and not the name of a built-in rule. A later provider's rule of the same name replaces the earlier one, so the application can replace a package's rule with its own. A rule whose name is declared but that no provider registered, because the package's provider is not in `withProviders`, fails when it first runs, with an error that names it.

## Query strings

<!-- setup
import type { HttpRequest } from 'mimarjs/http'
import { v } from 'mimarjs/validation'
declare const request: HttpRequest
async function handler() {
/* sample */
}
-->
```ts
const { page, sort } = await request.query({ page: v.number().integer().min(1), sort: v.enum(['new', 'top']) })
```

Reading is authorized by the route, so there is no `authorize` step. An invalid optional field becomes `null`, so a mangled link still loads; an invalid required field answers 400.

## Precognition

A client that sends `Precognition: true` (Laravel Precognition, Inertia's `<Form>`) gets the validation result alone: 204 when the input passes, 422 with the errors when it does not. The handler stops at `request.validate()`, before it changes anything. `Precognition-Validate-Only: email,name` limits the check to those fields, for validating as the user types.

## Validating other data

`await StorePost.validate(data)` validates data that did not come from a request; `validate(shape, data)` does the same without an input. Any [Standard Schema](https://standardschema.dev) works in place of a shape: `input(zodSchema).authorize(anyone)`.

## Reference

From `mimarjs/validation`:

| Name | What it does |
| --- | --- |
| `isInput(value)` | Whether a value is an input made by `input()`. |
| `isUnauthorizedInput(value)` | Whether a value is an input that has no `.authorize(...)` yet. The framework checks this at boot, so an input that does not say who may send it fails before the first request. |
| `validateQuery(shape, query)` | What `request.query()` does, for a `URLSearchParams` you already have: an invalid optional field becomes `null`, an invalid required one answers 400. |
| `PrecognitionSuccess` | Thrown by `request.validate()` when a Precognition request passed, and answered as 204. The framework handles it; an application does not throw or catch it. |
| `isRule(value)` | Whether a value is a rule made by `v`. |
| `isStandardSchema(value)` | Whether a value is a Standard Schema (Zod, Valibot, ArkType), which `input()` accepts in place of a shape. |
| `english` | The built-in messages, by rule name, with `:attribute` placeholders. Read it to see the wording you can override. |
| `attributeName(path)` | How a field is named in messages: `publishedAt` is "published at"; `tags.0` stays `tags.0`. |
| `presenceKey` | For a model or a package that answers database rules: the key a model class implements so that `unique()` and `exists()` can ask it about a column. Every model already does. |
| `ValidationRegistry` | What the application's providers registered: the rules by name, the messages in the application's locale (`catalogue()`) and the password defaults. The application makes it at startup and rules read it; an application rarely needs it. |

| Type | Describes |
| --- | --- |
| `Input<T>` | An input that cannot be validated until `.authorize(...)` is called: the result of `input()`. |
| `AuthorizedInput<T>` | An input that says who may send it: what `request.validate()` takes. Its `validate(data)` checks data that did not come from a request. |
| `Authorizer<T>` | A check that says who may send an input: `anyone`, `authenticated` or `(request, values) => ...`. |
| `Denial` | A refusal that says more than no: `{ allowed: false, message?, status?: 403 \| 404 }`. |
| `Rule<T, R, S>` | Any rule from `v`: `T` is the value, `R` whether it is required, `S` whether the key may be left out. |
| `AnyRule` | A rule of any kind, for a function that takes any rule. |
| `StringRule`, `NumberRule`, `BooleanRule`, `TemporalRule`, `ArrayRule`, `RecordRule`, `PasswordRule`, `FileRule` | The rules `v.string()`, `v.number()` and the others return, with their methods. Import one to type a helper that returns a rule. |
| `RuleMessage` | What `.message(...)` takes: one text, or texts by rule name. |
| `Messages` | Texts by rule name, as `english` holds them. |
| `Source` | Where a value came from, which decides how a rule reads it: `'form'`, `'query'`, `'json'` or `'data'`. A form or query sends only text, so a number rule converts `'3'`, where JSON must send `3`. |
| `RuleOutput<R>` | The value a rule gives: its type, or that type or `null` when the rule is not required. |
| `Shape` | An object of rules, what `input()` and `validate()` take. |
| `Output<S>` | The validated value of a shape: its keys, typed by their rules. |
| `StandardSchemaV1` | The Standard Schema interface that every rule and input implements, so other libraries can use them. |
| `PresenceSource`, `Presence`, `PresenceOptions` | For a package that answers database rules itself: a class that implements `presenceKey`, its answer for one column, and the `ignore` and `constrain` options it receives. |
| `UniqueOptions<M>` | The options of `unique()`: `ignore` (the row being edited) and `where` (which rows count). |
| `ValidationRegistrar` | What `app.validation()` gives a provider: `rule(name, rule)`, `messages(locale, messages)` and `passwords(() => rule)`. |
| `CustomRules` | The rules registered by name, with the value each checks. A provider adds to it with `declare module 'mimarjs/validation'`. |
| `CustomRule<T>` | A rule registered by name: its English `message`, and `passes(value)`. |
| `CustomRuleName`, `CustomRuleFor<T>` | The names declared in `CustomRules`, and those of them that check a value of type `T`: what `rule(name)` takes. |

## Coming from Laravel

`input()` is a Form Request: `authorize()` and `rules()` in one value, with the rules as methods instead of strings (`'required|max:255'` is `v.string().required().max(255)`). The validated values are typed, and there is no `$request->input()`: a handler reads only what it validated.

`Password::defaults()` in a provider is `app.validation().passwords()`, and `v.password()` is the `Password::defaults()` rule. A rule object or `Validator::extend()` shared across an application is `app.validation().rule()`, and `lang/fr/validation.php` is `app.validation().messages('fr', …)`.
