import type { Metadata } from 'next'
import { IBM_Plex_Mono, Instrument_Sans } from 'next/font/google'
import { Providers } from '@/components/providers'
import './global.css'

// Laravel's documentation sets its text in Timeless Sans, a commercial face; Instrument Sans, which laravel.com also
// loads, is the open face nearest to it. Code and labels are IBM Plex Mono, as there.
const sans = Instrument_Sans({ subsets: ['latin'], variable: '--font-instrument' })
const mono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-plex' })

export const metadata: Metadata = {
    title: { template: '%s | Mimar', default: 'Mimar: a web framework for Node.js, written in TypeScript' },
    description: 'Mimar is a batteries-included web framework for Node.js, written in TypeScript and inspired by Laravel.',
}

export default function Layout({ children }: LayoutProps<'/'>) {
    return (
        <html lang="en" className={`${sans.variable} ${mono.variable}`} suppressHydrationWarning>
            <body className="flex min-h-svh flex-col bg-surface font-sans text-ink antialiased">
                <Providers>{children}</Providers>
            </body>
        </html>
    )
}
