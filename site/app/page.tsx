import Link from 'next/link'
import type { ReactNode } from 'react'
import { CopyCommand } from '@/components/copy'
import { CardFrame, CodeCard } from '@/components/home/code-card'
import { HatchedMark } from '@/components/home/hatched-mark'
import { SectionNav } from '@/components/home/section-nav'
import { SitePlan } from '@/components/home/site-plan'
import { ChevronDownIcon, ChevronRightIcon, GitHubIcon, MimarMark } from '@/components/icons'
import { SiteHeader } from '@/components/site-header'
import { agentFiles, code, faq, featureGroups, fromLaravel, sections } from '@/lib/home'
import { appName, baseApplication, changelog, framework, installer, repository, starterKit } from '@/lib/shared'
import { source } from '@/lib/source'

// The welcome page, laid out as laravel.com's framework pages are: a dark page in a frame, the hero and its drawing,
// then the sections with their table of contents beside them. The words and the code are in lib/home.ts.

export default function Home() {
    return (
        <>
            <SiteHeader framed />
            <div className="mx-auto w-full max-w-screen-xl border-rule lg:border-x">
                <Hero />
                <div className="border-rule border-t xl:grid xl:grid-cols-[213px_minmax(0,1fr)]">
                    <div className="border-rule max-xl:hidden xl:border-r xl:px-8 xl:py-20">
                        <SectionNav sections={sections} />
                    </div>
                    <main className="min-w-0">
                        <Features />
                        <InspiredByLaravel />
                        <Familiar />
                        <Inertia />
                        <Database />
                        <Security />
                        <Validation />
                        <Agents />
                        <NoBuildStep />
                        <Faq />
                        <CallToAction />
                    </main>
                </div>
                <Footer />
            </div>
        </>
    )
}

function Hero() {
    return (
        <section className="pt-24 lg:pt-[200px]">
            <div className="px-4 sm:px-6 lg:px-8">
                <h1 className="font-medium text-[28px]/[1.2] text-ink tracking-[-0.03em] sm:text-[32px]/[1.2]">
                    A full-stack framework for TypeScript.
                </h1>
                <p className="mt-6 max-w-[37.25rem] text-pretty font-medium text-[17px]/[1.5] text-body tracking-[-0.01em] md:max-w-none lg:max-w-[calc(100%*10/12)] xl:max-w-[calc(100%*8/12)] max-md:[&_br]:hidden">
                    <span className="text-ink">A batteries-included web framework for Node.js, inspired by Laravel.</span>
                    <br /> Routing, validation, models, authentication and React pages through Inertia, typed from the database to the page.
                    Node runs your TypeScript as it is, so the server has no build step.
                </p>
                <div className="mt-10 flex flex-col gap-8 lg:mt-15 lg:flex-row lg:items-end lg:justify-between">
                    <Button href="/installation">Get started</Button>
                    <CopyCommand command="npx create-mimar@latest my-app" />
                </div>
            </div>
            <SitePlan className="mt-12 block h-[300px] w-full sm:h-auto lg:mt-20" />
        </section>
    )
}

function Button({ href, children }: { href: string; children: ReactNode }) {
    return (
        <Link
            href={href}
            className="group inline-flex h-10 w-fit shrink-0 items-center justify-center gap-2 whitespace-nowrap bg-ink px-5 font-medium text-sm/none text-surface tracking-[-0.01em] hover:bg-ink/85"
        >
            {children}
            <ChevronRightIcon className="size-3.5 transition-transform group-hover:translate-x-0.5" />
        </Link>
    )
}

/** One of the page's sections: its heading and what follows, with room above for the sticky header when linked to. */
function Section({ id, last = false, flush = false, children }: { id: string; last?: boolean; flush?: boolean; children: ReactNode }) {
    return (
        <section
            id={id}
            className={`relative isolate flex scroll-mt-16 flex-col gap-12 border-rule px-4 py-16 sm:px-6 lg:px-10 lg:py-20 [&:not(:first-child)]:border-t ${flush ? 'pb-0 lg:pb-0' : ''} ${last ? 'lg:pb-28' : ''}`}
        >
            {children}
        </section>
    )
}

