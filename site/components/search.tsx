'use client'
import { useHighlightQuery, useStaticSearch } from 'fumadocs-core/search/client'
import { toJsx } from 'fumadocs-core/utils/hast-to-jsx'
import { useRouter } from 'next/navigation'
import { createContext, type KeyboardEvent, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { SearchIcon } from '@/components/icons'
import { basePath } from '@/lib/shared'

// Search over an index the build exports (no server, no third party), in a dialog drawn like Laravel's: a plain box
// 40rem wide at 12% of the viewport's height, the input on top, the matches below, Escape to close.

interface SearchContext {
    open: () => void
}

const Context = createContext<SearchContext>({ open: () => {} })

export function useSearch(): SearchContext {
    return useContext(Context)
}

export function SearchProvider({ children }: { children: ReactNode }) {
    const [isOpen, setOpen] = useState(false)

    useEffect(() => {
        const onKey = (event: globalThis.KeyboardEvent) => {
            if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
                event.preventDefault()
                setOpen((open) => !open)
            }
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [])

    const context = useMemo(() => ({ open: () => setOpen(true) }), [])
    const close = useCallback(() => setOpen(false), [])

    return (
        <Context.Provider value={context}>
            {children}
            {isOpen && <SearchDialog close={close} />}
        </Context.Provider>
    )
}

interface Match {
    id: string
    url: string
    type: 'page' | 'heading' | 'text'
    title: ReactNode
    page: string | undefined
    text: ReactNode | undefined
}

function SearchDialog({ close }: { close: () => void }) {
    const search = useStaticSearch({ from: `${basePath}/api/search` })
    const router = useRouter()
    const input = useRef<HTMLInputElement>(null)
    const list = useRef<HTMLUListElement>(null)
    const [active, setActive] = useState(0)
    const highlight = useHighlightQuery(search.data?.query ?? '')

    // A page comes first, then its headings and paragraphs: a paragraph shows under the heading it belongs to, with the
    // page's title on the right, as Laravel's search lists them.
    const matches = useMemo<Match[]>(() => {
        const out: Match[] = []
        let page: string | undefined
        let heading: ReactNode
        for (const item of search.data?.items ?? []) {
            if (item.type === 'table') continue
            const content = toJsx(item.hastContent)
            if (item.type === 'page') {
                page = item.content
                heading = content
                out.push({ id: item.id, url: item.url, type: 'page', title: content, page: undefined, text: undefined })
            } else if (item.type === 'heading') {
                heading = content
                out.push({ id: item.id, url: item.url, type: 'heading', title: content, page, text: undefined })
            } else {
                out.push({ id: item.id, url: item.url, type: 'text', title: heading, page, text: content })
            }
        }
        return out
    }, [search.data])

    // biome-ignore lint/correctness/useExhaustiveDependencies: a new list of matches starts at its first one
    useEffect(() => setActive(0), [matches])

    useEffect(() => {
        input.current?.focus()
        const { overflow } = document.body.style
        document.body.style.overflow = 'hidden'
        return () => {
            document.body.style.overflow = overflow
        }
    }, [])

    // biome-ignore lint/correctness/useExhaustiveDependencies: the active match changed, so bring it into view
    useEffect(() => {
        list.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
    }, [active])

    const go = useCallback(
        (url: string) => {
            close()
            router.push(url)
        },
        [close, router],
    )

    const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
            event.preventDefault()
            close()
        } else if (event.key === 'ArrowDown') {
            event.preventDefault()
            setActive((index) => Math.min(index + 1, matches.length - 1))
        } else if (event.key === 'ArrowUp') {
            event.preventDefault()
            setActive((index) => Math.max(index - 1, 0))
        } else if (event.key === 'Enter' && matches[active] !== undefined) {
            event.preventDefault()
            go(matches[active].url)
        }
    }

    const query = search.search.trim()

    return (
        <div className="fixed inset-0 z-[60]">
            <button
                type="button"
                aria-label="Close search"
                tabIndex={-1}
                className="absolute inset-0 bg-sand-12/30 dark:bg-black/60"
                onClick={close}
            />
            <div
                role="dialog"
                aria-modal="true"
                aria-label="Search the documentation"
                className="relative mx-auto mt-[12vh] w-[min(40rem,calc(100%-2rem))] border border-line bg-raised text-ink"
                onKeyDown={onKeyDown}
            >
                <div className="flex h-12 items-center gap-2.5 border-line border-b px-4">
                    <SearchIcon className="size-4.5 shrink-0 text-faint" />
                    <input
                        ref={input}
                        type="search"
                        value={search.search}
                        onChange={(event) => search.onSearchChange(event.target.value)}
                        placeholder="Search the docs"
                        aria-label="Search the docs"
                        className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-sm/5 tracking-[-0.025em] outline-none placeholder:text-faint [&::-webkit-search-cancel-button]:hidden"
                    />
                    <kbd className="shrink-0 font-mono text-[11px]/none text-faint">ESC</kbd>
                </div>
                {query !== '' && (
                    <ul ref={list} className="max-h-[min(60vh,30rem)] overflow-y-auto p-2">
                        {matches.length === 0 && !search.isLoading && (
                            <li className="px-3 py-6 text-center text-body text-sm/5">No results for “{query}”</li>
                        )}
                        {matches.map((match, index) => (
                            <li key={match.id}>
                                <a
                                    href={`${basePath}${match.url}`}
                                    data-active={index === active}
                                    onMouseMove={() => setActive(index)}
                                    onClick={(event) => {
                                        event.preventDefault()
                                        go(match.url)
                                    }}
                                    className="flex flex-col gap-0.5 px-3 py-2 data-[active=true]:bg-hover"
                                >
                                    <span className="flex flex-col text-sm/5 tracking-[-0.025em] sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                                        <span className="truncate text-ink" ref={highlight}>
                                            {match.title}
                                        </span>
                                        {match.page !== undefined && (
                                            <span className="shrink-0 truncate text-muted text-xs sm:max-w-[45%]">{match.page}</span>
                                        )}
                                    </span>
                                    {match.text !== undefined && (
                                        <span className="line-clamp-1 text-[13px]/5 text-body" ref={highlight}>
                                            {match.text}
                                        </span>
                                    )}
                                </a>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </div>
    )
}

/** The search box at the top of the sidebar. */
export function SearchButton() {
    const { open } = useSearch()
    return (
        <button
            type="button"
            onClick={open}
            className="relative flex h-8 w-full shrink-0 items-center gap-2 border border-rule px-2.5 text-left text-body hover:bg-hover hover:text-ink"
        >
            <SearchIcon className="size-4.5 shrink-0" />
            <span className="truncate text-sm/5 tracking-[-0.025em]">Search</span>
            <kbd className="ml-auto flex shrink-0 items-center gap-0.5 text-faint">
                <span className="font-sans text-base/none">⌘</span>
                <span className="font-mono text-[13px]/none">K</span>
            </kbd>
        </button>
    )
}

/** The search button in the header, for pages without the sidebar's search box. */
export function SearchIconButton({ className = '' }: { className?: string }) {
    const { open } = useSearch()
    return (
        <button
            type="button"
            onClick={open}
            title="Search the docs"
            className={`flex size-8 items-center justify-center text-body hover:bg-soft hover:text-ink ${className}`}
        >
            <SearchIcon className="size-4.5" />
            <span className="sr-only">Search the docs</span>
        </button>
    )
}
