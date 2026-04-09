import type { NextConfig } from 'next'

const configuredBasePath = (process.env.NEXT_PUBLIC_BASE_PATH ?? '').trim()
const basePath = configuredBasePath ? (configuredBasePath.startsWith('/') ? configuredBasePath : `/${configuredBasePath}`) : ''
const isDev = process.env.NODE_ENV === 'development'
const localApiProxyFlag = ['1', 'true', 'yes', 'on'].includes(
  String(process.env.ENABLE_LOCAL_API_PROXY ?? (isDev ? 'true' : 'false'))
    .trim()
    .toLowerCase(),
)
const localApiProxyEnabled = isDev && localApiProxyFlag
const localApiProxyTarget = String(process.env.RESELLER_API_PROXY_TARGET ?? 'http://localhost:8080')
  .trim()
  .replace(/\/+$/, '')

const nextConfig: NextConfig = {
  output: 'export',
  trailingSlash: true,
  ...(localApiProxyEnabled && localApiProxyTarget
    ? {
        async rewrites() {
          return [
            {
              source: '/api/:path*',
              destination: `${localApiProxyTarget}/api/:path*`,
            },
          ]
        },
      }
    : {}),
  ...(basePath ? { basePath } : {}),
}

export default nextConfig
