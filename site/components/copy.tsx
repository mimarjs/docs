'use client'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { CheckIcon, CopyIcon, GitHubIcon } from '@/components/icons'

/** Says "Copied" for a moment after a copy. */
function useCopied(): [boolean, () => void] {
    const [copied, setCopied] = useState(false)
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
    useEffect(() => () => clearTimeout(timer.current), [])
    return [
        copied,
        () => {
            setCopied(true)
            clearTimeout(timer.current)
            timer.current = setTimeout(() => setCopied(false), 1500)
        },
    ]
}

/** "Copy as markdown" above the table of contents: the guide's Markdown, for pasting into an agent. */
export function CopyMarkdown({ url }: { url: string }) {
    const [copied, markCopied] = useCopied()
    return (
        <button
            type="button"
            onClick={async () => {
                const response = await fetch(url)
                await navigator.clipboard.writeText(await response.text())
                markCopied()
            }}
            className="group inline-flex items-center gap-2 font-medium text-body text-xs tracking-normal hover:text-ink"
        >
            {copied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
            {copied ? 'Copied' : 'Copy as markdown'}
        </button>
    )
}

export function EditOnGitHub({ href }: { href: string }) {
    return (
        <a href={href} className="inline-flex items-center gap-2 font-medium text-body text-xs tracking-normal hover:text-ink">
            <GitHubIcon className="size-3.5" />
            Edit on GitHub
        </a>
    )
}

/** A code block with its copy button, which shows when the pointer is over the block. */
export function CodeBlock({ children }: { children: ReactNode }) {
    const ref = useRef<HTMLDivElement>(null)
    const [copied, markCopied] = useCopied()

    return (
        <div className="code-block group relative my-6 w-full max-w-full border border-line bg-code font-mono text-[13px] text-ink">
            <div ref={ref} className="overflow-x-auto py-4 pr-4 pl-4 xl:pr-16">
                {children}
            </div>
            <button
                type="button"
                title="Copy to clipboard"
                onClick={async () => {
                    await navigator.clipboard.writeText(ref.current?.querySelector('pre')?.textContent ?? '')
                    markCopied()
                }}
                className="absolute top-2 right-2 flex size-8 items-center justify-center border border-line bg-code text-body opacity-0 transition-opacity hover:text-ink focus-visible:opacity-100 group-hover:opacity-100"
            >
                {copied ? <CheckIcon className="size-4" /> : <CopyIcon className="size-4" />}
                <span className="sr-only">{copied ? 'Copied' : 'Copy to clipboard'}</span>
            </button>
        </div>
    )
}

/** A command to copy, on the welcome page. */
export function CopyCommand({ command }: { command: string }) {
    const [copied, markCopied] = useCopied()
    return (
        <div className="flex h-10 items-center gap-3 border border-line bg-raised pr-1 pl-4 font-mono text-[13px] text-ink">
            <span className="select-all whitespace-nowrap">
                <span className="text-faint">$ </span>
                {command}
            </span>
            <button
                type="button"
                title="Copy the command"
                onClick={async () => {
                    await navigator.clipboard.writeText(command)
                    markCopied()
                }}
                className="ml-auto flex size-8 items-center justify-center text-body hover:bg-hover hover:text-ink"
            >
                {copied ? <CheckIcon className="size-4" /> : <CopyIcon className="size-4" />}
                <span className="sr-only">{copied ? 'Copied' : 'Copy the command'}</span>
            </button>
        </div>
    )
}
