export const appName = 'Mimar'

/** Where the site is served below its host: `/docs` on GitHub Pages, nothing locally. Set by next.config.mjs. */
export const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? ''

/** The host GitHub Pages serves the site from: a card for a link shared elsewhere needs its full URL. */
export const siteOrigin = 'https://mimarjs.github.io'

/** The version the guides describe, as the version menu shows it. */
export const version = '0.0.x'

export const repository = 'https://github.com/mimarjs/docs'
export const framework = 'https://github.com/mimarjs/framework'
export const starter = 'https://github.com/mimarjs/mimar'
export const installer = 'https://github.com/mimarjs/installer'
export const changelog = `${framework}/blob/main/CHANGELOG.md`
