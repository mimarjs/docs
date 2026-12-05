import { createMDX } from 'fumadocs-mdx/next'

const withMDX = createMDX()

// GitHub Pages serves the site below the repository's name; the workflow passes that path as BASE_PATH. The build goes to
// .build, a hidden folder, so the framework's tools, which read every Markdown file in this repository, skip the copies of
// the guides the site serves.
const basePath = process.env.BASE_PATH ?? ''

/** @type {import('next').NextConfig} */
const config = {
    output: 'export',
    reactStrictMode: true,
    basePath,
    distDir: '.build',
    env: { NEXT_PUBLIC_BASE_PATH: basePath },
}

export default withMDX(config)
