import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { CopyMarkdown, EditOnGitHub } from '@/components/copy'
import { getMDXComponents } from '@/components/mdx'
import { Toc } from '@/components/toc'
import { repository } from '@/lib/shared'
import { markdownUrl, source } from '@/lib/source'
import { index, sectionOf } from '@/sections'

export default async function Page(props: PageProps<'/docs/[[...slug]]'>) {
    const params = await props.params
    const page = source.getPage(params.slug)
    if (!page) notFound()

    const MDX = page.data.body
    const guide = page.slugs[0] ?? index
    const section = sectionOf(guide)

    return (
        <>
            <main className="min-w-0 px-4 pt-10 pb-24 md:px-12 lg:px-14 lg:pt-14">
                <div className="mx-auto w-full max-w-[46rem]">
                    {section && (
                        <div className="mb-4 font-mono text-[11px]/[normal] text-faint uppercase tracking-[0.06em]">{section.title}</div>
                    )}
                    <h1 className="mb-8 font-medium text-[40px]/[44px] text-ink tracking-[-0.03em] max-md:text-[32px]/[38px]">
                        {page.data.title}
                    </h1>
                    <div className="guide">
                        <MDX components={getMDXComponents()} />
                    </div>
                </div>
            </main>
            <div className="max-xl:hidden">
                <div className="clean-scrollbar sticky top-[var(--docs-header)] max-h-[calc(100dvh-var(--docs-header))] overflow-y-auto overscroll-contain px-8 pt-14 pb-16">
                    <div className="flex flex-col gap-10">
                        <div className="flex flex-col items-start gap-3">
                            <CopyMarkdown url={markdownUrl(page.slugs)} />
                            <EditOnGitHub href={`${repository}/blob/main/${guide}.md`} />
                        </div>
                        <Toc items={page.data.toc} />
                    </div>
                </div>
            </div>
        </>
    )
}

export async function generateStaticParams() {
    return source.generateParams()
}

export async function generateMetadata(props: PageProps<'/docs/[[...slug]]'>): Promise<Metadata> {
    const params = await props.params
    const page = source.getPage(params.slug)
    if (!page) notFound()
    return { title: page.slugs.length === 0 ? 'Documentation' : page.data.title }
}
