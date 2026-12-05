'use client'
import { AnchorProvider, TOCItem, type TOCItemType } from 'fumadocs-core/toc'

/** "On this page": the guide's second- and third-level headings, the one being read marked. */
export function Toc({ items }: { items: TOCItemType[] }) {
    const headings = items.filter((item) => item.depth <= 3)
    if (headings.length === 0) return null

    return (
        <AnchorProvider toc={headings} single>
            <nav className="flex flex-col gap-3">
                <p className="font-mono text-[11px]/[normal] text-faint uppercase tracking-[0.06em]">On this page</p>
                <ul className="flex flex-col border-line border-l">
                    {headings.map((item) => (
                        <li key={item.url}>
                            <TOCItem
                                href={item.url}
                                className={`-ml-px block border-transparent border-l py-1 pr-2 text-[13px]/5 text-body tracking-normal hover:border-faint hover:text-ink data-[active=true]:border-accent data-[active=true]:text-ink ${item.depth <= 2 ? 'pl-3.5' : 'pl-6'}`}
                            >
                                {item.title}
                            </TOCItem>
                        </li>
                    ))}
                </ul>
            </nav>
        </AnchorProvider>
    )
}
