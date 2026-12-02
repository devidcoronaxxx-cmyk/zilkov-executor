import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Zilkov Executor - Open-source Roblox Script Executor',
  description: 'Zilkov Executor - an open-source Roblox Lua script executor for Windows. Native injection and a built-in script hub. Partial UNC coverage; use at your own risk.',
  keywords: ['roblox', 'executor', 'script', 'lua', 'luau', 'zilkov', 'roblox exploit'],
  authors: [{ name: 'Zilkov Team' }],
  openGraph: {
    title: 'Zilkov Executor - Open-source Roblox Script Executor',
    description: 'Open-source Roblox Lua script executor for Windows. Partial UNC coverage; use at your own risk.',
    type: 'website',
    locale: 'en_US',
    siteName: 'Zilkov Executor',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Zilkov Executor',
    description: 'Open-source Roblox Lua script executor for Windows',
  },
  robots: {
    index: true,
    follow: true,
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&family=Space+Grotesk:wght@400;500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body className="antialiased">
        {children}
      </body>
    </html>
  )
}