/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        bg: '#08080c',
        'bg-elevated': '#0d0d14',
        'bg-card': '#12121b',
        card: '#12121b',
        'card-active': '#191924',
        border: '#1e1e2c',
        'border-bright': '#2e2e44',
        fg: '#f4f4f8',
        'fg-muted': '#9a9ab0',
        'fg-subtle': '#5c5c72',
        accent: '#00e6b8',
        'accent-dim': 'rgba(0,230,184,0.12)',
        'accent-glow': 'rgba(0,230,184,0.28)',
        danger: '#ff4d6d',
        warning: '#ffb020',
        info: '#38bdf8',
      },
      fontFamily: {
        sans: ['Space Grotesk', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'monospace'],
      },
      borderRadius: {
        '4xl': '2rem',
      },
      boxShadow: {
        accent: '0 0 40px -8px rgba(0,230,184,0.45)',
        card: '0 24px 60px -24px rgba(0,0,0,0.8)',
      },
      backgroundImage: {
        'radial-accent': 'radial-gradient(ellipse 60% 50% at 50% 0%, rgba(0,230,184,0.16) 0%, transparent 70%)',
      },
    },
  },
  plugins: [],
}
