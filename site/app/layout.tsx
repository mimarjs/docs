import type { Metadata } from 'next'
import { IBM_Plex_Mono, Instrument_Sans } from 'next/font/google'
import { Provider } from '@/components/provider'
import './global.css'

const sans = Instrument_Sans({ subsets: ['latin'], variable: '--font-instrument' })
const mono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-plex' })

export const metadata: Metadata = {
    title: { template: '%s | Mimar', default: 'Mimar documentation' },
    description: 'The guides for Mimar, a batteries-included web framework for Node.js written in TypeScript.',
}

export default function Layout({ children }: LayoutProps<'/'>) {
    return (
        <html lang="en" className={`${sans.variable} ${mono.variable}`} suppressHydrationWarning>
            <body className="flex min-h-screen flex-col">
                <Provider>{children}</Provider>
            </body>
        </html>
    )
}
