'use client'
import { ThemeProvider } from 'next-themes'
import type { ReactNode } from 'react'
import { SearchProvider } from '@/components/search'

export function Providers({ children }: { children: ReactNode }) {
    return (
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
            <SearchProvider>{children}</SearchProvider>
        </ThemeProvider>
    )
}
