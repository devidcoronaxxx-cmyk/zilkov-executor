'use client'

import { useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'

/* ---------------------------------- Icons --------------------------------- */

type IconProps = { className?: string }

const Icon = {
  logo: ({ className }: IconProps) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M13 2 4.5 13.5H11L9 22l8.5-11.5H12L13 2Z" />
    </svg>
  ),
  download: ({ className }: IconProps) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5" /><path d="M12 15V3" />
    </svg>
  ),
  play: ({ className }: IconProps) => (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.14v13.72a1 1 0 0 0 1.54.84l10.29-6.86a1 1 0 0 0 0-1.68L9.54 4.3A1 1 0 0 0 8 5.14Z" /></svg>
  ),
  zap: ({ className }: IconProps) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" />
    </svg>
  ),
  shield: ({ className }: IconProps) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" /><path d="m9 12 2 2 4-4" />
    </svg>
  ),
  layers: ({ className }: IconProps) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="m12 2 9 5-9 5-9-5 9-5Z" /><path d="m3 12 9 5 9-5" /><path d="m3 17 9 5 9-5" />
    </svg>
  ),
  search: ({ className }: IconProps) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" />
    </svg>
  ),
  terminal: ({ className }: IconProps) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="m4 17 6-6-6-6" /><path d="M12 19h8" />
    </svg>
  ),
  check: ({ className }: IconProps) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
      <path d="m5 13 4 4L19 7" />
    </svg>
  ),
  arrowRight: ({ className }: IconProps) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12h14" /><path d="m13 6 6 6-6 6" />
    </svg>
  ),
  chevronDown: ({ className }: IconProps) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="m6 9 6 6 6-6" />
    </svg>
  ),
  cpu: ({ className }: IconProps) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <rect x="6" y="6" width="12" height="12" rx="2" /><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3" />
    </svg>
  ),
  sparkles: ({ className }: IconProps) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8" />
    </svg>
  ),
  gauge: ({ className }: IconProps) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 14 8 9" /><path d="M4 19a9 9 0 1 1 16 0" />
    </svg>
  ),
  github: ({ className }: IconProps) => (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.1-1.47-1.1-1.47-.9-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.52 2.34 1.08 2.9.83.09-.65.35-1.09.63-1.34-2.22-.25-4.56-1.11-4.56-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.5 9.5 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2Z" />
    </svg>
  ),
  discord: ({ className }: IconProps) => (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M20.3 4.4A19.8 19.8 0 0 0 15.4 3l-.2.5a18 18 0 0 0-6.4 0L8.6 3a19.8 19.8 0 0 0-4.9 1.5C.6 9 .1 13.4.4 17.8a20 20 0 0 0 6 3l.8-1.4a13 13 0 0 1-1.7-.8c.1-.1.3-.2.4-.3a14.3 14.3 0 0 0 12.2 0c.1.1.3.2.4.3-.5.3-1.1.6-1.7.8l.8 1.4a20 20 0 0 0 6-3c.4-5.1-.6-9.4-3.3-13.4ZM8.3 15.3c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Zm7.4 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Z" />
    </svg>
  ),
  box: ({ className }: IconProps) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="m21 8-9-5-9 5 9 5 9-5Z" /><path d="M3 8v8l9 5 9-5V8" /><path d="M12 13v8" />
    </svg>
  ),
  windows: ({ className }: IconProps) => (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M3 5.5 10.5 4.4v7.1H3V5.5Zm0 13 7.5 1.1v-7H3v5.9Zm8.5 1.3L21 21V12.5h-9.5v7.3Zm0-15.6v7.3H21V3l-9.5 1.2Z" />
    </svg>
  ),
}

/* -------------------------------- Data ----------------------------------- */

const navLinks = [
  { label: 'Features', href: '#features' },
  { label: 'Showcase', href: '#showcase' },
  { label: 'Download', href: '#download' },
  { label: 'FAQ', href: '#faq' },
]

const stats = [
  { value: 'Open', label: 'Source code' },
  { value: 'Partial', label: 'UNC coverage' },
  { value: 'Win', label: 'Windows 10 / 11' },
  { value: '<1s', label: 'Injection time' },
]

