// Mimar's mark set in type, beside the closing call to action: the two halves hatched with slashes, as a drawing
// hatches the walls it cuts through, on a field of dots that fades out at the edges.

const columns = 72
const rows = 26
// The mark's 20-unit square, two columns to a unit because a character is twice as tall as it is wide.
const left = 16
const top = 3

function inMark(column: number, row: number): boolean {
    const a = (column - left + 0.5) / 2
    const b = row - top + 0.5
    if (b < 0 || b > 20) return false
    if (a >= 0 && a <= 8.5) return b >= a
    if (a >= 11.5 && a <= 20) return b >= 20 - a
    return false
}

/** Each row as runs of the same kind, so the page gets a few spans rather than one per character. */
function runs(row: number): { mark: boolean; text: string }[] {
    const out: { mark: boolean; text: string }[] = []
    for (let column = 0; column < columns; column++) {
        const mark = inMark(column, row)
        const char = mark ? '/' : (column + row) % 2 === 0 ? '·' : ' '
        const last = out[out.length - 1]
        if (last && last.mark === mark) last.text += char
        else out.push({ mark, text: char })
    }
    return out
}

export function HatchedMark({ className = '' }: { className?: string }) {
    return (
        <pre
            aria-hidden="true"
            className={`pointer-events-none select-none font-mono text-[10px]/[12px] text-line tracking-normal [mask-image:radial-gradient(closest-side,#000_55%,transparent)] ${className}`}
        >
            {Array.from({ length: rows }, (_, row) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: the rows of a fixed drawing.
                <div key={row}>
                    {runs(row).map((run, index) =>
                        run.mark ? (
                            // biome-ignore lint/suspicious/noArrayIndexKey: runs are positional.
                            <span key={index} className="text-accent">
                                {run.text}
                            </span>
                        ) : (
                            run.text
                        ),
                    )}
                </div>
            ))}
        </pre>
    )
}
