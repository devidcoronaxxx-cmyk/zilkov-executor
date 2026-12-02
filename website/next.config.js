/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    unoptimized: true,
  },
  trailingSlash: true,
  async redirects() {
    return [
      {
        source: '/source',
        destination: 'https://github.com/devidcoronaxxx-cmyk/zilkov-executor',
        permanent: false,
      },
    ]
  },
}

module.exports = nextConfig
