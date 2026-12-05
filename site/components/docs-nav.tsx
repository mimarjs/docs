'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { ChevronDownIcon, ChevronRightIcon, CloseIcon, MenuIcon } from '@/components/icons'
import { SearchButton } from '@/components/search'
import { version } from '@/lib/shared'

export interface NavSection {
    title: string
    items: { title: string; url: string }[]
}

const tabs = [
    { title: 'Guides', href: '/documentation' },
    { title: 'Upgrade', href: '/upgrade' },
]

/** The bar under the header: the menu on small screens, the tabs, the version. */
export function DocsBar({ sections }: { sections: NavSection[] }) {
    const pathname = usePathname()
    const [menu, setMenu] = useState(false)

    // biome-ignore lint/correctness/useExhaustiveDependencies: a visit closes the menu
    useEffect(() => setMenu(false), [pathname])

    useEffect(() => {
        if (!menu) return
        const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setMenu(false)
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [menu])

    const activeTab = pathname === '/upgrade' ? '/upgrade' : '/documentation'

    return (
        <>
            <div className="sticky top-12 z-30 h-11 border-rule border-b bg-raised md:top-16">
                <div className="flex h-full items-center gap-1.5 px-4 sm:gap-2 md:px-6 lg:px-8">
                    <button
                        type="button"
                        aria-expanded={menu}
                        onClick={() => setMenu(!menu)}
                        className="-ml-2 flex h-8 shrink-0 items-center gap-1.5 px-2 font-medium text-ink text-sm/5 tracking-[-0.025em] hover:bg-hover lg:hidden"
                    >
                        {menu ? <CloseIcon className="size-4.5" /> : <MenuIcon className="size-4.5" />}
                        Menu
                    </button>
                    <span aria-hidden="true" className="h-4 w-px bg-line lg:hidden" />
                    <nav className="flex shrink-0 items-stretch self-stretch lg:-ml-2.5">
                        {tabs.map((tab) => (
                            <Link
                                key={tab.href}
                                href={tab.href}
                                className={`relative flex items-center px-2 font-medium text-sm/5 tracking-[-0.025em] sm:px-2.5 ${tab.href === activeTab ? 'text-ink' : 'text-body hover:text-ink'}`}
                            >
                                {tab.title}
                                {tab.href === activeTab && (
                                    <span aria-hidden="true" className="absolute inset-x-2 -bottom-px h-0.5 bg-accent sm:inset-x-2.5" />
                                )}
                            </Link>
                        ))}
                    </nav>
                    <span aria-hidden="true" className="h-4 w-px bg-line" />
                    <div className="relative flex shrink-0 items-center max-lg:-mr-1.5 max-lg:ml-auto">
                        <select
                            aria-label="Documentation version"
                            defaultValue={version}
                            className="h-8 w-full appearance-none border-0 bg-transparent py-0 pr-6 pl-2 font-mono text-ink text-xs tracking-normal hover:bg-hover"
                        >
                            <option value={version}>{version}</option>
                        </select>
                        <ChevronDownIcon className="pointer-events-none absolute right-1.5 size-3.5 text-faint" />
                    </div>
                </div>
            </div>
            {menu && (
                <div className="fixed inset-x-0 top-[var(--docs-header)] bottom-0 z-40 flex flex-col bg-surface lg:hidden">
                    <SidebarContent sections={sections} />
                </div>
            )}
        </>
    )
}

/** The guides down the left of the page, from the large screen up. */
export function DocsSidebar({ sections }: { sections: NavSection[] }) {
    return (
        <aside className="sticky top-[var(--docs-header)] flex h-[calc(100dvh-var(--docs-header))] flex-col border-rule border-r max-lg:hidden">
            <SidebarContent sections={sections} />
        </aside>
    )
}

function SidebarContent({ sections }: { sections: NavSection[] }) {
    const pathname = usePathname()
    const nav = useRef<HTMLElement>(null)
    const current = sections.find((section) => section.items.some((item) => item.url === pathname))?.title
    const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(current === undefined ? [] : [current]))

    // Moving to a guide in a closed section opens it.
    useEffect(() => {
        if (current !== undefined) setOpen((sections) => (sections.has(current) ? sections : new Set([...sections, current])))
    }, [current])

    // The current guide is in view when the page opens.
    useEffect(() => {
        nav.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' })
    }, [])

    const toggle = (title: string) =>
        setOpen((sections) => {
            const next = new Set(sections)
            if (!next.delete(title)) next.add(title)
            return next
        })

    return (
        <>
            <div className="mx-8 flex shrink-0 flex-col gap-2 border-line border-b pt-6 pb-6 max-lg:mx-4 max-md:mx-4">
                <SearchButton />
            </div>
            <nav ref={nav} className="clean-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-8 pt-6 pb-16 max-lg:px-4">
                <ul className="flex flex-col gap-0.5">
                    {sections.map((section) => {
                        const expanded = open.has(section.title)
                        return (
                            <li key={section.title}>
                                <button
                                    type="button"
                                    aria-expanded={expanded}
                                    onClick={() => toggle(section.title)}
                                    className="-mx-2 flex w-[calc(100%+1rem)] items-center justify-between gap-2 px-2 py-1.5 text-left font-medium text-ink text-sm/5 tracking-[-0.025em] hover:bg-hover"
                                >
                                    {section.title}
                                    <ChevronRightIcon
                                        className={`size-3.5 shrink-0 text-faint transition-transform duration-150 ease-out ${expanded ? 'rotate-90' : ''}`}
                                    />
                                </button>
                                {expanded && (
                                    <ul className="mt-1 mb-3 ml-px flex flex-col border-line border-l">
                                        {section.items.map((item) => {
                                            const active = item.url === pathname
                                            return (
                                                <li key={item.url}>
                                                    <Link
                                                        href={item.url}
                                                        aria-current={active ? 'page' : undefined}
                                                        className={`relative -ml-px block border-l py-1 pr-2 pl-3.5 text-sm/5 tracking-[-0.025em] ${active ? 'border-accent text-accent' : 'border-transparent text-body hover:border-faint hover:text-ink'}`}
                                                    >
                                                        {item.title}
                                                    </Link>
                                                </li>
                                            )
                                        })}
                                    </ul>
                                )}
                            </li>
                        )
                    })}
                </ul>
            </nav>
        </>
    )
}
