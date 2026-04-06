export function getApiUrl(path: string) {
  const normalizedPath = String(path || '').trim()
  if (!normalizedPath) return ''
  if (normalizedPath.startsWith('http://') || normalizedPath.startsWith('https://')) return normalizedPath

  const configuredBase = String(process.env.NEXT_PUBLIC_RESELLER_API_BASE ?? '').trim().replace(/\/+$/, '')
  if (!configuredBase) return normalizedPath

  const pathWithSlash = normalizedPath.startsWith('/') ? normalizedPath : `/${normalizedPath}`
  return `${configuredBase}${pathWithSlash}`
}
