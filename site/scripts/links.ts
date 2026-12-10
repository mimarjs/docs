// Checks the links in the guides at the root of this repository and in the site's own pages, without a network:
// - a link to another guide or file names one that exists, and its anchor names a heading in that guide;
// - a link to a heading in the same guide names one that is there;
// - every guide is listed in documentation.md, the page that lists the others;
// - the site's own links to guides (`href="/installation"`) name a guide.
// Links to other sites are left alone: they would make the check depend on the network.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { index } from '../sections.ts'
import { headingAnchors, proseLines, withoutComments } from './markdown.ts'

const repository = join(import.meta.dirname, '..', '..')
const site = join(import.meta.dirname, '..')
const notGuides = new Set(['README.md', 'CONTRIBUTING.md'])

const files = readdirSync(repository).filter((name) => name.endsWith('.md'))
const guides = files.filter((name) => !notGuides.has(name))
const texts = new Map(files.map((name) => [name, withoutComments(readFileSync(join(repository, name), 'utf8').replace(/\r\n/g, '\n'))]))
const anchors = new Map([...texts].map(([name, text]) => [name, headingAnchors(text)]))
const problems: string[] = []
let checked = 0

for (const [file, text] of texts) {
    for (const { text: line, line: number } of proseLines(text)) {
        for (const match of line.matchAll(/!?\[(?:[^\]]|\][^(])*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
            const target = match[1]!
            if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue
            checked++
            const where = `${file}:${number}`
            const [path, anchor] = target.split('#', 2) as [string, string | undefined]
            const linked = path === '' ? file : path
            if (path !== '' && !existsSync(join(repository, path))) {
                problems.push(`${where} links to ${path}, which does not exist`)
                continue
            }
            if (anchor === undefined) continue
            const headings = anchors.get(linked)
            if (!headings) problems.push(`${where} links to an anchor in ${linked}, which is not a guide`)
            else if (!headings.has(decodeURIComponent(anchor)))
                problems.push(`${where} links to #${anchor}, which is no heading in ${linked}`)
        }
    }
}

const listed = new Set([...(texts.get(`${index}.md`) ?? '').matchAll(/\]\(([\w-]+\.md)\)/g)].map((match) => match[1]!))
for (const guide of guides) {
    if (guide !== `${index}.md` && !listed.has(guide)) problems.push(`${guide} is not listed in ${index}.md`)
}

/** The site's own source files, for their links to guides. */
function sources(folder: string): string[] {
    return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
        const path = join(folder, entry.name)
        if (entry.isDirectory()) return sources(path)
        return /\.(ts|tsx)$/.test(entry.name) ? [path] : []
    })
}
for (const file of ['app', 'components', 'lib'].flatMap((folder) => sources(join(site, folder)))) {
    readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, number) => {
            for (const match of line.matchAll(/href(?:=|: )["'`]\/([a-z][\w-]*)(?:#([\w-]+))?["'`]/g)) {
                checked++
                const guide = `${match[1]}.md`
                const where = `site/${relative(site, file)}:${number + 1}`
                if (!texts.has(guide) || notGuides.has(guide)) problems.push(`${where} links to /${match[1]}, which is no guide`)
                else if (match[2] && !anchors.get(guide)?.has(match[2]))
                    problems.push(`${where} links to /${match[1]}#${match[2]}, which is no heading there`)
            }
        })
}

if (problems.length > 0) {
    for (const problem of problems) console.error(`links: ${problem}`)
    process.exit(1)
}
console.log(`links: ${checked} links in ${files.length} guides and the site's pages lead somewhere, and ${index}.md lists every guide`)
