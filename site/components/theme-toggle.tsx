'use client'
import { useTheme } from 'next-themes'
import { useEffect, useState } from 'react'
import { MonitorIcon, MoonIcon, SunIcon } from '@/components/icons'

// One button that shows the current theme and moves to the next: the system's, light, dark, then the system's again.
const next = {
    system: { theme: 'light', label: 'Switch to light mode', Icon: MonitorIcon },
    light: { theme: 'dark', label: 'Switch to dark mode', Icon: SunIcon },
    dark: { theme: 'system', label: 'Switch to system theme', Icon: MoonIcon },
} as const

export function ThemeToggle({ className = '' }: { className?: string }) {
    const { theme, setTheme } = useTheme()
    const [mounted, setMounted] = useState(false)
    useEffect(() => setMounted(true), [])

    // The stored theme is known only in the browser, so the first render shows the system's.
    const current = mounted && (theme === 'light' || theme === 'dark') ? theme : 'system'
    const { theme: target, label, Icon } = next[current]

    return (
        <button
            type="button"
            title={label}
            onClick={() => setTheme(target)}
            className={`flex size-8 items-center justify-center text-body hover:bg-soft hover:text-ink ${className}`}
        >
            <Icon className="size-4.5" />
            <span className="sr-only">{label}</span>
        </button>
    )
}
