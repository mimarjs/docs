// The sidebar: every guide in one section, in the order Laravel's documentation uses where the topics match. The content
// script refuses a guide that is in no section and an entry that names no guide, so a new guide cannot go missing.
export interface Section {
    readonly title: string
    readonly guides: readonly string[]
}

export const sections: readonly Section[] = [
    { title: 'Prologue', guides: ['upgrade', 'coming-from-laravel', 'coming-from-express', 'coming-from-nestjs'] },
    {
        title: 'Getting Started',
        guides: ['installation', 'tutorial', 'configuration', 'structure', 'starter-kits', 'deployment', 'performance'],
    },
    { title: 'Architecture Concepts', guides: ['lifecycle', 'container', 'providers'] },
    {
        title: 'The Basics',
        guides: [
            'routing',
            'middleware',
            'csrf',
            'requests',
            'responses',
            'views',
            'vite',
            'inertia',
            'session',
            'validation',
            'errors',
            'logging',
            'tracing',
            'health',
        ],
    },
    {
        title: 'Digging Deeper',
        guides: [
            'console',
            'context',
            'helpers',
            'cache',
            'queues',
            'events',
            'http-client',
            'scheduling',
            'workflows',
            'rate-limiting',
            'uploads',
            'storage',
            'mail',
            'notifications',
            'feature-flags',
            'broadcasting',
            'websockets',
            'packages',
        ],
    },
    {
        title: 'Security',
        guides: ['security', 'authentication', 'authorization', 'verification', 'encryption', 'hashing', 'passwords', 'socialite'],
    },
    { title: 'Database', guides: ['database', 'queries', 'pagination', 'migrations', 'seeding', 'redis'] },
    { title: 'Models', guides: ['models', 'relationships', 'factories'] },
    { title: 'Testing', guides: ['testing', 'database-testing'] },
]

/** The guide that lists the others: the Guides tab, at /documentation. */
export const index = 'documentation'

/** The section a guide is in, for the label above its title. */
export function sectionOf(guide: string): Section | undefined {
    return sections.find((section) => section.guides.includes(guide))
}
