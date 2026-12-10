import { llms, loader } from 'fumadocs-core/source'
import { metaSchema, pageSchema } from 'fumadocs-core/source/schema'
import { applyMdxPreset } from 'fumadocs-mdx/config'
import { defineDocs } from 'fumadocs-mdx/macro'
import { appName, basePath, summary } from './shared'

// The guides, as scripts/content.ts writes them from the repository's Markdown.
const docs = defineDocs({
    dir: '.content',
    docs: {
        schema: pageSchema,
        // Code in the colors of Laravel's documentation: min-light, and a Palenight theme in the dark.
        mdxOptions: applyMdxPreset({
            rehypeCodeOptions: { themes: { light: 'min-light', dark: 'material-theme-palenight' } },
            // An image keeps its path in public/ (the image component adds the base path) and gets its size from the file.
            remarkImageOptions: { useImport: false, external: false },
        }),
        postprocess: {
            includeProcessedMarkdown: true,
        },
    },
    meta: {
        schema: metaSchema,
    },
})

export const source = loader({
    baseUrl: '/',
    source: docs.toFumadocsSource(),
    plugins: [],
})

/** Each guide as Markdown, and llms.txt, for agents and the "Copy as markdown" button. */
export const docsLlms = llms(source, {
    // The page tree's root is the site: llms.txt starts with its name and a summary.
    renderName: (node) => {
        if (node.type === undefined || node.type === 'root') return appName
        const title = node.type === 'page' ? source.getNodePage(node)?.data.title : undefined
        return title ?? (typeof node.name === 'string' ? node.name : '')
    },
    renderDescription: (node) => {
        if (node.type === undefined || node.type === 'root') return summary
        return (node.type === 'page' ? source.getNodePage(node)?.data.description : undefined) ?? ''
    },
    renderPage: async (page) => `# ${page.data.title}\n\n${await page.data.getText('processed')}`,
    renderUrl: (item) => `${basePath}${/^\/.*\.(md|txt)$/.test(item.url) ? `/llms.mdx${item.url}` : item.url}`,
})

/** Where a guide's Markdown is served. */
export function markdownUrl(slugs: readonly string[]): string {
    return `${basePath}/llms.mdx${slugs.map((slug) => `/${slug}`).join('')}.md`
}
