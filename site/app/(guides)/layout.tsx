import { DocsBar, DocsSidebar, type NavSection } from '@/components/docs-nav'
import { SiteHeader } from '@/components/site-header'
import { source } from '@/lib/source'
import { sections } from '@/sections'

// The guides, at the top of the site as Laravel's are under /docs: on GitHub Pages the base path makes them /docs/routing
// and so on. Laravel's documentation, column for column: the guides on the left, the guide in the middle, "On this page" on the right.
export default function Layout({ children }: LayoutProps<'/'>) {
    const nav: NavSection[] = sections.map((section) => ({
        title: section.title,
        items: section.guides.map((guide) => ({ title: source.getPage([guide])?.data.title ?? guide, url: `/${guide}` })),
    }))

    return (
        <>
            <SiteHeader search />
            <DocsBar sections={nav} />
            <div className="flex-1 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] xl:grid-cols-[16.5rem_minmax(0,1fr)_16.5rem] 2xl:grid-cols-[18rem_minmax(0,1fr)_18rem]">
                <DocsSidebar sections={nav} />
                {children}
            </div>
        </>
    )
}
