// Builds the site's content from the guides at the root of this repository, which stay plain Markdown for the copy in
// the mimarjs package and for `mimar docs`: each guide gets its title as front matter (from its first heading), loses its
// HTML comments (the hidden setup the framework's sample check reads), has its links to other guides turned into site paths,
// and goes into a folder per sidebar section. The folders are in parentheses, so they do not appear in the URLs.
// A guide shows an image the site serves from public/ by its published URL, which works on GitHub and in the package's
// copy as well; here that URL becomes a site path, and the site's image component puts the base path in front of it.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { siteOrigin } from '../lib/shared.ts'
import { index, sections } from '../sections.ts'
import { withoutComments } from './markdown.ts'

const repository = join(import.meta.dirname, '..', '..')
const content = join(import.meta.dirname, '..', '.content')
const publicFolder = join(import.meta.dirname, '..', 'public')
/** Where GitHub Pages publishes the site, the address guides give its images by. */
const published = `${siteOrigin}/docs/`
const notGuides = new Set(['README.md', 'CONTRIBUTING.md'])

const guides = readdirSync(repository)
    .filter((name) => name.endsWith('.md') && !notGuides.has(name))
    .map((name) => name.slice(0, -'.md'.length))
const known = new Set(guides)
const problems: string[] = []

/** What each guide covers, from its row in the guide that lists them, as plain text: its description in llms.txt and search. */
const covers = new Map(
    [...readFileSync(join(repository, `${index}.md`), 'utf8').matchAll(/^\| \[[^\]]+\]\(([\w-]+)\.md\) \| (.+) \|$/gm)].map((row) => [
        row[1]!,
        row[2]!.replace(/`([^`]+)`/g, '$1').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'),
    ]),
)

const listed = sections.flatMap((section) => section.guides)
for (const guide of guides) {
    if (guide !== index && !listed.includes(guide)) problems.push(`${guide}.md is in no section of site/sections.ts`)
}
for (const guide of listed) {
    if (!known.has(guide)) problems.push(`site/sections.ts lists ${guide}, but there is no ${guide}.md`)
    if (listed.indexOf(guide) !== listed.lastIndexOf(guide)) problems.push(`site/sections.ts lists ${guide} twice`)
}

function convert(guide: string): string {
    const lines = withoutComments(readFileSync(join(repository, `${guide}.md`), 'utf8').replace(/\r\n/g, '\n')).split('\n')
    const heading = lines.findIndex((line) => line.startsWith('# '))
    if (heading === -1) {
        problems.push(`${guide}.md has no "# " title`)
        return ''
    }
    const title = lines[heading]!.slice(2).trim()
    const body = lines
        .filter((_, number) => number !== heading)
        .join('\n')
        .replace(/\]\(([\w-]+)\.md(#[^)]*)?\)/g, (link, target: string, anchor = '') => {
            if (!known.has(target)) {
                problems.push(`${guide}.md links to ${target}.md, which does not exist`)
                return link
            }
            return `](/${target}${anchor})`
        })
        .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (image, alt: string, url: string) => {
            if (!url.startsWith(published)) return image
            const file = url.slice(published.length)
            if (!existsSync(join(publicFolder, file))) {
                problems.push(`${guide}.md shows ${url}, but site/public has no ${file}`)
                return image
            }
            return `![${alt}](/${file})`
        })
    const description = covers.get(guide)
    const front = description === undefined ? '' : `description: ${JSON.stringify(description)}\n`
    return `---\ntitle: ${JSON.stringify(title)}\n${front}---\n${body.replace(/^\n+/, '\n')}`
}

const folder = (title: string) => `(${title.toLowerCase().replaceAll(' ', '-')})`
const output = new Map<string, string>([[`${index}.md`, convert(index)]])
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
