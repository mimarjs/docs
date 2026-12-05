import Link from 'next/link'
import { CopyCommand } from '@/components/copy'
import { ChevronRightIcon, MimarMark } from '@/components/icons'
import { SiteHeader } from '@/components/site-header'
import { appName, changelog, framework, installer, repository, starter, version } from '@/lib/shared'

const features = [
    {
        label: 'The basics',
        title: 'Routing and middleware',
        text: 'Named routes, groups and middleware, and typed links in the browser: a missing or misspelled route parameter is a type error.',
        guide: 'routing',
    },
    {
        label: 'The basics',
        title: 'Validation',
        text: 'Rules as typed methods on an input, the counterpart of a form request: a handler reads only the values it validated.',
        guide: 'validation',
    },
    {
        label: 'Database',
        title: 'Models and migrations',
        text: 'A query builder and models with relationships, on SQLite, PostgreSQL and MySQL, with migrations, factories and seeders.',
        guide: 'models',
    },
    {
        label: 'Security',
        title: 'Authentication',
        text: 'Registration, sign-in, password reset and email verification in the starter, and policies checked by function, not by string.',
        guide: 'authentication',
    },
    {
        label: 'The basics',
        title: 'Inertia and React',
        text: 'Pages in React with server-side rendering, served by your routes: no API to write between the two.',
        guide: 'inertia',
    },
    {
        label: 'Testing',
        title: 'Testing',
        text: 'Requests and the database in-process on the test runner built into Node.js, each test in a transaction that is rolled back when it ends.',
        guide: 'testing',
    },
]

function TextLink({ href, children }: { href: string; children: string }) {
    return (
        <Link href={href} className="font-medium text-ink underline decoration-ink/40 underline-offset-[0.2em] hover:decoration-ink">
            {children}
        </Link>
    )
}

