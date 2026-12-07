import type { MDXComponents } from 'mdx/types'
import Link from 'next/link'
import type { ComponentProps } from 'react'
import { CodeBlock } from '@/components/copy'
import { basePath } from '@/lib/shared'

// How the guides' Markdown is drawn. The look is in app/global.css under `.guide`.

function heading(Tag: 'h2' | 'h3' | 'h4') {
    return function Heading({ id, children, ...props }: ComponentProps<'h2'>) {
        return (
            <Tag id={id} {...props}>
                {id === undefined ? children : <a href={`#${id}`}>{children}</a>}
            </Tag>
        )
    }
}

function Anchor({ href = '', ...props }: ComponentProps<'a'>) {
    // Links between guides are site paths (scripts/content.ts writes them); Link adds the base path.
    if (href.startsWith('/')) return <Link href={href} {...props} />
    return <a href={href} {...props} />
}

function Image({ src, alt = '', ...props }: ComponentProps<'img'>) {
    // Images in public/ are site paths too (scripts/content.ts writes them); the base path goes in front.
    const url = typeof src === 'string' && src.startsWith('/') ? `${basePath}${src}` : src
    // biome-ignore lint/performance/noImgElement: a static export has no image optimizer for next/image to call
    return <img src={url} alt={alt} loading="lazy" decoding="async" {...props} />
}

// The highlighter passes the language's icon as `icon`, for layouts that draw it; this one does not.
function Pre({ icon: _icon, ...props }: ComponentProps<'pre'> & { icon?: string }) {
    return (
        <CodeBlock>
            <pre {...props} />
        </CodeBlock>
    )
}

function Table(props: ComponentProps<'table'>) {
    return (
        <div className="table-wrap">
            <table {...props} />
        </div>
    )
}

export function getMDXComponents(components?: MDXComponents) {
    return {
        h2: heading('h2'),
        h3: heading('h3'),
        h4: heading('h4'),
        a: Anchor,
        img: Image,
        pre: Pre,
        table: Table,
        ...components,
    } satisfies MDXComponents
}

export const useMDXComponents = getMDXComponents

declare global {
    type MDXProvidedComponents = ReturnType<typeof getMDXComponents>
}
