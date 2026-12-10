// What the welcome page says. Every claim and every code sample here is taken from the guides, the base application and
// the React starter kit: change them together.

export const sections = [
    { id: 'framework', title: 'The framework' },
    { id: 'laravel', title: 'Inspired by Laravel' },
    { id: 'familiar', title: 'Routing and models' },
    { id: 'inertia', title: 'Inertia' },
    { id: 'database', title: 'Database' },
    { id: 'security', title: 'Security' },
    { id: 'validation', title: 'Validation and testing' },
    { id: 'agents', title: 'Agents' },
    { id: 'no-build', title: 'No build step' },
    { id: 'faq', title: 'FAQ' },
] as const

export const featureGroups = [
    {
        title: 'Requests and pages',
        features: [
            { title: 'Routing', text: 'Handlers, middleware, resource routes and typed links.', guide: 'routing' },
            { title: 'Validation', text: 'Typed inputs: a handler reads only the values it validated.', guide: 'validation' },
            { title: 'Inertia', text: 'React pages with server-side rendering, and no API to write.', guide: 'inertia' },
            { title: 'Views', text: 'HTML from typed functions, for the pages that need no React.', guide: 'views' },
        ],
    },
    {
        title: 'Data',
        features: [
            { title: 'Models', text: 'Typed columns, relationships, hooks and route keys.', guide: 'models' },
            { title: 'Query builder', text: 'Joins, subqueries and aggregates that return typed rows.', guide: 'queries' },
            { title: 'Migrations', text: 'One schema API for SQLite, PostgreSQL, MySQL and MariaDB.', guide: 'migrations' },
            { title: 'Factories and seeders', text: 'Believable rows for your tests and for development.', guide: 'factories' },
        ],
    },
    {
        title: 'Users',
        features: [
            {
                title: 'Authentication',
                text: 'Sessions, sign-in and registration, with the pages in the React starter kit.',
                guide: 'authentication',
            },
            { title: 'Authorization', text: 'Policies that say who may do what, and why not.', guide: 'authorization' },
            { title: 'Email verification', text: 'Signed links, and routes only verified users reach.', guide: 'verification' },
            { title: 'Password reset', text: 'Reset links by mail that never reveal an account.', guide: 'passwords' },
            {
                title: 'Social login',
                text: 'Sign-in with GitHub, Google, Microsoft, Facebook, X, LinkedIn, GitLab, Bitbucket and Slack, checked end to end.',
                guide: 'socialite',
            },
        ],
    },
    {
        title: 'Digging deeper',
        features: [
            { title: 'Console', text: 'Your own commands, and generators such as make:model.', guide: 'console' },
            { title: 'Rate limiting', text: 'Throttle routes, sign-in attempts and anything else.', guide: 'rate-limiting' },
            { title: 'File uploads', text: 'Files validated like any other field, already on disk.', guide: 'uploads' },
            { title: 'Encryption and hashing', text: 'AES-256-GCM with your app key; Argon2id for passwords.', guide: 'encryption' },
        ],
    },
] as const

export const code = {
    routes: `
import { authenticate } from 'mimarjs/auth'
import type { Router } from 'mimarjs/routing'
import * as posts from 'app/http/handlers/posts'

export default (route: Router) => {
    route.get('/posts', posts.index)
    route.get('/posts/{post}', posts.show)

    route.group({ middleware: [authenticate()] }, (route) => {
        route.post('/posts', posts.store)
        route.delete('/posts/{post}', posts.destroy)
    })
}`,
    model: `
import { belongsTo, column, hasMany, Model } from 'mimarjs/model'
import { Comment } from 'app/models/comment'
import { User } from 'app/models/user'

export class Post extends Model('posts', {
    id: column.id(),
    userId: column.foreignId(),
    title: column.string(),
    body: column.text(),
    votes: column.integer().default(),
    publishedAt: column.timestamp().nullable(),
    ...column.timestamps(),
}) {
    override relations() {
        return {
            user: belongsTo(() => User),
            comments: hasMany(() => Comment),
        }
    }

    isPublished(): boolean {
        return this.publishedAt !== null
    }
}`,
    render: `
import type { HttpRequest } from 'mimarjs/http'
import { inertia } from 'mimarjs/inertia'
import { Post } from 'app/models/post'

export async function show(request: HttpRequest<{ post: string }>) {
    const post = await Post.fromRoute(request, 'post')

    return inertia.render('Posts/Show', { post })
}`,
    page: `
import { Head, Link } from '@inertiajs/react'
import { routes } from 'app/generated/routes'
import type { show } from 'app/http/handlers/posts'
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
}`,
    deferred: `
import type { HttpRequest } from 'mimarjs/http'
import { inertia } from 'mimarjs/inertia'
import { Post } from 'app/models/post'

export async function show(_request: HttpRequest) {
    return inertia.render('Dashboard', {
        latest: await Post.query().latest().limit(5).get(),
        popular: inertia.defer(() => Post.query().limit(10).get()),
        drafts: inertia.defer(
            () => Post.query().whereNull('publishedAt').get(),
            { group: 'drafts' },
        ),
    })
}`,
    migration: `
import { defineMigration, schema } from 'mimarjs/schema'

export default defineMigration(async () => {
    await schema.create('posts', (table) => {
        table.id()
        table.foreignId('user_id').constrained().cascadeOnDelete()
        table.string('title')
        table.text('body')
        table.integer('votes').default(0)
        table.timestamp('published_at').nullable()
        table.timestamps()
    })
})`,
    query: `
import { db } from 'mimarjs/db'

interface PostRow {
    id: number
    title: string
    votes: number
}

export async function popularPosts() {
    return db
        .table<PostRow>('posts')
        .whereNotNull('published_at')
        .where('votes', '>', 100)
        .orderByDesc('votes')
        .limit(10)
        .get()
}`,
    policy: `
import { definePolicy, deny, denyAsNotFound } from 'mimarjs/auth'
import type { Post } from 'app/models/post'
import type { User } from 'app/models/user'

const owns = (user: User, post: Post) => user.id === post.userId

export const PostPolicy = definePolicy({
    create: (user: User) =>
        user.hasVerifiedEmail() || deny('Verify your email first.'),
    update: (user: User, post: Post) =>
        owns(user, post) || denyAsNotFound(),
    delete: (user: User, post: Post) =>
        owns(user, post) || deny('Only the author can delete a post.'),
})`,
    authorize: `
import { authorize } from 'mimarjs/auth'
import { type HttpRequest, noContent } from 'mimarjs/http'
import { Post } from 'app/models/post'
import { PostPolicy } from 'app/policies/post-policy'

export async function destroy(request: HttpRequest<{ post: string }>) {
    const post = await Post.fromRoute(request, 'post')
    await authorize(PostPolicy.delete, post)
    await post.delete()

    return noContent()
}`,
    validation: `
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
    // post.title: string, post.publishedAt: Temporal.Instant | null
    return json({ data: post }, 201)
}`,
    test: `
import { users } from 'app/database/factories/user'
import { Post } from 'app/models/post'
import { test } from 'app/tests/setup'

const form = { title: 'Hi', body: 'Hello' }

test('a guest is sent to sign in', async (app) => {
    const response = await app.post('/posts', { form })
    response.assertRedirect('/login')
})

test('a verified user writes a post', async (app) => {
    const user = await app.create(users)
    await app.actingAs(user).post('/posts', { form })
    await app.assertDatabaseHas(Post, { title: 'Hi' })
})`,
} as const