export default function Home() {
    return (
        <>
            <SiteHeader />
            <div className="flex flex-1 flex-col lg:px-16">
                <div className="mx-auto flex w-full max-w-screen-xl flex-1 flex-col border-rule lg:border-x">
                    <section className="px-4 pt-24 pb-[6.25rem] md:px-8 md:pt-[200px]">
                        <div className="flex flex-col gap-12">
                            <div className="flex flex-col gap-5">
                                <p className="font-mono text-[11px]/[normal] text-faint uppercase tracking-[0.06em]">
                                    Alpha · <span className="normal-case">{version}</span>
                                </p>
                                <h1 className="max-w-[44rem] text-pretty font-medium text-[28px]/[1.2] text-ink tracking-[-0.03em] sm:text-[36px]/[1.2]">
                                    {appName} helps you build complete web applications in TypeScript.
                                </h1>
                            </div>
                            <div className="flex max-w-[40rem] flex-col gap-8 text-[17px]/[1.5] text-body">
                                <p>
                                    Mimar is a batteries-included web framework for Node.js.{' '}
                                    <TextLink href="/docs/routing">Routing</TextLink>,{' '}
                                    <TextLink href="/docs/validation">validation</TextLink>, sessions, a{' '}
                                    <TextLink href="/docs/models">database layer with models</TextLink>,{' '}
                                    <TextLink href="/docs/authentication">authentication</TextLink>,{' '}
                                    <TextLink href="/docs/inertia">Inertia with React</TextLink> and testing come in one install, with one
                                    version number.
                                </p>
                                <p>
                                    Node.js runs your TypeScript directly, so the server has no build step. If you know Laravel, you know
                                    where everything goes: Mimar is inspired by it, and its guides say where they differ.
                                </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-3">
                                <Link
                                    href="/docs/installation"
                                    className="group inline-flex h-10 shrink-0 items-center justify-center gap-2 bg-ink px-4 font-medium text-sm/none text-surface tracking-[-0.025em] hover:bg-ink/85"
                                >
                                    Read the docs
                                    <ChevronRightIcon className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                                </Link>
                                <CopyCommand command="npm create mimar@latest my-app" />
                            </div>
                        </div>
                    </section>

                    <section className="grid gap-px border-rule border-t bg-rule sm:grid-cols-2 lg:grid-cols-3">
                        {features.map((feature) => (
                            <Link
                                key={feature.title}
                                href={`/docs/${feature.guide}`}
                                className="group flex flex-col gap-3 bg-surface p-6 hover:bg-hover sm:p-8"
                            >
                                <span className="font-mono text-[11px]/[normal] text-faint uppercase tracking-[0.06em]">
                                    {feature.label}
                                </span>
                                <span className="font-medium text-[18px]/7 text-ink tracking-[-0.015em]">{feature.title}</span>
                                <span className="text-[15px]/6 text-body">{feature.text}</span>
                                <span className="mt-auto inline-flex items-center gap-1 pt-2 font-medium text-ink text-sm/5">
                                    Read the guide
                                    <ChevronRightIcon className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                                </span>
                            </Link>
                        ))}
                    </section>

                    <section className="grid gap-10 border-rule border-t px-4 py-20 md:px-8 lg:grid-cols-2 lg:gap-16">
                        <div className="flex flex-col gap-5">
                            <p className="font-mono text-[11px]/[normal] text-faint uppercase tracking-[0.06em]">Getting started</p>
                            <h2 className="font-medium text-[24px]/8 text-ink tracking-[-0.02em]">A new application in one command</h2>
                            <p className="max-w-[32rem] text-[16px]/7 text-body">
                                The installer asks for a database, writes <code className="inline-code">.env</code> with a new key, installs
                                the dependencies and runs the migrations. The application it makes has registration, sign-in, email
                                verification and a settings page, with their tests. It needs Node.js 26.14 or newer.
                            </p>
                            <p>
                                <TextLink href="/docs/installation">Installation</TextLink>
                            </p>
                        </div>
                        <div className="code-block self-start border border-line bg-code font-mono text-[13px] text-ink">
                            <pre className="overflow-x-auto px-4 py-4 leading-[2]">
                                <code>
                                    <span className="line">npm create mimar@latest my-app</span>
                                    {'\n'}
                                    <span className="line">cd my-app</span>
                                    {'\n'}
                                    <span className="line">npm run dev</span>
                                </code>
                            </pre>
                        </div>
                    </section>

                    <footer className="flex flex-col gap-8 border-rule border-t px-4 py-12 md:px-8 lg:flex-row lg:justify-between">
                        <div className="flex flex-col gap-3">
                            <Link href="/" className="flex items-center gap-2 text-ink">
                                <MimarMark className="size-5 text-accent" />
                                <span className="font-semibold text-[16px]/none tracking-[-0.03em]">{appName}</span>
                            </Link>
                            <p className="max-w-[22rem] text-body text-sm/5">
                                Inspired by Laravel. Not affiliated with Laravel. Released under the MIT license.
                            </p>
                        </div>
                        <div className="grid grid-cols-2 gap-x-16 gap-y-2 text-sm/5 sm:grid-cols-3">
                            <FooterColumn
                                title="Docs"
                                links={[
                                    ['Installation', '/docs/installation'],
                                    ['Routing', '/docs/routing'],
                                    ['Upgrade guide', '/docs/upgrade'],
                                ]}
                            />
                            <FooterColumn
                                title="Code"
                                links={[
                                    ['Framework', framework],
                                    ['Starter kit', starter],
                                    ['Installer', installer],
                                ]}
                            />
                            <FooterColumn
                                title="Project"
                                links={[
                                    ['Changelog', changelog],
                                    ['Guides on GitHub', repository],
                                ]}
                            />
                        </div>
                    </footer>
                </div>
            </div>
        </>
    )
}

function FooterColumn({ title, links }: { title: string; links: [string, string][] }) {
    return (
        <div className="flex flex-col gap-2">
            <p className="font-mono text-[11px]/5 text-faint uppercase tracking-[0.06em]">{title}</p>
            {links.map(([text, href]) =>
                href.startsWith('/') ? (
                    <Link key={text} href={href} className="text-body hover:text-ink">
                        {text}
                    </Link>
                ) : (
                    <a key={text} href={href} className="text-body hover:text-ink">
                        {text}
                    </a>
                ),
            )}
        </div>
    )
}
