// Builds the site's content from the guides at the root of this repository, which stay plain Markdown for the copy in
// the mimar package and for `mimar docs`: each guide gets its title as front matter (from its first heading), loses the
// `<!-- snippet -->` markers the framework's sample check reads, has its links to other guides turned into site paths,
// and goes into a folder per sidebar section. The folders are in parentheses, so they do not appear in the URLs.
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { index, sections } from '../sections.ts'

const repository = join(import.meta.dirname, '..', '..')
const content = join(import.meta.dirname, '..', '.content')
const notGuides = new Set(['README.md', 'CONTRIBUTING.md'])

const guides = readdirSync(repository)
    .filter((name) => name.endsWith('.md') && !notGuides.has(name))
    .map((name) => name.slice(0, -'.md'.length))
const known = new Set(guides)
const problems: string[] = []

const listed = sections.flatMap((section) => section.guides)
for (const guide of guides) {
    if (guide !== index && !listed.includes(guide)) problems.push(`${guide}.md is in no section of site/sections.ts`)
}
for (const guide of listed) {
    if (!known.has(guide)) problems.push(`site/sections.ts lists ${guide}, but there is no ${guide}.md`)
    if (listed.indexOf(guide) !== listed.lastIndexOf(guide)) problems.push(`site/sections.ts lists ${guide} twice`)
}

function convert(guide: string): string {
    const lines = readFileSync(join(repository, `${guide}.md`), 'utf8')
        .replace(/\r\n/g, '\n')
        .split('\n')
    const heading = lines.findIndex((line) => line.startsWith('# '))
    if (heading === -1) {
        problems.push(`${guide}.md has no "# " title`)
        return ''
    }
    const title = lines[heading]!.slice(2).trim()
    const body = lines
        .filter((line, number) => number !== heading && !/^<!--.*-->$/.test(line.trim()))
        .join('\n')
        .replace(/\]\(([\w-]+)\.md(#[^)]*)?\)/g, (link, target: string, anchor = '') => {
            if (!known.has(target)) {
                problems.push(`${guide}.md links to ${target}.md, which does not exist`)
                return link
            }
            return `](/docs${target === index ? '' : `/${target}`}${anchor})`
        })
    return `---\ntitle: ${JSON.stringify(title)}\n---\n${body.replace(/^\n+/, '\n')}`
}

const folder = (title: string) => `(${title.toLowerCase().replaceAll(' ', '-')})`
const output = new Map<string, string>([['index.md', convert(index)]])
const rootPages: string[] = []
for (const section of sections) {
    rootPages.push(folder(section.title))
    output.set(join(folder(section.title), 'meta.json'), `${JSON.stringify({ title: section.title, pages: section.guides }, null, 4)}\n`)
    for (const guide of section.guides) if (known.has(guide)) output.set(join(folder(section.title), `${guide}.md`), convert(guide))
}
output.set('meta.json', `${JSON.stringify({ pages: rootPages }, null, 4)}\n`)

if (problems.length > 0) {
    for (const problem of problems) console.error(`content: ${problem}`)
    process.exit(1)
}
rmSync(content, { recursive: true, force: true })
for (const [path, text] of output) {
    mkdirSync(join(content, path, '..'), { recursive: true })
    writeFileSync(join(content, path), text)
}
console.log(`content: ${guides.length} guides in ${sections.length} sections`)
