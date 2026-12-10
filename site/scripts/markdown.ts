// What the content script and the link check both read in a guide: its text without the HTML comments (the hidden setup
// the framework's sample check puts before a sample, which can run over several lines), and the anchors its headings get.

/** The guide without its HTML comments, a comment being lines from `<!--` to `-->` outside a code fence. */
export function withoutComments(markdown: string): string {
    const kept: string[] = []
    let fence: string | null = null
    let comment = false
    for (const line of markdown.split('\n')) {
        const trimmed = line.trim()
        if (comment) {
            if (trimmed.endsWith('-->')) comment = false
            continue
        }
        if (fence === null && trimmed.startsWith('<!--')) {
            comment = !trimmed.endsWith('-->')
            continue
        }
        const marker = /^(`{3,}|~{3,})/.exec(trimmed)?.[1]
        if (marker && fence === null) fence = marker
        else if (marker && trimmed.startsWith(fence ?? '') && trimmed.replace(/[`~]/g, '') === '') fence = null
        kept.push(line)
    }
    return kept.join('\n')
}

/** The lines of a guide that are prose: outside code fences, with inline code taken out. */
export function proseLines(markdown: string): { text: string; line: number }[] {
    const lines: { text: string; line: number }[] = []
    let fence: string | null = null
    markdown.split('\n').forEach((text, index) => {
        const trimmed = text.trim()
        const marker = /^(`{3,}|~{3,})/.exec(trimmed)?.[1]
        if (marker && fence === null) fence = marker
        else if (marker && trimmed.startsWith(fence ?? '') && trimmed.replace(/[`~]/g, '') === '') fence = null
        else if (fence === null) lines.push({ text: text.replace(/(`+)(?:(?!\1).)+\1/g, ''), line: index + 1 })
    })
    return lines
}

/**
 * The anchors of a guide's headings, as GitHub and the site make them (github-slugger): the heading's text in lower case,
 * without punctuation, spaces as hyphens, and `-1`, `-2` after a repeated one.
 */
export function headingAnchors(markdown: string): Set<string> {
    const anchors = new Set<string>()
    const seen = new Map<string, number>()
    let fence: string | null = null
    for (const line of markdown.split('\n')) {
        const trimmed = line.trim()
        const marker = /^(`{3,}|~{3,})/.exec(trimmed)?.[1]
        if (marker && fence === null) fence = marker
        else if (marker && trimmed.startsWith(fence ?? '') && trimmed.replace(/[`~]/g, '') === '') fence = null
        const heading = fence === null ? /^#{1,6}\s+(.*?)\s*#*$/.exec(line) : null
        if (!heading) continue
        const text = heading[1]!
            .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
            .replace(/<[^>]+>/g, '')
            .toLowerCase()
        const base = text.replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '').replace(/ /g, '-')
        const count = seen.get(base)
        anchors.add(count === undefined ? base : `${base}-${count}`)
        seen.set(base, (count ?? 0) + 1)
    }
    return anchors
}
