'use client'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { CheckIcon, CodeCopiedIcon, CodeCopyIcon, CopyIcon, GitHubIcon } from '@/components/icons'

/** Says "Copied" for a moment after a copy: two seconds, as Laravel's documentation does. */
function useCopied(): [boolean, () => void] {
    const [copied, setCopied] = useState(false)
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
    useEffect(() => () => clearTimeout(timer.current), [])
    return [
        copied,
        () => {
            setCopied(true)
            clearTimeout(timer.current)
            timer.current = setTimeout(() => setCopied(false), 2000)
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
            {copied ? (
                <CheckIcon className="size-4 text-faint group-hover:text-ink dark:text-body" />
            ) : (
                <CopyIcon className="size-4 text-faint group-hover:text-ink dark:text-body" />
            )}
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

/**
 * A code block and its copy button, drawn as Laravel's documentation draws them: a 24px square 10px in from the corner,
 * no border, hidden until the pointer is over the block (always shown on touch screens), a green check for two seconds
 * after a copy.
 */
export function CodeBlock({ children }: { children: ReactNode }) {
    const ref = useRef<HTMLDivElement>(null)
    const [copied, markCopied] = useCopied()

    return (
        <div className="code-block group relative mt-4 mb-6 w-full max-w-full border border-line bg-code font-mono text-[13px] text-ink">
            <button
                type="button"
                title="Copy code"
                aria-label={copied ? 'Copied code' : 'Copy code'}
                onClick={async () => {
                    await navigator.clipboard.writeText(ref.current?.querySelector('pre')?.textContent ?? '')
                    markCopied()
                }}
                className={`absolute top-2.5 right-2.5 z-10 size-6 bg-code-button p-[5px] text-body transition-opacity duration-150 hover:bg-code-button-hover hover:text-ink focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100 ${copied ? 'opacity-100' : 'opacity-0'}`}
            >
                {copied ? <CodeCopiedIcon className="size-full text-green-600" /> : <CodeCopyIcon className="size-full" />}
            </button>
            <span role="status" className="sr-only">
                {copied ? 'Copied to clipboard' : ''}
            </span>
            <div ref={ref} className="overflow-x-auto py-4 pr-4 pl-4 xl:pr-16">
                {children}
            </div>
        </div>
    )
}

/** A command to copy, on the welcome page. */
export function CopyCommand({ command }: { command: string }) {
    const [copied, markCopied] = useCopied()
    return (
        <div className="flex h-10 w-fit max-w-full items-center gap-3 border border-line bg-raised pr-1 pl-4 font-mono text-ink text-sm tracking-normal">
            <span className="hide-scrollbar min-w-0 select-all overflow-x-auto whitespace-nowrap">
                <span className="text-accent">$ </span>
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