/** A section's heading: the statement in light type, and the rest of it in grey after it. */
function Heading({ children, more }: { children: ReactNode; more?: ReactNode }) {
    return (
        <h2 className="max-w-[48rem] text-pretty font-medium text-[28px]/[1.2] text-ink tracking-[-0.03em] sm:text-[32px]/[1.2]">
            {children}
            {more && <span className="text-muted"> {more}</span>}
        </h2>
    )
}

function Intro({ title, children }: { title: ReactNode; children?: ReactNode }) {
    return (
        <div className="flex max-w-[48rem] flex-col gap-2">
            <Heading>{title}</Heading>
            {children && (
                <p className="max-w-[37.25rem] text-pretty font-medium text-base/[1.5] text-body tracking-[-0.01em]">{children}</p>
            )}
        </div>
    )
}

function Rule() {
    return <hr className="-mx-4 sm:-mx-6 lg:-mx-10 border-rule border-t" />
}

/** The rows of a section: what a part does on the left, its code on the right. */
function Rows({ children }: { children: ReactNode }) {
    return <ul className="flex flex-col gap-12 lg:gap-16">{children}</ul>
}

function Row({ title, link, children, card }: { title: string; link: [string, string]; children: ReactNode; card: ReactNode }) {
    return (
        <li className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] xl:gap-12">
            <div className="flex flex-col gap-2">
                <h3 className="text-pretty font-medium text-ink text-lg/[1.4] tracking-[-0.02em]">{title}</h3>
                <div className="flex max-w-[24rem] flex-col gap-2 text-pretty font-medium text-base/[1.5] text-body tracking-[-0.01em]">
                    {children}
                </div>
                <Link
                    href={link[1]}
                    className="group mt-2 inline-flex h-6 w-fit items-center gap-1 font-medium text-muted text-sm/none tracking-[-0.01em] hover:text-ink"
                >
                    {link[0]}
                    <ChevronRightIcon className="size-3 text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-ink" />
                </Link>
            </div>
            <div className="flex min-w-0 flex-col">{card}</div>
        </li>
    )
}

function Features() {
    return (
        <Section id="framework" flush>
            <Heading more="Routing, validation, models, authentication and Inertia, designed to work as one framework.">
                Batteries included. One version.
            </Heading>
            <div className="-mx-4 sm:-mx-6 lg:-mx-10 border-rule border-t [&>*+*]:border-t">
                {featureGroups.map((group) => (
                    <div
                        key={group.title}
                        className="grid grid-cols-1 gap-6 border-rule px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] lg:gap-10 lg:px-10 lg:py-10"
                    >
                        <h3 className="font-medium text-muted text-sm/6 tracking-[-0.01em]">{group.title}</h3>
                        <ul className="grid grid-cols-1 gap-x-10 gap-y-6 sm:grid-cols-2">
                            {group.features.map((feature) => (
                                <li key={feature.title} className="flex flex-col gap-1">
                                    <Link
                                        href={`/${feature.guide}`}
                                        className="w-fit font-medium text-[15px]/6 text-ink tracking-[-0.025em] decoration-line underline-offset-4 hover:underline"
                                    >
                                        {feature.title}
                                    </Link>
                                    <p className="text-pretty text-muted text-sm/5 tracking-[-0.01em]">{feature.text}</p>
                                </li>
                            ))}
                        </ul>
                    </div>
                ))}
            </div>
        </Section>
    )
}

