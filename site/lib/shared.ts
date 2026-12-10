export const appName = 'Mimar'

/** What Mimar is, in a sentence: the site's description, and the summary at the top of llms.txt. */
export const summary = 'Mimar is a batteries-included web framework for Node.js, written in TypeScript and inspired by Laravel.'

/** Where the site is served below its host: `/docs` on GitHub Pages, nothing locally. Set by next.config.mjs. */
export const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? ''

/** The host GitHub Pages serves the site from: a card for a link shared elsewhere needs its full URL. */
export const siteOrigin = 'https://mimarjs.github.io'

/** The version the guides describe, as the version menu shows it. */
export const version = '0.0.x'

export const repository = 'https://github.com/mimarjs/docs'
export const framework = 'https://github.com/mimarjs/framework'
/** The application `npm create mimar` makes by default. */
export const baseApplication = 'https://github.com/mimarjs/mimar'
/** The React starter kit: the base application with sign-in, a dashboard and settings. */
export const starterKit = 'https://github.com/mimarjs/react-starter-kit'
export const installer = 'https://github.com/mimarjs/installer'
export const changelog = `${framework}/blob/main/CHANGELOG.md`
