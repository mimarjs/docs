# Authorization

A policy groups what users may do with one model: view a post, update it, delete it. Each ability is a function of the signed-in user and the record. You check one by passing the function itself, `authorize(PostPolicy.update, post)`, not a string. A misspelled ability or a wrong record is therefore a compile error. Authorization cannot be forgotten on input either: an [input](validation.md) does not validate until it says who may send it.

```ts
import { allowGuests, definePolicy, deny, denyAsNotFound } from 'mimarjs/auth'
import type { Post } from 'app/models/post'
import type { User } from 'app/models/user'

export const PostPolicy = definePolicy({
    // Anyone may read a published post; a draft is for its author, and for anyone else it does not exist.
    view: allowGuests((user, post: Post) => post.isPublished() || user?.id === post.userId || denyAsNotFound()),
    create: (user: User) => user.hasVerifiedEmail() || deny('Verify your email address before you write.'),
    update: (user: User, post: Post) => user.id === post.userId || denyAsNotFound(),
    delete: (user: User, post: Post) => user.id === post.userId || deny('Only the author can delete a post.'),
})
```

```ts
import { authorize, can } from 'mimarjs/auth'
import { type HttpRequest, json, noContent } from 'mimarjs/http'
import { input, v } from 'mimarjs/validation'
import { Post } from 'app/models/post'
import { PostPolicy } from 'app/policies/post-policy'

const UpdatePost = (post: Post) =>
    input({ title: v.string().required().max(200) }).authorize(() => can(PostPolicy.update, post))

export async function update(request: HttpRequest<{ post: string }>) {
    const post = await Post.fromRoute(request, 'post')
    await authorize(PostPolicy.update, post)
    await post.update(await request.validate(UpdatePost(post)))
    return json({ data: post })
}

export async function destroy(request: HttpRequest<{ post: string }>) {
    const post = await Post.fromRoute(request, 'post')
    await authorize(PostPolicy.delete, post)
    await post.delete()
    return noContent()
}
```

`authorize()` returns when the user may, and throws when they may not:

| The ability returns | The response |
| --- | --- |
| `true`, or `allow()` | The handler goes on |
| `false` | 403, "This action is unauthorized." |
| `deny('Only the author can delete a post.')` | 403 with that message |
| `denyAsNotFound()` | 404, the same as for a record that does not exist |
| Anything, for a guest, when the ability does not allow guests | The login page, or 401 for JSON |

## Writing a policy

A policy lives in `app/policies/`, one for each model: `app/policies/post-policy.ts` exports `PostPolicy`. `npx mimar make:policy Post` writes one with the usual abilities: `viewAny`, `view`, `create`, `update` and `delete`. `make:model Post --policy` writes the model and its policy together.

An ability takes the user first, then the records it is about, and returns a boolean or a decision, or a promise of either. Name abilities as you like. Laravel's names are the convention, and other names (`publish`, `archive`) are fine.

A check that several abilities share is a plain function above the policy:

<!-- setup
import { definePolicy, deny, denyAsNotFound } from 'mimarjs/auth'
import type { Post } from 'app/models/post'
import type { User } from 'app/models/user'
-->
```ts
const owns = (user: User, post: Post) => user.id === post.userId

export const PostPolicy = definePolicy({
    update: (user: User, post: Post) => owns(user, post) || denyAsNotFound(),
    delete: (user: User, post: Post) => owns(user, post) || deny('Only the author can delete a post.'),
})
```

An ability can take more than one record. "May this user delete this comment under this post" is `delete: (user: User, comment: Comment, post: Post) => …`, called as `authorize(CommentPolicy.delete, comment, post)`. The types check that the records match.

Abilities that concern no model, such as "may see the admin dashboard", go in a policy of their own: `AdminPolicy.viewDashboard`.

## 403 or 404

`deny()` says "you may not". That is right when the user can see the record, such as somebody else's published post. For a record the user should not know about, such as another user's draft or another team's invoice, answer with `denyAsNotFound()`. The 404 is the same as for an id that does not exist, so a response cannot confirm that the record is there. Load the record first, then authorize, and both cases end in the same 404.

When a record belongs to the user by its very nature, find it through the user and skip the policy. With `user.related('apiTokens').fromRoute(request, 'token')`, another user's token is simply not found.

## Guests

An ability never runs for a guest unless it says it may. When nobody is signed in:

- `authorize()` sends the guest to sign in, or answers 401 for JSON.
- `can()` returns `false` without calling the ability.

An ability that should decide for guests too is wrapped in `allowGuests()`, and its user is `User | null`:

<!-- setup
import { allowGuests, definePolicy } from 'mimarjs/auth'
import type { Post } from 'app/models/post'
definePolicy({
/* sample */
})
-->
```ts
view: allowGuests((user, post: Post) => post.isPublished() || user?.id === post.userId),
```

A function whose user may be `null` but that is not wrapped is a type error that tells you to wrap it. The type of the user and the way the ability is called therefore always agree.

## Before every ability

`before` runs ahead of every ability of its policy, for a signed-in user. It receives the user and the name of the ability:

- Return `true` to allow.
- Return `false` to deny.
- Return nothing to let the ability decide.

<!-- setup
import { definePolicy } from 'mimarjs/auth'
import type { Post } from 'app/models/post'
import type { User } from 'app/models/user'
-->
```ts
export const PostPolicy = definePolicy({
    before(user: User, ability) {
        if (user.isAdmin() && ability !== 'delete') return true
    },
    update: (user: User, post: Post) => user.id === post.userId,
    delete: (user: User, post: Post) => user.id === post.userId,
})
```

`before` is not an ability: `authorize(PostPolicy.before)` does not compile. It does not run for guests.

## Inputs