const features: { title: string; description: string; icon: ReactNode; span?: boolean }[] = [
  {
    title: 'Built for Lua',
    description: 'A broad and growing subset of the UNC API is implemented. Full sUNC conformance is not claimed yet — see the docs for the current status.',
    icon: <Icon.shield className="h-6 w-6" />,
    span: true,
  },
  {
    title: 'Instant injection',
    description: 'A hardened loader that attaches in under a second without touching your gameplay.',
    icon: <Icon.zap className="h-6 w-6" />,
  },
  {
    title: 'Script hub built in',
    description: 'A searchable hub that pulls scripts from public sources, with tags and one-click execution.',
    icon: <Icon.layers className="h-6 w-6" />,
  },
  {
    title: 'Multi-instance',
    description: 'Run several Roblox clients side by side and target any of them from one window.',
    icon: <Icon.cpu className="h-6 w-6" />,
  },
  {
    title: 'Live console',
    description: 'See prints, warnings and errors in real time with a clean, filterable terminal.',
    icon: <Icon.terminal className="h-6 w-6" />,
  },
  {
    title: 'Kept up to date',
    description: 'Offsets are refreshed by hand when Roblox ships a new build, and a release is tagged once verified. No silent auto-updates.',
    icon: <Icon.sparkles className="h-6 w-6" />,
  },
]

const codeLines: { n: number; content: ReactNode }[] = [
  { n: 1, content: <><span className="text-[#c792ea]">local</span> <span className="text-[#82aaff]">Players</span> = <span className="text-[#82aaff]">game</span>:<span className="text-[#82aaff]">GetService</span>(<span className="text-[#c3e88d]">&quot;Players&quot;</span>)</> },
  { n: 2, content: <><span className="text-[#c792ea]">local</span> <span className="text-[#82aaff]">me</span> = <span className="text-[#82aaff]">Players</span>.<span className="text-[#f78c6c]">LocalPlayer</span></> },
  { n: 3, content: <>&nbsp;</> },
  { n: 4, content: <><span className="text-[#546e7a]">-- fly, farm, teleport... anything</span></> },
  { n: 5, content: <><span className="text-[#82aaff]">me</span>.<span className="text-[#82aaff]">Character</span>:<span className="text-[#82aaff]">FindFirstChild</span>(<span className="text-[#c3e88d]">&quot;Humanoid&quot;</span>)</> },
  { n: 6, content: <>&nbsp;&nbsp;:<span className="text-[#82aaff]">ChangeState</span>(<span className="text-[#f78c6c]">Enum</span>.<span className="text-[#ffcb6b]">HumanoidStateType</span>.<span className="text-[#ffcb6b]">Physics</span>)</> },
  { n: 7, content: <>&nbsp;</> },
  { n: 8, content: <><span className="text-[#82aaff]">print</span>(<span className="text-[#c3e88d]">&quot;loaded by </span><span className="text-[#00e6b8]">&quot;</span><span className="text-[#c3e88d]">Zilkov&quot;</span>)</> },
]

const consoleLines = [
  { time: '00:00', type: 'info', text: 'Attaching to RobloxPlayerBeta.exe' },
  { time: '00:01', type: 'ok', text: 'Injected • build 0.748.0.10422' },
  { time: '00:01', type: 'dim', text: 'UNC coverage: partial' },
  { time: '00:02', type: 'ok', text: 'loaded by Zilkov' },
]

const scripts = [
  { name: 'Universal ESP', tag: 'Visual' },
  { name: 'Infinite Yield', tag: 'Admin' },
  { name: 'Blox Fruits Farm', tag: 'Farm' },
  { name: 'Arsenal Aim', tag: 'Combat' },
]

const faqs = [
  {
    q: 'Is Zilkov free?',
    a: 'Yes. Both the installer and the portable build are completely free, with every feature unlocked. No keys, no paywalls.',
  },
  {
    q: 'Which Roblox versions are supported?',
    a: 'Built for current Windows clients. When Roblox ships a new build, offsets and the loader may need an update — check the releases page for a matching version before injecting.',
  },
  {
    q: 'Do I need to disable my antivirus?',
    a: 'Some engines flag any injector as a false positive. Add the Zilkov folder to your exclusions once and you will not be bothered again.',
  },
  {
    q: 'Installer or portable?',
    a: 'The installer adds start-menu shortcuts and file associations for .lua/.luau. The portable build is a single executable you can run without installing.',
  },
  {
    q: 'Do I need Python, Node.js or a terminal?',
    a: 'No. Zilkov is a normal Windows app: install it (or run the portable exe) and click Inject. Everything it needs is bundled — no console windows, scripts or extra executables.',
  },
  {
    q: 'Where can I get help?',
    a: 'Join the Discord community for setup help, script requests and release announcements.',
  },
]