function InspiredByLaravel() {
    return (
        <Section id="laravel" flush>
            <div className="flex max-w-[48rem] flex-col gap-6">
                <Heading more="Its structure, its names and its way of working, carried over to TypeScript and Node.js.">
                    Inspired by Laravel.
                </Heading>
                <p className="max-w-[37.25rem] text-pretty font-medium text-base/[1.5] text-body tracking-[-0.01em]">
                    Laravel showed what a web framework can be: one toolkit that fits together, conventions instead of setup, and code that
                    reads well. Mimar starts from there. If you have written a Laravel application, you will find the same folders, the same
                    commands and the same ideas, and every guide ends with a section on coming from Laravel: what is the same, and what
                    differs.
                </p>
                <p className="max-w-[37.25rem] text-pretty text-muted text-sm/5 tracking-[-0.01em]">
                    Laravel is the work of Taylor Otwell and its community, at{' '}
                    <a href="https://laravel.com" className="text-body underline decoration-line underline-offset-4 hover:text-ink">
                        laravel.com
                    </a>
                    . Mimar is an independent project: it is not made, endorsed or supported by Laravel.
                </p>
            </div>
            <div className="-mx-4 sm:-mx-6 lg:-mx-10 border-rule border-t">
                <div className="grid grid-cols-2 border-rule border-b font-medium text-muted text-sm/5 tracking-[-0.01em] max-sm:hidden">
                    <p className="border-rule border-r px-6 py-3 lg:px-10">In Laravel</p>
                    <p className="px-6 py-3 lg:px-10">In Mimar</p>
                </div>
                <ul className="font-mono text-[13px]/5 tracking-normal [&>li+li]:border-t">
                    {fromLaravel.map((pair) => (
                        <li key={pair.mimar} className="grid border-rule sm:grid-cols-2">
                            <p className="px-4 pt-3 text-body sm:border-rule sm:border-r sm:px-6 sm:py-3 lg:px-10">{pair.laravel}</p>
                            <p className="px-4 pt-1 pb-3 text-ink sm:px-6 sm:py-3 lg:px-10">
                                <span aria-hidden="true" className="text-faint sm:hidden">
                                    →{' '}
                                </span>
                                {pair.mimar}
                            </p>
                        </li>
                    ))}
                </ul>
            </div>
        </Section>
    )
}

function Familiar() {
    return (
        <Section id="familiar">
            <Intro title="Familiar from the first file.">
                Routes point at handlers, handlers load models and validate their input, and the types follow the data from the database to
                the page.
            </Intro>
            <Rule />
            <Rows>
                <Row
                    title="Expressive routing."
                    link={['Routing docs', '/routing']}
                    card={<CodeCard file="routes/web.ts" lang="ts" code={code.routes} />}
                >
                    <p>
                        Map URLs to plain functions. Groups, middleware and resource routes read as they do in Laravel, and a route’s
                        parameters type the request it hands over.
                    </p>
                </Row>
                <Row
                    title="Models with typed columns."
                    link={['Models docs', '/models']}
                    card={<CodeCard file="app/models/post.ts" lang="ts" code={code.model} />}
                >
                    <p>
                        Declare a model’s columns once. Queries return instances with those types, and relationships load in one query each,
                        never one per row.
                    </p>
                </Row>
            </Rows>
        </Section>
    )
}

function Inertia() {
    return (
        <Section id="inertia">
            <Intro title="React pages, without building an API.">
                Mimar ships with Inertia. A handler returns a page and its props: routing, authentication and data loading stay on the
                server, and the browser gets a single-page app, rendered on the server on the first visit.
            </Intro>
            <Rule />
            <Rows>
                <Row
                    title="One application, no API layer."
                    link={['Inertia docs', '/inertia']}
                    card={<CodeCard file="app/http/handlers/posts.ts" lang="ts" code={code.render} />}
                >
                    <p>
                        Return a page component and its props from a handler. No REST endpoints to keep in step with the client, and no
                        state to sync by hand.
                    </p>
                </Row>
                <Row
                    title="Props arrive typed in React."
                    link={['Pages and props', '/inertia']}
                    card={<CodeCard file="resources/js/pages/Posts/Show.tsx" lang="tsx" code={code.page} />}
                >
                    <p>
                        A page takes its props’ type from the handler that renders it, and its links from your routes, so a renamed prop or
                        route is a type error in the page.
                    </p>
                </Row>
                <Row
                    title="Deferred props out of the box."
                    link={['Deferred props', '/inertia#deferred-props']}
                    card={<CodeCard file="app/http/handlers/dashboard.ts" lang="ts" code={code.deferred} />}
                >
                    <p>
                        Show the page at once and load its slow parts right after with inertia.defer. Props in one group arrive together, in
                        one request.
                    </p>
                </Row>
            </Rows>
        </Section>
    )
}

