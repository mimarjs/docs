import { type BundledLanguage, codeToTokens, type ThemeRegistrationRaw } from 'shiki'

// The code on the welcome page, in the near-monochrome colors of laravel.com's framework pages: the words you write in
// ink, the language's own words in grey, strings and tags in brick. The colors are CSS variables, set for each theme in
// global.css, so one rendering serves both.
const color = (name: string) => `var(--code-${name})`

const theme: ThemeRegistrationRaw = {
    name: 'mimar-home',
    type: 'dark',
    colors: { 'editor.foreground': color('fg'), 'editor.background': 'var(--card-panel)' },
    settings: [
        { settings: { foreground: color('fg') } },
        { scope: ['comment', 'punctuation.definition.comment'], settings: { foreground: color('comment') } },
        {
            scope: ['keyword', 'storage', 'storage.type', 'storage.modifier', 'keyword.operator.new', 'constant.language'],
            settings: { foreground: color('keyword') },
        },
        { scope: ['punctuation', 'meta.brace', 'keyword.operator'], settings: { foreground: color('punctuation') } },
        { scope: ['string', 'constant.numeric', 'punctuation.definition.string'], settings: { foreground: color('string') } },
        { scope: ['entity.name.tag', 'support.class.component'], settings: { foreground: color('string') } },
        { scope: ['entity.other.attribute-name'], settings: { foreground: color('punctuation') } },
    ],
}

/** A source file's name and its code, drawn as a raised card with line numbers, as laravel.com draws them. */
export async function CodeCard({ file, lang, code }: { file: string; lang: BundledLanguage; code: string }) {
    const { tokens } = await codeToTokens(code.trim(), { lang, theme })
    return (
        <CardFrame file={file}>
            <div className="hide-scrollbar flex-1 overflow-x-auto font-mono text-[13px]/5 tracking-normal [font-variant-ligatures:none]">
                <div className="home-code min-h-full w-max min-w-full bg-[linear-gradient(to_right,var(--card-gutter)_33.5px,transparent_33.5px)] py-1.5">
                    {tokens.map((line, index) => (
                        // biome-ignore lint/suspicious/noArrayIndexKey: the lines of a fixed snippet never move.
                        <div key={index} className="home-code-line flex pr-3">
                            <span className="w-8 shrink-0 select-none px-2 py-1 text-right text-(--code-number) tabular-nums">
                                {index + 1}
                            </span>
                            <span className="box-content min-h-[1lh] whitespace-pre py-1 pl-3">
                                {line.map((token, at) => (
                                    // biome-ignore lint/suspicious/noArrayIndexKey: tokens are positional.
                                    <span key={at} style={{ color: token.color }}>
                                        {token.content}
                                    </span>
                                ))}
                            </span>
                        </div>
                    ))}
                </div>
            </div>
        </CardFrame>
    )
}

/** The card around a code sample or a file tree: a title bar with the file's name over a darker panel. */
export function CardFrame({ file, children }: { file: string; children: React.ReactNode }) {
    return (
        <div className="flex min-w-0 flex-1 flex-col pr-2.5 pb-2.5">
            <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-(--card-frame) px-1 pb-1 shadow-[inset_0_1.5px_0_var(--card-inset),10px_10px_0_var(--card-shadow),0_1px_2px_var(--card-shadow),0_0_0_1px_var(--card-edge)]">
                <div className="flex shrink-0 items-center gap-3 px-2 py-2 font-mono text-[13px]/5 text-muted tracking-normal">
                    <CodeFileIcon className="size-4 shrink-0" />
                    <span className="min-w-0 truncate">{file}</span>
                </div>
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[1px] bg-(--card-panel) text-(--code-fg) shadow-[0_0_0_1px_var(--card-panel-edge)]">
                    {children}
                </div>
            </div>
        </div>
    )
}

function CodeFileIcon(props: React.SVGProps<SVGSVGElement>) {
    return (
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" aria-hidden="true" {...props}>
            <path d="M5.5 5 2.5 8l3 3M10.5 5l3 3-3 3" />
        </svg>
    )
}
