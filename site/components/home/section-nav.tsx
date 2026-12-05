'use client'
import { useEffect, useRef, useState } from 'react'

export interface SectionLink {
    readonly id: string
    readonly title: string
}

/**
 * The welcome page's table of contents, beside the sections on wide screens: the section being read is lit, and a bar on
 * the frame's edge moves to it.
 */
export function SectionNav({ sections }: { sections: readonly SectionLink[] }) {
    const [active, setActive] = useState(sections[0]?.id)
    const [bar, setBar] = useState<{ top: number; height: number }>()
    const links = useRef(new Map<string, HTMLAnchorElement>())

    useEffect(() => {
        let frame = 0
        const update = () => {
            cancelAnimationFrame(frame)
            frame = requestAnimationFrame(() => {
                // The last section whose top has passed a third of the way down the window.
                let current = sections[0]?.id
                for (const { id } of sections) {
                    const top = document.getElementById(id)?.getBoundingClientRect().top
                    if (top !== undefined && top <= window.innerHeight / 3) current = id
                }
                setActive(current)
            })
        }
        update()
        window.addEventListener('scroll', update, { passive: true })
        window.addEventListener('resize', update)
        return () => {
            cancelAnimationFrame(frame)
            window.removeEventListener('scroll', update)
            window.removeEventListener('resize', update)
        }
    }, [sections])

    useEffect(() => {
        const link = active === undefined ? undefined : links.current.get(active)
        if (link) setBar({ top: link.offsetTop - 6, height: link.offsetHeight + 12 })
    }, [active])

    return (
        <nav aria-label="On this page" className="relative xl:sticky xl:top-24">
            {bar && (
                <span
                    aria-hidden="true"
                    className="absolute -left-[33px] w-[3px] bg-ink transition-[top,height] duration-300 ease-out motion-reduce:transition-none"
                    style={bar}
                />
            )}
            <ul className="flex flex-col gap-4">
                {sections.map(({ id, title }) => (
                    <li key={id}>
                        <a
                            ref={(element) => {
                                if (element) links.current.set(id, element)
                                else links.current.delete(id)
                            }}
                            href={`#${id}`}
                            aria-current={active === id ? 'location' : undefined}
                            className={`block font-medium text-sm/5 tracking-[-0.01em] transition-colors duration-200 hover:text-ink ${active === id ? 'text-ink' : 'text-faint'}`}
                        >
                            {title}
                        </a>
                    </li>
                ))}
            </ul>
        </nav>
    )
}
