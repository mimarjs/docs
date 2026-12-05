import { DocsBody, DocsPage, DocsTitle, MarkdownCopyButton } from 'fumadocs-ui/layouts/docs/page'
import { createRelativeLink } from 'fumadocs-ui/mdx'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getMDXComponents } from '@/components/mdx'
import { repository } from '@/lib/shared'
import { markdownUrl, source } from '@/lib/source'
import { index, sectionOf } from '@/sections'

export default async function Page(props: PageProps<'/[[...slug]]'>) {
    const params = await props.params
    const page = source.getPage(params.slug)
    if (!page) notFound()

    const MDX = page.data.body
    const guide = page.slugs[0] ?? index
    const section = sectionOf(guide)

    return (
        <DocsPage
            toc={page.data.toc}
            full={page.data.full}
            breadcrumb={{ enabled: false }}
            tableOfContent={{
                enabled: page.data.toc.length > 0,
                header: (
                    <div className="mimar-copy">
                        <MarkdownCopyButton markdownUrl={markdownUrl(page.slugs)} />
                    </div>
                ),
                footer: (
                    <a className="mimar-edit" href={`${repository}/blob/main/${guide}.md`}>
                        Edit this guide on GitHub
                    </a>
                ),
            }}
        >
            {section && <p className="mimar-section">{section.title}</p>}
            <DocsTitle>{page.data.title}</DocsTitle>
            <DocsBody>
                <MDX components={getMDXComponents({ a: createRelativeLink(source, page) })} />
            </DocsBody>
        </DocsPage>
    )
}

export async function generateStaticParams() {
    return source.generateParams()
}

export async function generateMetadata(props: PageProps<'/[[...slug]]'>): Promise<Metadata> {
    const params = await props.params
    const page = source.getPage(params.slug)
    if (!page) notFound()
    return page.slugs.length === 0 ? {} : { title: page.data.title }
}