/** What a Laravel developer types, and what they type in Mimar: each pair from a guide's "Coming from Laravel" section. */
export const fromLaravel = [
    { laravel: 'laravel new my-app', mimar: 'npx create-mimar@latest my-app' },
    { laravel: 'composer run dev', mimar: 'npm run dev' },
    { laravel: 'php artisan migrate', mimar: 'npx mimar migrate' },
    { laravel: 'routes/web.php', mimar: 'routes/web.ts' },
    { laravel: "route('posts.show', $post)", mimar: 'route(posts.show, { post })' },
    { laravel: "'required|max:255'", mimar: 'v.string().required().max(255)' },
    { laravel: "Schema::create('posts', …)", mimar: "schema.create('posts', …)" },
    { laravel: "Gate::authorize('update', $post)", mimar: 'authorize(PostPolicy.update, post)' },
    { laravel: "middleware('auth')", mimar: 'authenticate()' },
    { laravel: 'php artisan test', mimar: 'npx mimar test' },
] as const

/** A new application's agent files, as a tree: a name, how deep it sits, and a note to its right. */
export const agentFiles = [
    { name: 'AGENTS.md', depth: 0, note: 'conventions and commands', lit: true },
    { name: 'CLAUDE.md', depth: 0, note: '@AGENTS.md' },
    { name: '.agents/', depth: 0, folder: true },
    { name: 'skills/', depth: 1, folder: true },
    { name: 'writing-mimar-apps/', depth: 2, folder: true },
    { name: 'SKILL.md', depth: 3 },
    { name: 'database-and-models/', depth: 2, folder: true },
    { name: 'auth-and-authorization/', depth: 2, folder: true },
    { name: 'validation-and-input/', depth: 2, folder: true },
    { name: 'inertia-frontend/', depth: 2, folder: true },
    { name: 'testing-mimar-apps/', depth: 2, folder: true, last: true },
    { name: 'node_modules/mimarjs/docs/', depth: 0, note: 'the guides for this version', lit: true, folder: true },
] as const

export const faq = [
    {
        question: 'Do I need to know Laravel to use Mimar?',
        answer: 'No. Mimar is a TypeScript framework, and its guides start from nothing. If you do know Laravel, you will recognize the structure, the names and the way of working, and the guides say where Mimar differs.',
    },
    {
        question: 'Is Mimar affiliated with Laravel?',
        answer: 'No. Mimar is an independent open-source project. It is inspired by Laravel’s design, and it is not made, endorsed or supported by Laravel or its team.',
    },
    {
        question: 'Can I use Vue or Svelte instead of React?',
        answer: 'Mimar speaks the Inertia protocol to the official client adapters. The base application, the starter kit and the guides use React; Vue and Svelte read the same responses.',
    },
    {
        question: 'Can I render pages on the server without React?',
        answer: 'Yes. A view is a function that returns HTML, built with the html tagged template: layouts and components are functions too, and TypeScript checks them all. Use views for error pages, mail and pages that need no React.',
    },
    {
        question: 'Which databases does Mimar support?',
        answer: 'SQLite, PostgreSQL, MySQL and MariaDB, behind one query builder, one model layer and one migration API. A new application uses SQLite, which needs no server.',
    },
    {
        question: 'Is Mimar ready for production?',
        answer: 'Not yet. Mimar is in alpha: every release is 0.0.x, and any release may change an API. The upgrade guide says what changed in each.',
    },
    {
        question: 'What do I need to run it?',
        answer: 'Node.js 26.14 or newer. Node runs your TypeScript files directly, so the server needs no build step; Vite builds what the browser loads.',
    },
    {
        question: 'Is Mimar open source?',
        answer: 'Yes. The framework, the base application, the starter kit, the installer and these guides are open source under the MIT license.',
    },
] as const