function Database() {
    return (
        <Section id="database">
            <Intro title="A database layer you already know.">
                Migrations, a query builder and models share one set of connections and value conversions. A new application uses SQLite and
                needs no server; PostgreSQL, MySQL and MariaDB are one line in .env away.
            </Intro>
            <Rule />
            <Rows>
                <Row
                    title="Migrations in code."
                    link={['Migrations docs', '/migrations']}
                    card={<CodeCard file="database/migrations/2026_12_05_093000_create_posts_table.ts" lang="ts" code={code.migration} />}
                >
                    <p>
                        Each migration changes the schema a little. Every copy of the application, from your laptop to production, runs the
                        same files in the same order.
                    </p>
                </Row>
                <Row
                    title="A query builder for the rest."
                    link={['Query builder docs', '/queries']}
                    card={<CodeCard file="app/actions/posts.ts" lang="ts" code={code.query} />}
                >
                    <p>Joins, subqueries and aggregates, with rows typed by the interface you give the table.</p>
                </Row>
            </Rows>
        </Section>
    )
}

function Security() {
    return (
        <Section id="security">
            <Intro title="Authentication and authorization, built in.">
                The React starter kit comes with registration, sign-in, email verification and password reset, as handlers and React pages
                in your own application. Policies decide who may do what.
            </Intro>
            <Rule />
            <Rows>
                <Row
                    title="Policies as functions."
                    link={['Authorization docs', '/authorization']}
                    card={<CodeCard file="app/policies/post-policy.ts" lang="ts" code={code.policy} />}
                >
                    <p>
                        Each rule takes a user and a model and allows, denies with a reason, or answers as if the model did not exist.
                        Handlers and validation inputs ask the same policy.
                    </p>
                </Row>
                <Row
                    title="Checked where the work is done."
                    link={['Authorizing actions', '/authorization']}
                    card={<CodeCard file="app/http/handlers/posts.ts" lang="ts" code={code.authorize} />}
                >
                    <p>
                        authorize() stops a request the policy refuses: with a 403 and its reason, or with a 404 for a draft nobody else
                        should know about.
                    </p>
                </Row>
            </Rows>
        </Section>
    )
}

function Validation() {
    return (
        <Section id="validation">
            <Intro title="Declarative validation and full-stack tests.">
                Describe a request’s input as typed rules with its authorization attached, then check your routes, middleware and policies
                with tests that run the whole HTTP stack, in parallel.
            </Intro>
            <Rule />
            <Rows>
                <Row
                    title="Typed input validation."
                    link={['Validation docs', '/validation']}
                    card={<CodeCard file="app/http/handlers/posts.ts" lang="ts" code={code.validation} />}
                >
                    <p>
                        Rules are methods on typed fields. An invalid request gets its errors back before your handler runs, and the handler
                        reads only the values it validated.
                    </p>
                </Row>
                <Row
                    title="Parallel full-stack testing."
                    link={['Testing docs', '/testing']}
                    card={<CodeCard file="tests/feature/posts.test.ts" lang="ts" code={code.test} />}
                >
                    <p>
                        Every test gets its own copy of the application and a transaction on a real database, rolled back when it ends.
                        Requests go through the whole stack without a network.
                    </p>
                </Row>
            </Rows>
        </Section>
    )
}

