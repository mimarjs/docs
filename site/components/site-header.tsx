'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ChevronRightIcon, MimarMark } from '@/components/icons'
import { SearchIconButton } from '@/components/search'
import { ThemeToggle } from '@/components/theme-toggle'
import { appName, changelog, framework, starterKit } from '@/lib/shared'

const links = [
    { title: 'Docs', href: '/documentation' },
    { title: 'Starter kit', href: starterKit },
    { title: 'Changelog', href: changelog },
    { title: 'GitHub', href: framework },
]

/**
 * The bar along the top of every page: the name, the main links, the theme and the way in. `framed` keeps it inside
 * the welcome page's frame, as laravel.com's framework pages do.
 */
export function SiteHeader({ search = false, framed = false }: { search?: boolean; framed?: boolean }) {
    const pathname = usePathname()

    return (
        <header className={`sticky top-0 z-50 h-12 bg-surface font-sans md:h-16 ${framed ? '' : 'border-rule border-b'}`}>
            <nav
                className={`flex h-full items-center px-4 md:px-6 lg:px-8 ${framed ? 'mx-auto max-w-screen-xl border-rule border-b lg:border-x' : ''}`}
            >
                <Link href="/" className="-ml-1 flex h-8 items-center gap-2 px-1 text-ink">
                    <MimarMark className="size-5 shrink-0 text-accent" />
                    <span className="font-semibold text-[17px]/none tracking-[-0.03em]">{appName}</span>
                </Link>
                <div className="ml-5 flex items-center gap-2 max-md:hidden">
                    {links.map((link) => {
                        // Every page but the welcome page is a guide.
                        const active = link.href.startsWith('/') && pathname !== '/'
                        const className = `flex px-2 py-1.5 font-medium text-sm/5 tracking-[-0.025em] hover:text-ink ${active ? 'text-ink' : 'text-body'}`
                        return link.href.startsWith('/') ? (
                            <Link key={link.title} href={link.href} className={className}>
                                {link.title}
                            </Link>
                        ) : (
                            <a key={link.title} href={link.href} className={className}>
                                {link.title}
                            </a>
                        )
                    })}
                </div>
                <div className="ml-auto flex items-center gap-2">
                    {search && <SearchIconButton className="lg:hidden" />}
                    <ThemeToggle />
                    <Link
                        href="/installation"
                        className="group inline-flex h-8 shrink-0 items-center justify-center gap-2 whitespace-nowrap bg-ink px-3 font-medium text-sm/none text-surface tracking-[-0.025em] hover:bg-ink/85 max-sm:hidden"
                    >
                        Get started
                        <ChevronRightIcon className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                    </Link>
                </div>
            </nav>
        </header>
    )
}