Every input says who may send it, and `request.validate()` checks that before it reads a single field. A sender who may not send learns nothing about which fields would have passed. Pass a check that returns a boolean or a decision:

| Authorizer | Who may send |
| --- | --- |
| `anyone` | Everyone: a sign-up form, a contact form |
| `authenticated` | Signed-in users |
| `() => can(PostPolicy.create)` | Whoever the ability allows |
| `(request, values) => …` | Your own check, with the request and the submitted values |

An input made without `.authorize()` cannot be passed to `request.validate()` (a type error), and an application whose inputs lack one does not boot.

In a handler that loads a record, call `authorize()` before validating, as `update` does above. The response is then the policy's own decision, 403 or 404. The input's check stays in place for any other handler that uses it.

## In views

`can()` resolves to a boolean, for showing or hiding a link. A view is synchronous, so ask in the handler and pass the answer:

<!-- setup
import { authorize, can } from 'mimarjs/auth'
import { type HttpRequest, view } from 'mimarjs/http'
import { html } from 'mimarjs/view'
import { Post } from 'app/models/post'
import { PostPolicy } from 'app/policies/post-policy'
const pages = { show: (props: { post: Post; canEdit: boolean }) => html`<h1>${props.post.title}</h1>` }
-->
```ts
export async function show(request: HttpRequest<{ post: string }>) {
    const post = await Post.fromRoute(request, 'post')
    await authorize(PostPolicy.view, post)
    return view(pages.show, { post, canEdit: await can(PostPolicy.update, post) })
}
```

Hiding a link is a courtesy. The route that the link points to still authorizes.

## Testing

Test each ability through the routes that use it. For every route that changes or shows a user's data:

1. A guest is sent to sign in.
2. Another user gets 403, or 404 for what they may not know about.
3. Invalid input is refused.
4. The owner gets the work done.

<!-- setup
import { posts } from 'app/database/factories/post'
import { users } from 'app/database/factories/user'
import { test } from 'app/tests/setup'
-->
```ts
test('another user may not edit a post', async (app) => {
    const [author, other] = [await app.create(users), await app.create(users)]
    const published = await app.create(posts, { userId: author.id })
    const draft = await app.create(posts, { userId: author.id, publishedAt: null })
    ;(await app.actingAs(other).get(`/posts/${published.slug}/edit`)).assertForbidden()
    ;(await app.actingAs(other).get(`/posts/${draft.slug}/edit`)).assertNotFound()
    ;(await app.actingAs(author).get(`/posts/${draft.slug}/edit`)).assertOk()
})
```

To ask a policy directly, outside a request, use `await app.asUser(user, () => can(PostPolicy.update, post))`.

## Reference

| Function | Does |
| --- | --- |
| `definePolicy({ before?, ...abilities })` | A policy: its abilities, without `before` |
| `authorize(ability, ...records)` | Returns, or throws `AuthorizationError` (403 or 404), or `AuthenticationError` for a guest |
| `can(ability, ...records)` | Whether the user may: `true` or `false` |
| `allow()` | Allows; `true` does the same |
| `deny(message?)` | 403, with a message the user sees |
| `denyAsNotFound()` | 404 |
| `allowGuests(ability)` | Lets an ability decide for guests, with a `null` user |
| `anyone`, `authenticated` | Authorizers for inputs, from `mimarjs/validation` |
| `AuthorizationError` | The 403 (or 404) `authorize()` throws; its `decision` holds the `Decision` that denied |

From `mimarjs/auth`, the types:

| Type | Describes |
| --- | --- |
| `Ability` | An ability: a function of the user and then the records it is about, returning a `Verdict` or a promise of one |
| `Verdict` | What an ability returns: `true`, `false` or a `Decision` |
| `Decision` | A verdict that says more than yes or no: `allowed`, a `message` and a `status` (403, or 404 for `denyAsNotFound()`). `allow()`, `deny()` and `denyAsNotFound()` make one |
| `Policy` | What `definePolicy()` returns: the abilities, without `before` |
| `PolicyShape` | What `definePolicy()` accepts: every key is an ability, except `before`, which is a `Before` |
| `Before` | The type of `before(user, ability)`: it returns `true`, `false`, a `Decision` or nothing |
| `GuestAbility` | An ability wrapped in `allowGuests()`, whose user is `User \| null` |
| `AllowsGuests` | The mark `allowGuests()` puts on an ability. You do not write it |
| `Subjects` | The records an ability takes after the user: the type of `authorize()`'s remaining arguments |
| `GuestsMustBeWrapped` | The type behind the error that tells you to wrap an ability that accepts `null` in `allowGuests()` |

## Coming from Laravel

| Laravel | Mimar |
| --- | --- |
| `class PostPolicy` with methods | `definePolicy({ … })` with functions |
| `Gate::authorize('update', $post)`, `$this->authorize(…)` | `authorize(PostPolicy.update, post)` |
| `Gate::allows('update', $post)`, `$user->can(…)` | `can(PostPolicy.update, post)` |
| `Response::deny('…')`, `Response::denyAsNotFound()` | `deny('…')`, `denyAsNotFound()` |
| `?User $user` in a policy method | `allowGuests((user, post) => …)` |
| `before()` | `before(user, ability)` |
| `FormRequest::authorize()` | `input(…).authorize(…)`, which every input must have |
| `@can` in Blade | A boolean from `can()` in the handler, passed to the view |

There is no `Gate::define` with string names, no policy auto-discovery and no mapping of models to policies. You import a policy where it is used, so "find usages" shows every check.

## What it does not do

- **Answers are not cached.** Each `authorize()` and `can()` calls the ability again. An ability that queries the database runs its query each time.
- **No roles or permissions tables.** A role is a column on your user and a check in `before` or in an ability.