function Agents() {
    return (
        <Section id="agents">
            <Intro title="Built for coding agents.">
                Every new application ships with project instructions and focused skills, and the mimarjs package carries the guides for the
                version you installed. With TypeScript and fast tests checking the work, an agent builds the framework’s way from the first
                file.
            </Intro>
            <Rule />
            <Rows>
                <Row title="Instructions, skills and bundled docs." link={['Directory structure', '/structure']} card={<FileTree />}>
                    <p>
                        A new application has AGENTS.md, CLAUDE.md and skills under .agents/skills/ for models, authorization, validation,
                        Inertia and testing.
                    </p>
                    <p>
                        The guides for the installed version are in node_modules/mimarjs/docs, and npx mimar docs prints one, so an agent
                        reads the real API instead of guessing it from Laravel.
                    </p>
                </Row>
            </Rows>
        </Section>
    )
}

/** A new application's agent files as a tree, in the same card as the code. */
function FileTree() {
    return (
        <CardFrame file="my-app">
            <div className="hide-scrollbar overflow-x-auto py-3 font-mono text-[13px]/7 tracking-normal">
                {agentFiles.map((file) => {
                    const branch = file.depth === 0 ? '' : `${'│   '.repeat(file.depth - 1)}${'last' in file ? '└── ' : '├── '}`
                    return (
                        <div key={file.name} className="flex items-center justify-between gap-6 whitespace-pre px-4">
                            <span>
                                <span className="text-line">{branch}</span>
                                <span className={'lit' in file ? 'text-accent' : 'folder' in file ? 'text-body' : 'text-ink'}>
                                    {file.name}
                                </span>
                            </span>
                            {'note' in file && <span className="text-faint max-sm:hidden">{file.note}</span>}
                        </div>
                    )
                })}
            </div>
        </CardFrame>
    )
}

function NoBuildStep() {
    const guides = source.getPages().length
    const facts = [
        { value: '0', label: 'build steps for the server', note: 'Node.js strips the types and runs your files.' },
        { value: '1', label: 'package, one version number', note: 'Routing, data, auth and Inertia ship together.' },
        { value: '4', label: 'databases behind one API', note: 'SQLite, PostgreSQL, MySQL and MariaDB.' },
        { value: String(guides), label: 'guides in the package', note: 'For the version you installed, on disk.' },
    ]
    return (
        <Section id="no-build" flush>
            <div className="flex max-w-[48rem] flex-col gap-6">
                <Heading more="One version.">No build step.</Heading>
                <p className="font-medium text-base/[1.5] text-ink tracking-[-0.01em]">
                    Node.js runs your TypeScript files as they are, with its own type stripping.
                </p>
                <p className="max-w-[37.25rem] text-pretty font-medium text-base/[1.5] text-muted tracking-[-0.01em]">
                    The server starts from your source, a stack trace points at the line you wrote, and the whole framework is one package
                    with one version number, from routing to the React pages.
                </p>
            </div>
            <div className="-mx-4 sm:-mx-6 lg:-mx-10 grid grid-cols-2 border-rule border-t lg:grid-cols-4">
                {facts.map((fact, index) => (
                    <div
                        key={fact.label}
                        className={`flex flex-col gap-2 border-rule px-4 py-8 sm:px-6 lg:px-10 lg:py-10 ${index % 2 === 0 ? 'border-r' : ''} ${index === 1 ? 'lg:border-r' : ''} ${index >= 2 ? 'max-lg:border-t' : ''}`}
                    >
                        <p className="font-medium text-5xl/none text-ink tracking-[-0.04em]">{fact.value}</p>
                        <p className="text-muted text-sm/5 tracking-[-0.01em]">{fact.label}</p>
                        <p className="mt-4 text-[13px]/5 text-faint tracking-[-0.01em]">{fact.note}</p>
                    </div>
                ))}
            </div>
        </Section>
    )
}

