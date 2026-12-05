import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared'
import { appName, framework } from './shared'

export function baseOptions(): BaseLayoutProps {
    return {
        nav: {
            title: (
                <span className="mimar-wordmark">
                    {appName}
                    <span className="mimar-version">0.0.x alpha</span>
                </span>
            ),
            url: '/',
        },
        githubUrl: framework,
    }
}