/* --------------------------------- Page ---------------------------------- */

export default function Home() {
  const [scrolled, setScrolled] = useState(false)
  const [mounted, setMounted] = useState(false)
  const [openFaq, setOpenFaq] = useState<number | null>(0)

  useEffect(() => {
    setMounted(true)
    const onScroll = () => setScrolled(window.scrollY > 24)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })

    const observer = new IntersectionObserver(
      (entries) => entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible')
          observer.unobserve(entry.target)
        }
      }),
      { threshold: 0.12, rootMargin: '0px 0px -60px 0px' }
    )
    document.querySelectorAll('.reveal').forEach((el) => observer.observe(el))

    return () => {
      window.removeEventListener('scroll', onScroll)
      observer.disconnect()
    }
  }, [])

  return (
    <div className="relative min-h-screen overflow-hidden bg-bg text-fg">

      {/* ───────────── Navigation ───────────── */}
      <header className={`fixed inset-x-0 top-0 z-50 transition-all duration-300 ${scrolled ? 'glass-strong border-b border-border/80' : 'border-b border-transparent'}`}>
        <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between px-5 sm:px-8">
          <Link href="#" className="group flex items-center gap-2.5">
            <span className="relative grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-accent to-[#0088ff] text-[#04120f] shadow-accent">
              <Icon.logo className="h-5 w-5" />
            </span>
            <span className="text-[1.35rem] font-bold tracking-tight">
              Zilkov<span className="text-accent">.</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex">
            {navLinks.map((link) => (
              <Link
                key={link.label}
                href={link.href}
                className="rounded-lg px-4 py-2 text-sm font-medium text-fg-muted transition-colors hover:bg-white/5 hover:text-fg"
              >
                {link.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-3">
            <a
              href="/source"
              target="_blank"
              rel="noopener"
              aria-label="View source on GitHub"
              className="hidden h-9 w-9 place-items-center rounded-lg border border-border text-fg-muted transition-colors hover:border-accent/40 hover:text-fg sm:grid"
            >
              <Icon.github className="h-4 w-4" />
            </a>
            <span className="hidden items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-fg-muted sm:inline-flex">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full rounded-full bg-accent opacity-75" style={{ animation: 'pingSoft 2s cubic-bezier(0,0,0.2,1) infinite' }} />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-accent" />
              </span>
              v8.0.0
            </span>
            <Link href="#download" className="btn-primary !px-5 !py-2.5 text-sm">
              Download
            </Link>
          </div>
        </div>
      </header>

      {/* ───────────── Hero ───────────── */}
      <section className="relative isolate overflow-hidden pb-20 pt-32 sm:pt-40 lg:pb-28">
        <div className="glow-orb left-[-10%] top-[-8%] h-[420px] w-[420px] animate-drift bg-accent/25" />
        <div className="glow-orb right-[-6%] top-[22%] h-[380px] w-[380px] animate-drift bg-[#0088ff]/20" style={{ animationDelay: '-6s' }} />
        <div className="absolute inset-0 bg-grid-fade opacity-70" />
        <div className="noise" />

        <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-5 sm:px-8 lg:grid-cols-[1.05fr_1fr] lg:gap-10">
          {/* copy */}
          <div className="text-center lg:text-left">
            <div className={`mb-6 inline-flex items-center gap-2 rounded-full border border-accent/25 bg-accent-dim px-4 py-1.5 text-xs font-semibold text-accent ${mounted ? 'animate-fade-in' : 'opacity-0'}`}>
              <Icon.sparkles className="h-3.5 w-3.5" />
              Open-source · Windows Lua executor
            </div>

            <h1 className={`text-balance text-[2.9rem] font-bold leading-[1.02] tracking-tight sm:text-6xl lg:text-[4.6rem] ${mounted ? 'animate-slide-up' : 'opacity-0'}`}>
              Own every
              <br />
              game you <span className="gradient-text">play.</span>
            </h1>

            <p className={`mx-auto mt-6 max-w-xl text-balance text-lg leading-relaxed text-fg-muted lg:mx-0 ${mounted ? 'animate-slide-up opacity-0 delay-100' : 'opacity-0'}`}>
              Zilkov is an open-source Roblox executor built for people who care about
              speed, stability and transparency. Inject in under a second and run scripts
              with an honest, steadily improving feature set. Use it at your own risk.
            </p>

            <div className={`mt-9 flex flex-col items-center gap-3 sm:flex-row lg:justify-start ${mounted ? 'animate-slide-up opacity-0 delay-200' : 'opacity-0'}`}>
              <Link href="#download" className="btn-primary w-full !py-4 text-base sm:w-auto">
                <Icon.download className="h-5 w-5" />
                Download for Windows
              </Link>
              <Link href="#showcase" className="btn-secondary w-full !py-4 text-base sm:w-auto">
                <Icon.play className="h-4 w-4" />
                See it in action
              </Link>
            </div>

            <div className={`mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-fg-subtle lg:justify-start ${mounted ? 'animate-fade-in opacity-0 delay-300' : 'opacity-0'}`}>
              <span className="inline-flex items-center gap-1.5"><Icon.windows className="h-3.5 w-3.5" /> Windows 10 / 11</span>
              <span className="inline-flex items-center gap-1.5"><Icon.shield className="h-3.5 w-3.5" /> No key system</span>
              <span className="inline-flex items-center gap-1.5"><Icon.zap className="h-3.5 w-3.5" /> Free forever</span>
              <a href="/source" target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 transition-colors hover:text-accent">
                <Icon.github className="h-3.5 w-3.5" /> 100% open source
              </a>
            </div>
          </div>

          {/* product mock */}
          <div className={`relative ${mounted ? 'animate-fade-in opacity-0 delay-300' : 'opacity-0'}`}>
            <div className="animate-float">
              <div className="relative overflow-hidden rounded-2xl border border-border-bright bg-[#0b0b12] shadow-[0_50px_120px_-40px_rgba(0,0,0,0.9)]">
                {/* window chrome */}
                <div className="flex items-center justify-between border-b border-border bg-[#12121b] px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className="terminal-dot bg-[#ff5f57]" />
                    <span className="terminal-dot bg-[#febc2e]" />
                    <span className="terminal-dot bg-[#28c840]" />
                  </div>
                  <div className="flex items-center gap-2 rounded-md border border-border bg-bg px-3 py-1 text-[11px] font-medium text-fg-muted">
                    <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                    RobloxPlayerBeta.exe
                  </div>
                  <span className="text-[11px] text-fg-subtle">Zilkov 8.0</span>
                </div>

                <div className="grid grid-cols-[130px_1fr] sm:grid-cols-[160px_1fr]">
                  {/* sidebar */}
                  <div className="border-r border-border bg-[#0e0e16] p-3">
                    <div className="mb-3 flex items-center gap-2 rounded-lg border border-border bg-bg px-2.5 py-1.5 text-[10px] text-fg-subtle">
                      <Icon.search className="h-3 w-3" /> Search scripts
                    </div>
                    <p className="mb-2 px-1 text-[9px] font-semibold uppercase tracking-widest text-fg-subtle">Popular</p>
                    <div className="space-y-1">
                      {scripts.map((s, i) => (
                        <div key={s.name} className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-[10px] ${i === 0 ? 'bg-accent-dim text-accent' : 'text-fg-muted'}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${i === 0 ? 'bg-accent' : 'bg-fg-subtle/50'}`} />
                          <span className="truncate">{s.name}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* editor */}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 border-b border-border bg-[#0e0e16] px-3 py-2">
                      <span className="rounded-md border border-border bg-bg px-2.5 py-1 text-[10px] text-fg-muted">main.lua</span>
                      <span className="rounded-md px-2 py-1 text-[10px] text-fg-subtle">+</span>
                    </div>
                    <div className="code-block !rounded-none !border-0 !bg-[#0b0b12] !p-3 text-[10.5px] leading-relaxed sm:text-[11px]">
                      {codeLines.map((line) => (
                        <div key={line.n} className="flex gap-3 whitespace-pre">
                          <span className="w-3 select-none text-right text-fg-subtle/50">{line.n}</span>
                          <span className="min-w-0 flex-1 text-[#d6deeb]">{line.content}</span>
                        </div>
                      ))}
                    </div>

                    {/* console */}
                    <div className="border-t border-border bg-[#08080d] p-3">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-[9px] font-semibold uppercase tracking-widest text-fg-subtle">Console</span>
                        <span className="flex items-center gap-1 text-[9px] text-accent"><span className="h-1 w-1 rounded-full bg-accent" /> connected</span>
                      </div>
                      <div className="space-y-1 font-mono text-[9.5px] sm:text-[10px]">
                        {consoleLines.map((l, i) => (
                          <div key={i} className="flex gap-2">
                            <span className="text-fg-subtle/50">{l.time}</span>
                            <span className={l.type === 'ok' ? 'text-accent' : l.type === 'info' ? 'text-info' : 'text-fg-subtle'}>
                              {l.type === 'ok' ? '✓' : l.type === 'info' ? '›' : '·'} {l.text}
                            </span>
                          </div>
                        ))}
                        <div className="flex gap-2">
                          <span className="text-fg-subtle/50">00:02</span>
                          <span className="text-fg"><span className="text-accent">❯</span> <span className="inline-block h-2.5 w-1 animate-pulse bg-accent align-middle" /></span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* scanline */}
                <div className="pointer-events-none absolute inset-x-0 top-0 h-24 animate-[scanline_7s_linear_infinite] bg-gradient-to-b from-transparent via-accent/5 to-transparent" />
              </div>
            </div>

            {/* floating badges */}
            <div className="absolute -left-3 top-16 hidden animate-float rounded-xl border border-accent/30 bg-[#0c1513]/95 px-3 py-2 shadow-lg backdrop-blur sm:block" style={{ animationDelay: '-2.5s' }}>
              <div className="flex items-center gap-2">
                <span className="grid h-6 w-6 place-items-center rounded-full bg-accent/20 text-accent"><Icon.check className="h-3.5 w-3.5" /></span>
                <div>
                  <p className="text-[11px] font-semibold leading-tight">Injected</p>
                  <p className="text-[9px] leading-tight text-fg-subtle">0.6 seconds</p>
                </div>
              </div>
            </div>

            <div className="absolute -right-2 bottom-10 hidden animate-float rounded-xl border border-border-bright bg-[#0b0b12]/95 px-3 py-2 shadow-lg backdrop-blur sm:block" style={{ animationDelay: '-5s' }}>
              <p className="mono-label !text-[8px]">UNC coverage</p>
              <p className="text-lg font-bold text-accent">Partial</p>
            </div>
          </div>
        </div>

        {/* stats strip */}
        <div className="relative mx-auto mt-20 max-w-7xl px-5 sm:px-8">
          <div className="reveal grid grid-cols-2 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card/60 backdrop-blur md:grid-cols-4 md:divide-x md:divide-y-0">
            {stats.map((s) => (
              <div key={s.label} className="px-6 py-6 text-center">
                <p className="text-3xl font-bold tracking-tight text-fg sm:text-4xl">{s.value}</p>
                <p className="mt-1 text-xs uppercase tracking-wider text-fg-subtle">{s.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ───────────── Features ───────────── */}
      <section id="features" className="relative border-y border-border bg-bg-elevated/50 py-24 sm:py-32">
        <div className="glow-orb left-1/2 top-0 h-[300px] w-[600px] -translate-x-1/2 bg-accent/[0.07]" />
        <div className="relative mx-auto max-w-7xl px-5 sm:px-8">
          <div className="reveal mx-auto mb-16 max-w-2xl text-center">
            <p className="mono-label mb-4">Built different</p>
            <h2 className="text-balance text-4xl font-bold tracking-tight sm:text-5xl">
              Everything an executor <span className="gradient-text">should be.</span>
            </h2>
            <p className="mt-5 text-lg text-fg-muted">
              No half-measures, no silent failures. Open source, transparent about what
              works today, and improved with every release.
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {features.map((feature, i) => (
              <article
                key={feature.title}
                className={`card card-spotlight reveal p-7 ${feature.span ? 'md:col-span-2 lg:col-span-1 lg:row-span-1' : ''}`}
                style={{ transitionDelay: `${i * 60}ms` }}
              >
                <div className="mb-5 grid h-12 w-12 place-items-center rounded-xl border border-accent/20 bg-accent-dim text-accent">
                  {feature.icon}
                </div>
                <h3 className="mb-2 text-lg font-semibold">{feature.title}</h3>
                <p className="text-sm leading-relaxed text-fg-muted">{feature.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ───────────── Showcase ───────────── */}
      <section id="showcase" className="relative overflow-hidden py-24 sm:py-32">
        <div className="glow-orb right-0 top-1/4 h-[380px] w-[380px] bg-[#0088ff]/15" />
        <div className="relative mx-auto max-w-7xl px-5 sm:px-8">
          <div className="grid items-center gap-14 lg:grid-cols-2">
            <div className="reveal">
              <p className="mono-label mb-4">Workflow</p>
              <h2 className="text-balance text-4xl font-bold tracking-tight sm:text-5xl">
                One window.
                <br />
                <span className="gradient-text">Zero friction.</span>
              </h2>
              <p className="mt-6 max-w-lg text-lg leading-relaxed text-fg-muted">
                Search the hub, drop a script in the editor and hit execute. Auto-attach
                keeps everything connected while you play.
              </p>

              <ul className="mt-9 space-y-5">
                {[
                  ['Smart attach', 'Find a running client and reattach with a single click.'],
                  ['Script library', 'Searchable hub that pulls scripts from public sources, with tags and quick loading.'],
                  ['Live output', 'Prints and errors stream straight into the built-in console.'],
                ].map(([title, desc], i) => (
                  <li key={title} className="flex gap-4">
                    <span className="mt-0.5 grid h-7 w-7 flex-shrink-0 place-items-center rounded-full border border-accent/25 bg-accent-dim text-[11px] font-bold text-accent">
                      {i + 1}
                    </span>
                    <div>
                      <p className="font-semibold">{title}</p>
                      <p className="text-sm text-fg-muted">{desc}</p>
                    </div>
                  </li>
                ))}
              </ul>

              <Link href="#download" className="btn-secondary mt-9">
                Try Zilkov free
                <Icon.arrowRight className="h-4 w-4" />
              </Link>
            </div>

            {/* hub mock */}
            <div className="reveal relative">
              <div className="overflow-hidden rounded-2xl border border-border-bright bg-[#0b0b12] shadow-card">
                <div className="flex items-center justify-between border-b border-border px-5 py-4">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <Icon.layers className="h-4 w-4 text-accent" /> Script Hub
                  </div>
                  <div className="flex items-center gap-2 rounded-lg border border-border bg-bg px-3 py-1.5 text-[11px] text-fg-subtle">
                    <Icon.search className="h-3 w-3" /> Search 5,200 scripts
                  </div>
                </div>
                <div className="space-y-2.5 p-4">
                  {[
                    { name: 'Universal ESP', author: '@zilkov', tag: 'Visual', runs: '84k', hot: true },
                    { name: 'Infinite Yield', author: '@edge', tag: 'Admin', runs: '312k', hot: true },
                    { name: 'Blox Fruits Farm', author: '@hub', tag: 'Farm', runs: '57k', hot: false },
                    { name: 'Arsenal Silent Aim', author: '@vex', tag: 'Combat', runs: '41k', hot: false },
                    { name: 'Pet Simulator X', author: '@kitt', tag: 'Farm', runs: '29k', hot: false },
                  ].map((s) => (
                    <div key={s.name} className="group flex items-center justify-between rounded-xl border border-border/70 bg-card/60 px-4 py-3 transition-colors hover:border-accent/40 hover:bg-card">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className={`grid h-8 w-8 flex-shrink-0 place-items-center rounded-lg ${s.hot ? 'bg-accent-dim text-accent' : 'bg-white/5 text-fg-muted'}`}>
                          <Icon.terminal className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{s.name}</p>
                          <p className="text-[10px] text-fg-subtle">{s.author} · {s.runs} runs</p>
                        </div>
                      </div>
                      <div className="flex flex-shrink-0 items-center gap-2">
                        <span className="hidden rounded-full bg-white/5 px-2 py-0.5 text-[10px] text-fg-muted sm:block">{s.tag}</span>
                        <span className="grid h-7 w-7 place-items-center rounded-lg bg-white/5 text-fg-muted transition-colors group-hover:bg-accent group-hover:text-[#04120f]">
                          <Icon.play className="h-3 w-3" />
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between border-t border-border bg-[#0e0e16] px-5 py-3 text-[11px] text-fg-subtle">
                  <span>Showing 5 of 5,200</span>
                  <span className="flex items-center gap-1.5 text-accent"><span className="h-1.5 w-1.5 rounded-full bg-accent" /> live index</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ───────────── Download ───────────── */}
      <section id="download" className="relative overflow-hidden border-y border-border bg-bg-elevated/60 py-24 sm:py-32">
        <div className="absolute inset-0 bg-grid opacity-40" />
        <div className="glow-orb left-1/2 top-10 h-[340px] w-[700px] -translate-x-1/2 bg-accent/10" />
        <div className="relative mx-auto max-w-5xl px-5 sm:px-8">
          <div className="reveal mx-auto mb-14 max-w-2xl text-center">
            <p className="mono-label mb-4">Download</p>
            <h2 className="text-balance text-4xl font-bold tracking-tight sm:text-5xl">
              Get <span className="gradient-text">Zilkov 8.0.0</span>
            </h2>
            <p className="mt-5 text-lg text-fg-muted">
              Free, complete and updated. Pick the package that fits your setup.
            </p>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            {/* installer */}
            <div className="reveal card card-spotlight relative p-8">
              <span className="absolute right-6 top-6 rounded-full border border-accent/30 bg-accent-dim px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-accent">
                Recommended
              </span>
              <div className="mb-6 grid h-14 w-14 place-items-center rounded-2xl border border-accent/20 bg-accent-dim text-accent">
                <Icon.download className="h-7 w-7" />
              </div>
              <h3 className="text-2xl font-bold">Installer</h3>
              <p className="mt-1 text-sm text-fg-muted">NSIS package · 115 MB</p>

              <ul className="mt-6 space-y-3 text-sm">
                {['Automatic updates', 'Start menu shortcuts', 'Handles .lua / .luau files', 'Clean uninstaller'].map((item) => (
                  <li key={item} className="flex items-center gap-3 text-fg-muted">
                    <Icon.check className="h-4 w-4 flex-shrink-0 text-accent" />
                    {item}
                  </li>
                ))}
              </ul>

              <Link href="/download/installer" className="btn-primary mt-8 w-full !py-4">
                <Icon.download className="h-5 w-5" /> Download installer
              </Link>
            </div>

            {/* portable */}
            <div className="reveal card card-spotlight relative p-8" style={{ transitionDelay: '100ms' }}>
              <div className="mb-6 grid h-14 w-14 place-items-center rounded-2xl border border-border-bright bg-white/5 text-info">
                <Icon.box />
              </div>
              <h3 className="text-2xl font-bold">Portable</h3>
              <p className="mt-1 text-sm text-fg-muted">Single executable · 107 MB</p>

              <ul className="mt-6 space-y-3 text-sm">
                {['No installation', 'Runs from any folder or USB', 'No admin rights required', 'Single self-contained exe'].map((item) => (
                  <li key={item} className="flex items-center gap-3 text-fg-muted">
                    <Icon.check className="h-4 w-4 flex-shrink-0 text-info" />
                    {item}
                  </li>
                ))}
              </ul>

              <Link href="/download/portable" className="btn-secondary mt-8 w-full !py-4">
                <Icon.download className="h-5 w-5" /> Download portable
              </Link>
            </div>
          </div>

          <div className="reveal mt-10 flex flex-col items-center justify-between gap-4 rounded-2xl border border-border bg-card/50 px-6 py-5 text-center sm:flex-row sm:text-left">
            <div className="flex items-center gap-3">
              <Icon.windows className="h-5 w-5 text-fg-muted" />
              <p className="text-sm text-fg-muted">
                Windows 10 / 11 · 64-bit · Roblox client 0.748+
              </p>
            </div>
            <p className="font-mono text-[11px] text-fg-subtle">
              SHA-256 verified releases
            </p>
          </div>
        </div>
      </section>

      {/* ───────────── FAQ ───────────── */}
      <section id="faq" className="py-24 sm:py-32">
        <div className="mx-auto max-w-3xl px-5 sm:px-8">
          <div className="reveal mb-12 text-center">
            <p className="mono-label mb-4">Questions</p>
            <h2 className="text-4xl font-bold tracking-tight sm:text-5xl">FAQ</h2>
          </div>

          <div className="reveal space-y-3">
            {faqs.map((faq, i) => {
              const open = openFaq === i
              return (
                <div key={faq.q} className={`overflow-hidden rounded-xl border transition-colors ${open ? 'border-accent/30 bg-card' : 'border-border bg-card/40 hover:border-border-bright'}`}>
                  <button
                    onClick={() => setOpenFaq(open ? null : i)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
                    aria-expanded={open}
                  >
                    <span className="font-medium">{faq.q}</span>
                    <Icon.chevronDown className={`h-4 w-4 flex-shrink-0 text-fg-muted transition-transform duration-300 ${open ? 'rotate-180 text-accent' : ''}`} />
                  </button>
                  <div className={`grid transition-all duration-300 ${open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
                    <div className="overflow-hidden">
                      <p className="px-5 pb-5 text-sm leading-relaxed text-fg-muted">{faq.a}</p>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* ───────────── Final CTA ───────────── */}
      <section className="relative overflow-hidden px-5 pb-24 sm:px-8">
        <div className="reveal relative mx-auto max-w-5xl overflow-hidden rounded-3xl border border-accent/20 bg-gradient-to-br from-[#0d1a17] via-card to-[#0b1220] px-8 py-16 text-center">
          <div className="glow-orb left-1/2 top-0 h-[220px] w-[520px] -translate-x-1/2 bg-accent/20" />
          <div className="relative">
            <Icon.logo className="mx-auto mb-6 h-10 w-10 text-accent" />
            <h2 className="text-balance text-3xl font-bold tracking-tight sm:text-4xl">
              Ready to run your first script?
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-fg-muted">
              Download Zilkov, attach, paste, execute. It takes less than a minute.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link href="/download/installer" className="btn-primary !px-8 !py-4">
                <Icon.download className="h-5 w-5" /> Download now
              </Link>
              <Link href="https://discord.gg/zilkov" className="btn-secondary !px-8 !py-4">
                <Icon.discord className="h-4 w-4" /> Join Discord
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ───────────── Footer ───────────── */}
      <footer className="border-t border-border bg-bg-elevated/60">
        <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8">
          <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-accent to-[#0088ff] text-[#04120f]">
                  <Icon.logo className="h-4 w-4" />
                </span>
                <span className="text-xl font-bold">Zilkov<span className="text-accent">.</span></span>
              </div>
              <p className="mt-4 max-w-xs text-sm leading-relaxed text-fg-muted">
                A level 8 Roblox executor focused on compatibility, speed and a UI that does not get in the way.
              </p>
              <div className="mt-5 flex items-center gap-2">
                <a href="/source" target="_blank" rel="noopener" aria-label="GitHub" className="grid h-9 w-9 place-items-center rounded-lg border border-border text-fg-muted transition-colors hover:border-accent/40 hover:text-fg">
                  <Icon.github className="h-4 w-4" />
                </a>
                <a href="https://discord.gg/zilkov" target="_blank" rel="noopener" aria-label="Discord" className="grid h-9 w-9 place-items-center rounded-lg border border-border text-fg-muted transition-colors hover:border-accent/40 hover:text-fg">
                  <Icon.discord className="h-4 w-4" />
                </a>
              </div>
            </div>

            <div>
              <h4 className="mb-4 text-sm font-semibold">Product</h4>
              <ul className="space-y-2.5 text-sm text-fg-muted">
                <li><Link href="#features" className="transition-colors hover:text-accent">Features</Link></li>
                <li><Link href="#showcase" className="transition-colors hover:text-accent">Showcase</Link></li>
                <li><Link href="#download" className="transition-colors hover:text-accent">Download</Link></li>
                <li><Link href="#faq" className="transition-colors hover:text-accent">FAQ</Link></li>
              </ul>
            </div>

            <div>
              <h4 className="mb-4 text-sm font-semibold">Community</h4>
              <ul className="space-y-2.5 text-sm text-fg-muted">
                <li><a href="https://discord.gg/zilkov" target="_blank" rel="noopener" className="transition-colors hover:text-accent">Discord</a></li>
                <li><a href="/source" target="_blank" rel="noopener" className="transition-colors hover:text-accent">GitHub</a></li>
                <li><a href="#faq" className="transition-colors hover:text-accent">Support</a></li>
              </ul>
            </div>

            <div>
              <h4 className="mb-4 text-sm font-semibold">Legal</h4>
              <ul className="space-y-2.5 text-sm text-fg-muted">
                <li><a href="#privacy" className="transition-colors hover:text-accent">Privacy</a></li>
                <li><a href="#terms" className="transition-colors hover:text-accent">Terms</a></li>
                <li><a href="#disclaimer" className="transition-colors hover:text-accent">Disclaimer</a></li>
              </ul>
            </div>
          </div>

          <div className="mt-12 flex flex-col items-center justify-between gap-3 border-t border-border pt-6 text-xs text-fg-subtle sm:flex-row">
            <p>© 2026 Zilkov Executor. All rights reserved.</p>
            <p>Not affiliated with Roblox Corporation. Use at your own risk.</p>
          </div>
        </div>
      </footer>
    </div>
  )
}