function Faq() {
    return (
        <Section id="faq">
            <Heading>Mimar FAQ.</Heading>
            <ul className="[&>li:last-child]:border-b-0">
                {faq.map((item) => (
                    <li key={item.question} className="border-rule border-b">
                        <details className="group">
                            <summary className="flex w-full cursor-pointer list-none items-center justify-between gap-6 py-4 text-left font-medium text-base/6 text-ink transition-colors duration-200 hover:text-body [&::-webkit-details-marker]:hidden">
                                {item.question}
                                <ChevronDownIcon className="size-4 shrink-0 text-muted transition-transform duration-200 group-open:rotate-180" />
                            </summary>
                            <p className="pb-6 text-pretty text-[15px]/[1.5] text-muted md:w-2/3 md:pr-16">{item.answer}</p>
                        </details>
                    </li>
                ))}
            </ul>
        </Section>
    )
}

function CallToAction() {
    return (
        <Section id="start" last>
            <HatchedMark className="-z-10 absolute top-1/2 right-0 -translate-y-1/2 max-lg:hidden" />
            <Heading>Draw up your next application.</Heading>
            <Button href="/installation">Get started</Button>
        </Section>
    )
}

function Footer() {
    const columns: { title: string; links: [string, string][] }[] = [
        {
            title: 'Docs',
            links: [
                ['Installation', '/installation'],
                ['Routing', '/routing'],
                ['Upgrade guide', '/upgrade'],
            ],
        },
        {
            title: 'Code',
            links: [
                ['Framework', framework],
                ['Base application', baseApplication],
                ['Starter kit', starterKit],
                ['Installer', installer],
            ],
        },
        {
            title: 'Project',
            links: [
                ['Changelog', changelog],
                ['Guides on GitHub', repository],
            ],
        },
    ]
    return (
        <footer className="border-rule border-t">
            <div className="flex flex-col gap-10 px-4 py-12 sm:px-6 lg:px-8 xl:grid xl:grid-cols-[213px_minmax(0,1fr)] xl:gap-0 xl:px-0">
                <div className="flex flex-col gap-4 xl:px-8">
                    <Link href="/" className="flex w-fit items-center gap-2 text-ink">
                        <MimarMark className="size-5 text-accent" />
                        <span className="font-semibold text-[16px]/none tracking-[-0.03em]">{appName}</span>
                    </Link>
                    <p className="max-w-[14rem] text-muted text-sm/5 tracking-[-0.01em]">A full-stack framework for TypeScript.</p>
                </div>
                <div className="grid grid-cols-2 gap-x-10 gap-y-8 sm:grid-cols-3 xl:max-w-[40rem] xl:px-10">
                    {columns.map((column) => (
                        <div key={column.title} className="flex flex-col gap-3">
                            <p className="font-medium text-ink text-sm/5 tracking-[-0.01em]">{column.title}</p>
                            {column.links.map(([text, href]) =>
                                href.startsWith('/') ? (
                                    <Link key={text} href={href} className="w-fit text-muted text-sm/5 tracking-[-0.01em] hover:text-ink">
                                        {text}
                                    </Link>
                                ) : (
                                    <a key={text} href={href} className="w-fit text-muted text-sm/5 tracking-[-0.01em] hover:text-ink">
                                        {text}
                                    </a>
                                ),
                            )}
                        </div>
                    ))}
                </div>
            </div>
            <div className="flex items-center justify-between gap-6 border-rule border-t px-4 py-6 sm:px-6 lg:px-8">
                <p className="text-faint text-sm/5 tracking-[-0.01em]">
                    Inspired by Laravel. Not affiliated with Laravel. Released under the MIT license.
                </p>
                <a href={framework} className="text-faint hover:text-ink" aria-label="Mimar on GitHub">
                    <GitHubIcon className="size-4" />
                </a>
            </div>
        </footer>
    )
}
