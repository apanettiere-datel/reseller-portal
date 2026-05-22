'use client'

import { Button } from '@/components/elements/button'
import { Container } from '@/components/elements/container'
import { MotionReveal } from '@/components/elements/motion'
import {
  estimateSiteBundleCosts,
  estimateStorageMonthlyCost,
  estimateTranscriptionMonthlyCost,
} from '@/lib/cloudsweet-pricing'
import { fetchRateCard, type RateCardProduct } from '@/lib/reseller-api'
import { getApiUrl } from '@/lib/public-api'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'

const BillingTab = lazy(() => import('@/components/sections/billing-tab').then(m => ({ default: m.BillingTab })))
const AdminInvoicesTab = lazy(() => import('@/components/sections/admin-invoices-tab').then(m => ({ default: m.AdminInvoicesTab })))
const AdminPricingTab = lazy(() => import('@/components/sections/admin-pricing-tab').then(m => ({ default: m.AdminPricingTab })))
const AdminResellersTab = lazy(() => import('@/components/sections/admin-resellers-tab').then(m => ({ default: m.AdminResellersTab })))
const PricingCalculator = lazy(() => import('@/components/sections/admin-pricing-tab').then(m => ({ default: m.PricingCalculator })))

type UsagePeriod = {
  type: string
  billing_month: string | null
  start_date: string
  end_date: string
}

type UsageAggregate = {
  transcription_seconds: number
  transcription_hours: number
  estimated_transcription_cost?: number
  bundle_base?: number
  bundle_base_rec?: number
  bundle_full_ai?: number
  estimated_billing?: number
  period_recording: {
    recording_seconds: number
    recording_hours: number
    estimated_recording_cost?: number
  }
  current_storage: {
    total_recordings: number
    total_duration_seconds: number
    total_duration_hours: number
    ave_daily_recordings: number
    stats_last_updated: string | null
    estimated_storage_cost?: number
  }
}

type SiteFeatures = {
  recording: boolean
  transcription: boolean
  real_time: boolean
  real_time_licenses: number
  ai_analytics: boolean
  ai_licenses: number
}

type UsageSite = {
  site_id: number
  customer_name: string
  display_name: string
  domain: string | null
  enabled: boolean
  billing_user_count?: number
  features?: SiteFeatures
  base_cost?: number
  base_rec_cost?: number
  full_ai_cost?: number
  estimated_billing?: number
  transcription_seconds: number
  transcription_hours: number
  estimated_transcription_cost?: number
  period_recording: UsageAggregate['period_recording']
  current_storage: UsageAggregate['current_storage']
}

type AdminReseller = {
  reseller_id: string
  reseller_name: string
  reseller_db_id: number
  subtotal: UsageAggregate
  sites: UsageSite[]
}

type AdminUsagePayload = {
  scope: 'admin'
  period: UsagePeriod
  grand_total: UsageAggregate
  resellers: AdminReseller[]
}

type ResellerUsagePayload = {
  scope: 'reseller'
  period: UsagePeriod
  reseller_id: string
  reseller_name: string
  total: UsageAggregate
  sites: UsageSite[]
}

type UsagePayload = AdminUsagePayload | ResellerUsagePayload

type UsageError = {
  error: string
}

type LoginAsPayload = {
  exchange_token: string
  login_type?: string
  site_id: number
  expires_in?: number
  role?: string
  image_url?: string
  favicon_url?: string
  favicon_text?: string
  costing_enabled?: boolean
  recording_enabled?: boolean
  call_handling_metrics_enabled?: boolean
  real_time_licenses?: number
  legacy_cr?: boolean
  site_display_name?: string
  ai_analytics_enabled?: number | boolean
  ai_license_count?: number
  user_permissions?: Record<string, unknown>
}

type CloudSweetUserPermissions = Record<string, unknown> & {
  allowed_features: unknown[]
  allowed_hgs: unknown[]
  allowed_egs: unknown[]
  allowed_exts: unknown[]
}

type LoginAsError = {
  error: string
}

type ExportFormat = 'excel'
type UsageFilterMode = 'month' | 'ytd' | 'custom'
type DashboardTab = 'usage' | 'pricing' | 'sites' | 'training' | 'billing' | 'admin-invoices' | 'admin-pricing' | 'admin-resellers'
type SiteStatusFilter = 'all' | 'enabled' | 'disabled'

type UsageFilter = {
  mode: UsageFilterMode
  billingMonth: string
  startDate: string
  endDate: string
}

type UsageQuery = {
  billingMonth?: string
  startDate?: string
  endDate?: string
}

const BILLING_MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/

function getCurrentMonthValue() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

function getTodayDateValue() {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function normalizeBillingMonthValue(value: string) {
  const normalized = String(value || '').trim()
  return BILLING_MONTH_REGEX.test(normalized) ? normalized : getCurrentMonthValue()
}

function getYearToDateRange(billingMonth: string) {
  const normalizedMonth = normalizeBillingMonthValue(billingMonth)
  const [yearText, monthText] = normalizedMonth.split('-')
  const year = Number(yearText)
  const month = Number(monthText)
  const lastDay = new Date(year, month, 0).getDate()

  return {
    startDate: `${yearText}-01-01`,
    endDate: `${yearText}-${monthText}-${String(lastDay).padStart(2, '0')}`,
  }
}

function buildUsageQueryFromFilter(filter: UsageFilter): UsageQuery {
  if (filter.mode === 'month') {
    return { billingMonth: normalizeBillingMonthValue(filter.billingMonth) }
  }

  if (filter.mode === 'ytd') {
    const range = getYearToDateRange(filter.billingMonth)
    return { startDate: range.startDate, endDate: range.endDate }
  }

  return {
    startDate: filter.startDate,
    endDate: filter.endDate,
  }
}

function formatHours(value: number) {
  return value.toFixed(2)
}

function formatCurrency(value: number) {
  return `$${value.toFixed(2)}`
}

function formatInteger(value: number) {
  return value.toLocaleString()
}

function parseMoney(value: unknown, fallback = 0) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

type SitePricingTotals = {
  domainBase: number
  domainPlusRecording: number
  fullAiSuite: number
  usageOnly: number
  estimatedTranscriptionCost: number
  estimatedRecordingCost: number
  estimatedStorageCost: number
}

function getSitePricingTotals(site: UsageSite): SitePricingTotals {
  const bundle = estimateSiteBundleCosts({
    users: Number(site.billing_user_count ?? 0),
    transcriptionHours: site.transcription_hours,
    storageHours: site.current_storage.total_duration_hours,
  })

  const estimatedTranscriptionCost = parseMoney(site.estimated_transcription_cost, estimateTranscriptionMonthlyCost(site.transcription_hours))
  const estimatedRecordingCost = parseMoney(
    site.period_recording.estimated_recording_cost,
    estimateStorageMonthlyCost(site.period_recording.recording_hours),
  )
  const estimatedStorageCost = parseMoney(
    site.current_storage.estimated_storage_cost,
    estimateStorageMonthlyCost(site.current_storage.total_duration_hours),
  )

  return {
    domainBase: parseMoney(site.base_cost, bundle.domainBase),
    domainPlusRecording: parseMoney(site.base_rec_cost, bundle.domainPlusRecording),
    fullAiSuite: parseMoney(site.full_ai_cost, bundle.fullAiSuite),
    usageOnly: parseMoney(site.estimated_billing, estimatedTranscriptionCost + estimatedRecordingCost + estimatedStorageCost),
    estimatedTranscriptionCost,
    estimatedRecordingCost,
    estimatedStorageCost,
  }
}

function summarizeSitePricing(sites: UsageSite[]) {
  return sites.reduce(
    (acc, site) => {
      const siteTotals = getSitePricingTotals(site)
      acc.domainBase += siteTotals.domainBase
      acc.domainPlusRecording += siteTotals.domainPlusRecording
      acc.fullAiSuite += siteTotals.fullAiSuite
      acc.usageOnly += siteTotals.usageOnly
      acc.estimatedTranscriptionCost += siteTotals.estimatedTranscriptionCost
      acc.estimatedRecordingCost += siteTotals.estimatedRecordingCost
      acc.estimatedStorageCost += siteTotals.estimatedStorageCost
      return acc
    },
    {
      domainBase: 0,
      domainPlusRecording: 0,
      fullAiSuite: 0,
      usageOnly: 0,
      estimatedTranscriptionCost: 0,
      estimatedRecordingCost: 0,
      estimatedStorageCost: 0,
    },
  )
}

function getSiteEstimatedBilling(site: UsageSite) {
  return getSitePricingTotals(site).usageOnly
}

function getSiteBundleTotals(site: UsageSite) {
  const siteTotals = getSitePricingTotals(site)
  return {
    domainBase: siteTotals.domainBase,
    domainPlusRecording: siteTotals.domainPlusRecording,
    fullAiSuite: siteTotals.fullAiSuite,
  }
}

function resolveDownloadName(contentDisposition: string | null, fallback: string) {
  if (!contentDisposition) return fallback

  const utf8Match = contentDisposition.match(/filename\*=UTF-8''([^;]+)/i)
  if (utf8Match && utf8Match[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim())
    } catch {
      return utf8Match[1].trim()
    }
  }

  const plainMatch = contentDisposition.match(/filename="?([^\";]+)"?/i)
  return plainMatch && plainMatch[1] ? plainMatch[1].trim() : fallback
}

function setLoginQueryParam(url: URL, key: string, value: unknown) {
  if (value === undefined || value === null) return
  if (typeof value === 'object') {
    try {
      url.searchParams.set(key, JSON.stringify(value))
    } catch {
      // Ignore non-serializable values.
    }
    return
  }

  url.searchParams.set(key, String(value))
}

function normalizeUserPermissions(value: unknown): CloudSweetUserPermissions {
  const source: Record<string, unknown> =
    value && typeof value === 'object' && !Array.isArray(value) ? { ...(value as Record<string, unknown>) } : {}

  const asArray = (key: string) => (Array.isArray(source[key]) ? (source[key] as unknown[]) : [])

  return {
    ...source,
    allowed_features: asArray('allowed_features'),
    allowed_hgs: asArray('allowed_hgs'),
    allowed_egs: asArray('allowed_egs'),
    allowed_exts: asArray('allowed_exts'),
  }
}

function buildCustomerSiteLoginUrl(domain: string | null, payload: LoginAsPayload) {
  const normalizedDomain = String(domain ?? '').trim()
  const configuredBaseOverride = String(process.env.NEXT_PUBLIC_CLOUDSWEET_LOGIN_BASE_URL ?? '').trim()
  const effectiveBase = configuredBaseOverride || normalizedDomain
  if (!effectiveBase) return null
  const configuredLoginPath = String(process.env.NEXT_PUBLIC_CLOUDSWEET_LOGIN_PATH ?? '').trim()
  const loginPath = configuredLoginPath ? (configuredLoginPath.startsWith('/') ? configuredLoginPath : `/${configuredLoginPath}`) : '/login'

  const hasProtocol = effectiveBase.startsWith('http://') || effectiveBase.startsWith('https://')
  const isLocalHost =
    /^localhost(?::\d+)?(?:\/.*)?$/i.test(effectiveBase) || /^127\.0\.0\.1(?::\d+)?(?:\/.*)?$/i.test(effectiveBase)
  const candidate = hasProtocol ? effectiveBase : isLocalHost ? `http://${effectiveBase}` : `https://${effectiveBase}`

  try {
    const url = new URL(candidate)
    if (loginPath) {
      url.pathname = loginPath
    }
    setLoginQueryParam(url, 'exchange_token', payload.exchange_token)
    setLoginQueryParam(url, 'login_type', payload.login_type || 'clsw')
    setLoginQueryParam(url, 'site_id', payload.site_id)
    return url.toString()
  } catch {
    return null
  }
}

const HAS_LOGIN_BASE_OVERRIDE = String(process.env.NEXT_PUBLIC_CLOUDSWEET_LOGIN_BASE_URL ?? '').trim().length > 0

function isLocalHostName(hostname: string) {
  const normalized = String(hostname || '').trim().toLowerCase()
  return normalized === 'localhost' || normalized === '127.0.0.1'
}

function primeLocalCustomerAuthCookies(token: string, loginType: string, maxAgeSeconds: number) {
  if (typeof document === 'undefined') return

  const tokenCookieName = String(process.env.NEXT_PUBLIC_CLOUDSWEET_TOKEN_COOKIE_NAME ?? 'clsw_token').trim() || 'clsw_token'
  const loginTypeCookieName = String(process.env.NEXT_PUBLIC_CLOUDSWEET_LOGIN_TYPE_COOKIE_NAME ?? 'clsw_login_type').trim() || 'clsw_login_type'
  const safeMaxAge = Number.isFinite(maxAgeSeconds) && maxAgeSeconds > 0 ? Math.floor(maxAgeSeconds) : 3600

  document.cookie = `${encodeURIComponent(tokenCookieName)}=${encodeURIComponent(token)}; path=/; max-age=${safeMaxAge}; samesite=lax`
  document.cookie = `${encodeURIComponent(loginTypeCookieName)}=${encodeURIComponent(loginType || 'clsw')}; path=/; max-age=${safeMaxAge}; samesite=lax`
}

function normalizeDashboardTab(value: string | null): DashboardTab {
  const normalized = String(value ?? '').trim().toLowerCase()
  if (normalized === 'pricing') return 'pricing'
  if (normalized === 'sites') return 'sites'
  if (normalized === 'training') return 'training'
  if (normalized === 'billing') return 'billing'
  if (normalized === 'admin-invoices') return 'admin-invoices'
  if (normalized === 'admin-pricing') return 'admin-pricing'
  if (normalized === 'admin-resellers') return 'admin-resellers'
  return 'usage'
}

function normalizeSiteSearchValue(value: string) {
  return String(value || '').trim().toLowerCase()
}

function siteMatchesFilter(site: UsageSite, searchValue: string, statusFilter: SiteStatusFilter) {
  if (statusFilter === 'enabled' && !site.enabled) return false
  if (statusFilter === 'disabled' && site.enabled) return false
  if (!searchValue) return true

  const haystack = [site.customer_name, site.display_name, site.domain, String(site.site_id)].join(' ').toLowerCase()
  return haystack.includes(searchValue)
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

type LaunchWindowState = 'loading' | 'error'

function buildLaunchWindowMarkup(input: {
  state: LaunchWindowState
  title: string
  message: string
  siteName?: string
}) {
  const safeTitle = escapeHtml(input.title)
  const safeMessage = escapeHtml(input.message)
  const safeSiteName = input.siteName ? escapeHtml(input.siteName) : ''
  const statusLabel = input.state === 'loading' ? 'Preparing secure login...' : 'Launch failed'
  const statusBadgeClass = input.state === 'loading' ? 'status-row status-loading' : 'status-row status-error'
  const spinnerMarkup =
    input.state === 'loading'
      ? '<span class="spinner" aria-hidden="true"></span>'
      : '<span class="error-indicator" aria-hidden="true">!</span>'
  const helpText =
    input.state === 'loading'
      ? 'This usually takes only a few seconds.'
      : 'Please return to the reseller portal and try again.'

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${safeTitle}</title>
    <style>
      :root {
        --brand-blue: #015596;
        --brand-navy: #123458;
        --brand-teal: #0e7c86;
        --text-muted: #4f6781;
        --text-soft: #6f8197;
        --line: #d7e4ee;
        --surface: #ffffff;
      }
      * {
        box-sizing: border-box;
      }
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        padding: 24px;
        background: radial-gradient(circle at 20% 0%, #f7fcfa 0%, #f4f8fb 45%, #eef4f8 100%);
        color: var(--brand-navy);
        font-family: "Segoe UI", "Helvetica Neue", Arial, sans-serif;
      }
      .card {
        width: min(560px, 100%);
        border: 1px solid var(--line);
        border-radius: 20px;
        background: rgba(255, 255, 255, 0.96);
        box-shadow: 0 24px 56px rgb(18 52 88 / 10%);
        padding: 28px;
      }
      .eyebrow {
        margin: 0;
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.11em;
        text-transform: uppercase;
        color: var(--brand-teal);
      }
      h1 {
        margin: 10px 0 8px;
        font-size: clamp(26px, 5vw, 34px);
        line-height: 1.15;
        color: var(--brand-blue);
      }
      p {
        margin: 0;
      }
      .message {
        color: var(--text-muted);
        font-size: 15px;
        line-height: 1.7;
      }
      .site-pill {
        margin-top: 16px;
        display: inline-flex;
        align-items: center;
        gap: 8px;
        border-radius: 999px;
        border: 1px solid var(--line);
        background: #f8fbfe;
        padding: 6px 12px;
        font-size: 12px;
        font-weight: 600;
        color: var(--brand-navy);
      }
      .site-pill::before {
        content: "";
        width: 8px;
        height: 8px;
        border-radius: 999px;
        background: var(--brand-teal);
      }
      .status-row {
        margin-top: 18px;
        display: inline-flex;
        align-items: center;
        gap: 10px;
        border-radius: 999px;
        padding: 8px 14px;
        font-size: 13px;
        font-weight: 700;
      }
      .status-loading {
        border: 1px solid #c6e0e4;
        background: #f0faf8;
        color: #0e6d76;
      }
      .status-error {
        border: 1px solid #efc2b8;
        background: #fff3ef;
        color: #a6452e;
      }
      .spinner {
        width: 18px;
        height: 18px;
        border-radius: 999px;
        border: 3px solid #d7e4ee;
        border-top-color: var(--brand-teal);
        animation: spin 0.85s linear infinite;
      }
      .error-indicator {
        width: 18px;
        height: 18px;
        border-radius: 999px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border: 1px solid #efc2b8;
        font-size: 11px;
        line-height: 1;
      }
      .help {
        margin-top: 10px;
        color: var(--text-soft);
        font-size: 12px;
      }
      @keyframes spin {
        to {
          transform: rotate(360deg);
        }
      }
    </style>
  </head>
  <body>
    <main class="card">
      <p class="eyebrow">Reseller Portal</p>
      <h1>${safeTitle}</h1>
      <p class="message">${safeMessage}</p>
      ${safeSiteName ? `<p class="site-pill">${safeSiteName}</p>` : ''}
      <div class="${statusBadgeClass}">
        ${spinnerMarkup}
        <span>${statusLabel}</span>
      </div>
      <p class="help">${helpText}</p>
    </main>
  </body>
</html>`
}

type PricingPdfDocument = {
  title: string
  summary: string
  filePath: string
  fileName: string
}

const PRICING_PDF_DOCUMENTS: PricingPdfDocument[] = [
  {
    title: 'DATEL CloudSWEET Pricing',
    summary: 'Per-domain tiers, recording/storage costs, transcription, and partner pricing references.',
    filePath: '/docs/DATEL_CloudSWEET_Pricing.pdf',
    fileName: 'DATEL_CloudSWEET_Pricing.pdf',
  },
  {
    title: 'Premium Partner Program',
    summary: 'Premium partner baseline terms, domain minimums, and aggregate usage billing.',
    filePath: '/docs/Premium_Partner.pdf',
    fileName: 'Premium_Partner.pdf',
  },
]

const TRAINING_VIDEO_IDS = [
  String(process.env.NEXT_PUBLIC_TRAINING_VIDEO_1_ID ?? '').trim(),
  String(process.env.NEXT_PUBLIC_TRAINING_VIDEO_2_ID ?? '').trim(),
  String(process.env.NEXT_PUBLIC_TRAINING_VIDEO_3_ID ?? '').trim(),
].filter(Boolean)

export function DashboardHomeSection() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [activeTab, setActiveTab] = useState<DashboardTab>(() => normalizeDashboardTab(searchParams.get('tab')))
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState<ExportFormat | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [siteLaunchError, setSiteLaunchError] = useState<string | null>(null)
  const [launchingSiteId, setLaunchingSiteId] = useState<number | null>(null)
  const [data, setData] = useState<UsagePayload | null>(null)
  const [filterMode, setFilterMode] = useState<UsageFilterMode>('month')
  const [monthInput, setMonthInput] = useState(getCurrentMonthValue())
  const [customStartInput, setCustomStartInput] = useState(`${new Date().getFullYear()}-01-01`)
  const [customEndInput, setCustomEndInput] = useState(getTodayDateValue())
  const [siteSearchInput, setSiteSearchInput] = useState('')
  const [siteStatusFilter, setSiteStatusFilter] = useState<SiteStatusFilter>('all')
  const [siteResellerFilter, setSiteResellerFilter] = useState('all')
  const [pricingSearchInput, setPricingSearchInput] = useState('')
  const [pricingStatusFilter, setPricingStatusFilter] = useState<SiteStatusFilter>('all')
  const [pricingResellerFilter, setPricingResellerFilter] = useState('all')

  const [rateCardProducts, setRateCardProducts] = useState<RateCardProduct[]>([])
  const [whatIfOpen, setWhatIfOpen] = useState(false)
  const [whatIfRealtime, setWhatIfRealtime] = useState(false)
  const [whatIfRealtimeAgents, setWhatIfRealtimeAgents] = useState(5)
  const [whatIfAi, setWhatIfAi] = useState(false)
  const [whatIfAiAgents, setWhatIfAiAgents] = useState(5)
  const [whatIfRedaction, setWhatIfRedaction] = useState(false)
  const [whatIfRedactionHours, setWhatIfRedactionHours] = useState(50)

  const [appliedFilter, setAppliedFilter] = useState<UsageFilter>({
    mode: 'month',
    billingMonth: getCurrentMonthValue(),
    startDate: '',
    endDate: '',
  })

  const loadUsage = useCallback(async (queryInput: UsageQuery) => {
    setLoading(true)
    setErrorMessage(null)

    try {
      const query = new URLSearchParams()
      if (queryInput.billingMonth) query.set('billing_month', queryInput.billingMonth)
      if (queryInput.startDate) query.set('start_date', queryInput.startDate)
      if (queryInput.endDate) query.set('end_date', queryInput.endDate)
      const response = await fetch(getApiUrl(`/api/accounting/hours?${query.toString()}`), {
        cache: 'no-store',
        credentials: 'include',
      })
      const payload = (await response.json().catch(() => null)) as UsagePayload | UsageError | null

      if (!response.ok) {
        const message = payload && 'error' in payload ? payload.error : 'Unable to load usage data.'
        throw new Error(message)
      }

      if (!payload || !('scope' in payload)) {
        throw new Error('Unexpected usage response.')
      }

      setData(payload)
    } catch (error) {
      if (error instanceof Error) {
        setErrorMessage(error.message)
      } else {
        setErrorMessage('Unable to load usage data.')
      }
      setData(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadUsage(buildUsageQueryFromFilter(appliedFilter))
  }, [appliedFilter, loadUsage])

  const totals = useMemo(() => {
    if (!data) return null
    return data.scope === 'admin' ? data.grand_total : data.total
  }, [data])

  const allSites = useMemo(() => {
    if (!data) return []
    return data.scope === 'admin' ? data.resellers.flatMap((reseller) => reseller.sites) : data.sites
  }, [data])

  const allPricingTotals = useMemo(() => summarizeSitePricing(allSites), [allSites])

  const adminRollupCounts = useMemo(() => {
    if (!data || data.scope !== 'admin') return null
    const totalSites = data.resellers.reduce((count, reseller) => count + reseller.sites.length, 0)
    return {
      resellerCount: data.resellers.length,
      siteCount: totalSites,
    }
  }, [data])

  const allBundleTotals = useMemo(
    () => ({
      domainBase: allPricingTotals.domainBase,
      domainPlusRecording: allPricingTotals.domainPlusRecording,
      fullAiSuite: allPricingTotals.fullAiSuite,
    }),
    [allPricingTotals],
  )

  const resellerBundleTotals = useMemo(() => {
    if (!data || data.scope !== 'reseller') return null
    return summarizeSitePricing(data.sites)
  }, [data])

  useEffect(() => {
    if (activeTab === 'pricing') {
      fetchRateCard()
        .then(d => setRateCardProducts(d.products))
        .catch(() => {})
    }
  }, [activeTab])

  const rateCardMap = useMemo(() => {
    const m = new Map<string, RateCardProduct>()
    for (const p of rateCardProducts) m.set(p.product_code, p)
    return m
  }, [rateCardProducts])

  const existingFeatures = useMemo(() => {
    const sites = data?.scope === 'reseller' ? data.sites : []
    const rtSites = sites.filter(s => s.features?.real_time)
    const aiSites = sites.filter(s => s.features?.ai_analytics)
    return {
      realtime: { count: rtSites.length, totalLicenses: rtSites.reduce((s, site) => s + (site.features?.real_time_licenses ?? 0), 0) },
      ai: { count: aiSites.length, totalLicenses: aiSites.reduce((s, site) => s + (site.features?.ai_licenses ?? 0), 0) },
      total: sites.length,
    }
  }, [data])

  const whatIfAddonCost = useMemo(() => {
    let total = 0
    const items: { label: string; qty: number; existing: number; unit: string; rate: number; total: number }[] = []

    if (whatIfRealtime) {
      const rt = rateCardMap.get('HRT500')
      if (rt) {
        const existing = existingFeatures.realtime.totalLicenses
        const qty = Math.max(whatIfRealtimeAgents, rt.min_qty || 0)
        const newQty = Math.max(0, qty - existing)
        const cost = newQty * rt.partner_price
        items.push({ label: 'Real-time monitoring', qty, existing, unit: 'agents', rate: rt.partner_price, total: cost })
        total += cost
      }
    }

    if (whatIfAi) {
      const ai = rateCardMap.get('HAIAGENT')
      if (ai) {
        const existing = existingFeatures.ai.totalLicenses
        const newQty = Math.max(0, whatIfAiAgents - existing)
        const cost = newQty * ai.partner_price
        items.push({ label: 'AI / LLM analytics', qty: whatIfAiAgents, existing, unit: 'agents', rate: ai.partner_price, total: cost })
        total += cost
      }
    }

    if (whatIfRedaction) {
      const r = rateCardMap.get('HAIREDACT')
      if (r) {
        const cost = whatIfRedactionHours * r.partner_price
        items.push({ label: 'PII redaction', qty: whatIfRedactionHours, existing: 0, unit: 'hrs/mo', rate: r.partner_price, total: cost })
        total += cost
      }
    }

    return { total, items }
  }, [whatIfRealtime, whatIfRealtimeAgents, whatIfAi, whatIfAiAgents, whatIfRedaction, whatIfRedactionHours, rateCardMap, existingFeatures])

  const adminResellerOptions = useMemo(() => {
    if (!data || data.scope !== 'admin') return []
    return data.resellers.map((reseller) => ({ id: reseller.reseller_id, name: reseller.reseller_name || reseller.reseller_id }))
  }, [data])

  const normalizedSiteSearch = useMemo(() => normalizeSiteSearchValue(siteSearchInput), [siteSearchInput])
  const normalizedPricingSearch = useMemo(() => normalizeSiteSearchValue(pricingSearchInput), [pricingSearchInput])

  const filteredSitesResellerRows = useMemo(() => {
    if (!data || data.scope !== 'reseller') return []
    return data.sites.filter((site) => siteMatchesFilter(site, normalizedSiteSearch, siteStatusFilter))
  }, [data, normalizedSiteSearch, siteStatusFilter])

  const filteredSitesAdminResellers = useMemo(() => {
    if (!data || data.scope !== 'admin') return []
    const hasFilter = normalizedSiteSearch.length > 0 || siteStatusFilter !== 'all' || siteResellerFilter !== 'all'
    return data.resellers
      .filter((reseller) => siteResellerFilter === 'all' || reseller.reseller_id === siteResellerFilter)
      .map((reseller) => ({
        reseller_id: reseller.reseller_id,
        reseller_name: reseller.reseller_name || reseller.reseller_id,
        reseller_db_id: reseller.reseller_db_id,
        sites: reseller.sites.filter((site) => siteMatchesFilter(site, normalizedSiteSearch, siteStatusFilter)),
      }))
      .filter((reseller) => reseller.sites.length > 0 || !hasFilter)
  }, [data, normalizedSiteSearch, siteStatusFilter, siteResellerFilter])

  const filteredPricingResellerRows = useMemo(() => {
    if (!data || data.scope !== 'reseller') return []
    return data.sites.filter((site) => siteMatchesFilter(site, normalizedPricingSearch, pricingStatusFilter))
  }, [data, normalizedPricingSearch, pricingStatusFilter])

  const filteredPricingAdminResellers = useMemo(() => {
    if (!data || data.scope !== 'admin') return []
    const hasFilter = normalizedPricingSearch.length > 0 || pricingStatusFilter !== 'all' || pricingResellerFilter !== 'all'
    return data.resellers
      .filter((reseller) => pricingResellerFilter === 'all' || reseller.reseller_id === pricingResellerFilter)
      .map((reseller) => ({
        reseller_id: reseller.reseller_id,
        reseller_name: reseller.reseller_name || reseller.reseller_id,
        reseller_db_id: reseller.reseller_db_id,
        sites: reseller.sites.filter((site) => siteMatchesFilter(site, normalizedPricingSearch, pricingStatusFilter)),
      }))
      .filter((reseller) => reseller.sites.length > 0 || !hasFilter)
  }, [data, normalizedPricingSearch, pricingStatusFilter, pricingResellerFilter])

  const filteredPricingTotals = useMemo(() => {
    if (!data) return { domainBase: 0, domainPlusRecording: 0, fullAiSuite: 0, usageOnly: 0, siteCount: 0 }
    if (data.scope === 'reseller') {
      const totalsForSites = summarizeSitePricing(filteredPricingResellerRows)
      return { ...totalsForSites, siteCount: filteredPricingResellerRows.length }
    }
    const flattenedSites = filteredPricingAdminResellers.flatMap((reseller) => reseller.sites)
    const totalsForSites = summarizeSitePricing(flattenedSites)
    return { ...totalsForSites, siteCount: flattenedSites.length }
  }, [data, filteredPricingResellerRows, filteredPricingAdminResellers])

  const siteFilterCounts = useMemo(() => {
    if (!data) return { shown: 0, total: 0 }
    if (data.scope === 'reseller') {
      return { shown: filteredSitesResellerRows.length, total: data.sites.length }
    }
    return {
      shown: filteredSitesAdminResellers.reduce((count, reseller) => count + reseller.sites.length, 0),
      total: data.resellers.reduce((count, reseller) => count + reseller.sites.length, 0),
    }
  }, [data, filteredSitesResellerRows, filteredSitesAdminResellers])

  useEffect(() => {
    setActiveTab(normalizeDashboardTab(searchParams.get('tab')))
  }, [searchParams])

  function handleTabChange(nextTab: DashboardTab) {
    setActiveTab(nextTab)

    const params = new URLSearchParams(searchParams.toString())
    if (nextTab === 'usage') {
      params.delete('tab')
    } else {
      params.set('tab', nextTab)
    }

    const query = params.toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }

  function handleApplyFilter() {
    setErrorMessage(null)

    if (filterMode === 'custom') {
      const startDate = customStartInput.trim()
      const endDate = customEndInput.trim()

      if (!startDate || !endDate) {
        setErrorMessage('Custom billing range requires both start and end dates.')
        return
      }

      if (new Date(endDate) < new Date(startDate)) {
        setErrorMessage('Custom billing end date must be on or after start date.')
        return
      }

      setAppliedFilter({
        mode: 'custom',
        billingMonth: normalizeBillingMonthValue(monthInput),
        startDate,
        endDate,
      })
      return
    }

    if (filterMode === 'ytd') {
      const normalizedMonth = normalizeBillingMonthValue(monthInput)
      const range = getYearToDateRange(normalizedMonth)
      setAppliedFilter({
        mode: 'ytd',
        billingMonth: normalizedMonth,
        startDate: range.startDate,
        endDate: range.endDate,
      })
      return
    }

    setAppliedFilter({
      mode: 'month',
      billingMonth: normalizeBillingMonthValue(monthInput),
      startDate: '',
      endDate: '',
    })
  }

  async function handleExport(format: ExportFormat) {
    if (exporting) return

    setExporting(format)
    setErrorMessage(null)

    try {
      const query = new URLSearchParams()
      const queryInput = buildUsageQueryFromFilter(appliedFilter)
      if (queryInput.billingMonth) query.set('billing_month', queryInput.billingMonth)
      if (queryInput.startDate) query.set('start_date', queryInput.startDate)
      if (queryInput.endDate) query.set('end_date', queryInput.endDate)
      query.set('format', format)

      const response = await fetch(getApiUrl(`/api/accounting/export?${query.toString()}`), {
        method: 'GET',
        cache: 'no-store',
        credentials: 'include',
      })

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as UsageError | null
        throw new Error(payload?.error || 'Unable to export usage sheet.')
      }

      const extension = 'csv'
      const fallbackPeriod = queryInput.billingMonth || `${queryInput.startDate || 'start'}_to_${queryInput.endDate || 'end'}`
      const fallbackName = `usage-hours-${fallbackPeriod.replace(/[^a-zA-Z0-9._-]/g, '_')}.${extension}`
      const fileName = resolveDownloadName(response.headers.get('content-disposition'), fallbackName)
      const blob = await response.blob()
      const blobUrl = URL.createObjectURL(blob)

      const link = document.createElement('a')
      link.href = blobUrl
      link.download = fileName
      document.body.appendChild(link)
      link.click()
      link.remove()

      URL.revokeObjectURL(blobUrl)
    } catch (error) {
      if (error instanceof Error) {
        setErrorMessage(error.message)
      } else {
        setErrorMessage('Unable to export usage sheet.')
      }
    } finally {
      setExporting(null)
    }
  }

  async function handleLoginAsCustomer(site: UsageSite) {
    if (launchingSiteId !== null) return

    setSiteLaunchError(null)

    if (!site.enabled) {
      setSiteLaunchError(`Site ${site.customer_name} is disabled.`)
      return
    }

    if (!site.domain && !HAS_LOGIN_BASE_OVERRIDE) {
      setSiteLaunchError(`Site ${site.customer_name} does not have a domain configured.`)
      return
    }

    const launchedWindow = window.open('', '_blank')
    if (!launchedWindow) {
      setSiteLaunchError('Unable to open customer site. Please allow pop-ups and try again.')
      return
    }

    try {
      launchedWindow.document.title = 'Launching Customer Site'
      launchedWindow.document.open()
      launchedWindow.document.write(
        buildLaunchWindowMarkup({
          state: 'loading',
          title: 'Launching Customer Site',
          message: 'We are securely signing you in and redirecting to the customer portal.',
          siteName: site.customer_name,
        }),
      )
      launchedWindow.document.close()
    } catch {
      // Ignore errors writing pre-launch content.
    }

    setLaunchingSiteId(site.site_id)

    try {
      const response = await fetch(getApiUrl(`/api/reseller/sites/${site.site_id}/login-as`), {
        method: 'POST',
        credentials: 'include',
      })
      const payload = (await response.json().catch(() => null)) as LoginAsPayload | LoginAsError | null

      if (!response.ok) {
        const message = payload && 'error' in payload ? payload.error : 'Unable to generate login token.'
        throw new Error(message)
      }

      if (!payload || !('exchange_token' in payload) || !payload.exchange_token) {
        throw new Error('Invalid login response from API.')
      }

      const targetUrl = buildCustomerSiteLoginUrl(site.domain, payload)
      if (!targetUrl) {
        throw new Error(`Invalid site domain for ${site.customer_name}.`)
      }

      try {
        launchedWindow.opener = null
      } catch {
        // Ignore inability to clear opener reference.
      }
      launchedWindow.location.href = targetUrl
      launchedWindow.focus()
    } catch (error) {
      try {
        launchedWindow.document.title = 'Unable to Launch Customer Site'
        launchedWindow.document.open()
        launchedWindow.document.write(
          buildLaunchWindowMarkup({
            state: 'error',
            title: 'Unable to Launch Customer Site',
            message: 'We could not open the customer portal for this site right now.',
            siteName: site.customer_name,
          }),
        )
        launchedWindow.document.close()
      } catch {
        launchedWindow.close()
      }
      if (error instanceof Error) {
        setSiteLaunchError(error.message)
      } else {
        setSiteLaunchError('Unable to launch customer site.')
      }
    } finally {
      setLaunchingSiteId(null)
    }
  }

  return (
    <section className="relative isolate py-12 sm:py-16">
      <Container>
        <div className="mb-6 rounded-[var(--radius-card)] border border-[#d7e4ee] bg-white/96 p-5 shadow-[0_8px_24px_rgb(18_52_88/8%)] sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.11em] text-[#0e7c86]">
                {data?.scope === 'admin' ? 'DATEL Admin Console' : 'Reseller Dashboard'}
              </p>
              <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#015596] sm:text-3xl">
                Welcome back{data?.scope === 'reseller' && data.reseller_name ? `, ${data.reseller_name}` : ''}.
              </h1>
              <p className="mt-1 text-sm text-[#4f6781]">
                {data?.scope === 'admin'
                  ? `${allSites.length} site${allSites.length !== 1 ? 's' : ''} across ${data.resellers?.length ?? 0} reseller${(data.resellers?.length ?? 0) !== 1 ? 's' : ''}.`
                  : `${allSites.length} customer site${allSites.length !== 1 ? 's' : ''} · billing managed by DATEL.`}
              </p>
            </div>
            {data?.scope === 'admin' && (
              <span className="inline-flex rounded-full border border-[#0e7c86] bg-[#0e7c86] px-3 py-1 text-xs font-semibold tracking-wide text-white uppercase">
                Admin View
              </span>
            )}
          </div>

          {data && totals && (
            <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] p-4">
                <p className="text-xs font-semibold text-[#4f6781]">
                  {data.scope === 'admin' ? 'Active sites' : 'Customer sites'}
                </p>
                <p className="mt-1 text-2xl font-bold text-[#0b1b2b]">
                  {allSites.filter(s => s.enabled).length}
                </p>
                <p className="mt-0.5 text-xs text-[#4f6781]">
                  of {allSites.length} · {allSites.filter(s => !s.enabled).length} disabled
                </p>
              </div>

              <div className="rounded-xl border border-[#d7e4ee] bg-[#eef8f7] p-4">
                <p className="text-xs font-semibold text-[#4f6781]">
                  {data.scope === 'admin' ? 'Period transcription' : 'Calls transcribed'}
                </p>
                <p className="mt-1 text-2xl font-bold text-[#0b1b2b]">
                  {formatHours(totals.transcription_hours)} <span className="text-sm font-medium text-[#4f6781]">hrs</span>
                </p>
                <p className="mt-0.5 text-xs text-[#4f6781]">
                  {data.period?.billing_month || 'Current period'}
                </p>
              </div>

              <div className="rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] p-4">
                <p className="text-xs font-semibold text-[#4f6781]">Recording storage</p>
                <p className="mt-1 text-2xl font-bold text-[#0b1b2b]">
                  {formatHours(totals.current_storage.total_duration_hours)} <span className="text-sm font-medium text-[#4f6781]">hrs</span>
                </p>
                <p className="mt-0.5 text-xs text-[#4f6781]">
                  {formatInteger(totals.current_storage.total_recordings)} recordings
                </p>
              </div>

              <div className="rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] p-4">
                <p className="text-xs font-semibold text-[#4f6781]">Estimated billing</p>
                <p className="mt-1 text-2xl font-bold text-[#0b1b2b]">
                  {formatCurrency(allPricingTotals.usageOnly)}
                </p>
                <p className="mt-0.5 text-xs text-[#4f6781]">
                  Usage-based · transcription + recording + storage
                </p>
              </div>
            </div>
          )}

          <div className="mt-5 inline-flex flex-wrap rounded-full border border-[#d7e4ee] bg-[#f4f8fb] p-1">
            <button
              type="button"
              onClick={() => handleTabChange('usage')}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                activeTab === 'usage' ? 'bg-[#015596] text-white' : 'text-[#123458] hover:bg-[#e8f1f8]'
              }`}
            >
              Usage
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('pricing')}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                activeTab === 'pricing' ? 'bg-[#015596] text-white' : 'text-[#123458] hover:bg-[#e8f1f8]'
              }`}
            >
              Pricing Calculator
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('sites')}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                activeTab === 'sites' ? 'bg-[#015596] text-white' : 'text-[#123458] hover:bg-[#e8f1f8]'
              }`}
            >
              Sites
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('training')}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                activeTab === 'training' ? 'bg-[#015596] text-white' : 'text-[#123458] hover:bg-[#e8f1f8]'
              }`}
            >
              Training
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('billing')}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                activeTab === 'billing' ? 'bg-[#015596] text-white' : 'text-[#123458] hover:bg-[#e8f1f8]'
              }`}
            >
              Billing
            </button>
            {data?.scope === 'admin' && (
              <>
                <button
                  type="button"
                  onClick={() => handleTabChange('admin-invoices')}
                  className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                    activeTab === 'admin-invoices' ? 'bg-[#015596] text-white' : 'text-[#123458] hover:bg-[#e8f1f8]'
                  }`}
                >
                  Invoices
                </button>
                <button
                  type="button"
                  onClick={() => handleTabChange('admin-pricing')}
                  className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                    activeTab === 'admin-pricing' ? 'bg-[#015596] text-white' : 'text-[#123458] hover:bg-[#e8f1f8]'
                  }`}
                >
                  Pricing Config
                </button>
                <button
                  type="button"
                  onClick={() => handleTabChange('admin-resellers')}
                  className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                    activeTab === 'admin-resellers' ? 'bg-[#015596] text-white' : 'text-[#123458] hover:bg-[#e8f1f8]'
                  }`}
                >
                  Resellers
                </button>
              </>
            )}
          </div>
        </div>

        {activeTab === 'usage' && (
          <div className="w-full rounded-[var(--radius-card)] border border-[#d9ece6] bg-white/96 p-6 shadow-[0_24px_56px_rgb(18_52_88/10%)] sm:p-10">
        <div className="mx-auto flex max-w-5xl flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-4xl font-semibold tracking-tight text-balance text-[#015596] sm:text-5xl">Usage Dashboard</h1>
            <p className="mt-3 text-lg/8 text-[#4f6781]">
              Transcription, period recording, and current storage usage with reseller subtotals and grand totals.
            </p>
            {data?.scope === 'admin' && (
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <p className="inline-flex rounded-full border border-[#0e7c86] bg-[#0e7c86] px-3 py-1 text-xs font-semibold tracking-wide text-white uppercase">
                  Admin View
                </p>
                {adminRollupCounts && (
                  <p className="text-sm text-[#4f6781]">
                    {adminRollupCounts.resellerCount} resellers • {adminRollupCounts.siteCount} sites
                  </p>
                )}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm/6 font-semibold text-[#123458]">
              Billing view
              <select
                value={filterMode}
                onChange={(event) => setFilterMode(event.target.value as UsageFilterMode)}
                className="mt-1 block rounded-lg border border-[#d7e4ee] bg-white px-3 py-2 text-sm text-[#0b1b2b]"
              >
                <option value="month">Month</option>
                <option value="ytd">Year to Date</option>
                <option value="custom">Custom Range</option>
              </select>
            </label>
            {(filterMode === 'month' || filterMode === 'ytd') && (
              <label className="text-sm/6 font-semibold text-[#123458]">
                Billing month
                <input
                  type="month"
                  value={monthInput}
                  onChange={(event) => setMonthInput(event.target.value)}
                  className="mt-1 block rounded-lg border border-[#d7e4ee] bg-white px-3 py-2 text-sm text-[#0b1b2b]"
                />
              </label>
            )}
            {filterMode === 'custom' && (
              <>
                <label className="text-sm/6 font-semibold text-[#123458]">
                  Start date
                  <input
                    type="date"
                    value={customStartInput}
                    onChange={(event) => setCustomStartInput(event.target.value)}
                    className="mt-1 block rounded-lg border border-[#d7e4ee] bg-white px-3 py-2 text-sm text-[#0b1b2b]"
                  />
                </label>
                <label className="text-sm/6 font-semibold text-[#123458]">
                  End date
                  <input
                    type="date"
                    value={customEndInput}
                    onChange={(event) => setCustomEndInput(event.target.value)}
                    className="mt-1 block rounded-lg border border-[#d7e4ee] bg-white px-3 py-2 text-sm text-[#0b1b2b]"
                  />
                </label>
              </>
            )}
            <Button
              type="button"
              color="dark/light"
              onClick={handleApplyFilter}
              className="border-[#0e7c86] bg-[#0e7c86] hover:border-[#0b6670] hover:bg-[#0b6670]"
            >
              Apply
            </Button>
            <Button
              type="button"
              color="light"
              onClick={() => handleExport('excel')}
              disabled={loading || !data || exporting !== null}
            >
              {exporting === 'excel' ? 'Exporting Excel...' : 'Export Excel'}
            </Button>
          </div>
        </div>

        {data && (
          <div className="mt-6 rounded-xl border border-[#d7e4ee] bg-[#f4f8fb] px-4 py-3 text-sm text-[#123458]">
            Period: {data.period.start_date} to {data.period.end_date}
            {data.period.billing_month ? ` (${data.period.billing_month})` : ''}
          </div>
        )}

        {data?.scope === 'reseller' && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
            <p className="text-sm font-semibold text-amber-800">How billing works</p>
            <div className="mt-1 grid gap-2 sm:grid-cols-2">
              <div className="rounded-lg border border-amber-100 bg-white/60 px-3 py-2">
                <p className="text-xs font-bold text-amber-700 uppercase">Current Month Usage</p>
                <p className="mt-0.5 text-xs text-amber-900">The usage shown below is what you are accumulating right now. These charges will appear as <strong>arrears on next month&apos;s invoice</strong>, not this month&apos;s.</p>
              </div>
              <div className="rounded-lg border border-amber-100 bg-white/60 px-3 py-2">
                <p className="text-xs font-bold text-amber-700 uppercase">Previous Month (Arrears)</p>
                <p className="mt-0.5 text-xs text-amber-900">Your latest invoice includes usage charges from the <strong>previous month</strong> billed in arrears, plus fixed subscription fees for the current month. This is why totals may differ month-to-month.</p>
              </div>
            </div>
          </div>
        )}
        {data?.scope === 'admin' && (
          <div className="mt-4 rounded-xl border border-[#d9ece6] bg-[#f7fcfa] px-4 py-3 text-sm text-[#4f6781]">
            Usage data for the selected period. Transcription &amp; recording are date-filtered; storage is a live snapshot. Usage charges are billed one month in arrears.
          </div>
        )}

        {errorMessage && (
          <div className="mt-8 max-w-xl rounded-xl border border-[#ff9f01]/35 bg-[#fff7eb] px-4 py-3 text-sm/6 text-[#123458]">
            {errorMessage}
          </div>
        )}

        {loading && (
          <div className="mt-10 rounded-xl border border-[#d7e4ee] bg-white px-4 py-6 text-sm/6 text-[#4f6781]">Loading usage...</div>
        )}

        {!loading && totals && (
          <MotionReveal className="mt-10" y={14} amount={0.15}>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-[#d9ece6] bg-[#f7fcfa] px-4 py-3">
                <p className="text-xs font-semibold tracking-wide text-[#123458] uppercase">
                  {data?.scope === 'admin' ? 'Grand Total Transcription (Period)' : 'Current Month Transcription'}
                </p>
                <p className="mt-1 text-2xl font-semibold text-[#0e7c86]">{formatHours(totals.transcription_hours)} hrs</p>
                <p className="text-sm text-[#4f6781]">{formatCurrency(allPricingTotals.estimatedTranscriptionCost)}</p>
                <p className="text-xs text-[#4f6781]">{formatInteger(totals.transcription_seconds)} sec</p>
              </div>
              <div className="rounded-xl border border-[#d7e4ee] bg-[#f4f8fb] px-4 py-3">
                <p className="text-xs font-semibold tracking-wide text-[#123458] uppercase">
                  {data?.scope === 'admin' ? 'Grand Total Period Recording' : 'Current Month Recording'}
                </p>
                <p className="mt-1 text-2xl font-semibold text-[#015596]">{formatHours(totals.period_recording.recording_hours)} hrs</p>
                <p className="text-sm text-[#4f6781]">{formatCurrency(allPricingTotals.estimatedRecordingCost)}</p>
                <p className="text-xs text-[#4f6781]">{formatInteger(totals.period_recording.recording_seconds)} sec</p>
              </div>
              <div className="rounded-xl border border-[#d7e4ee] bg-[#f4f8fb] px-4 py-3">
                <p className="text-xs font-semibold tracking-wide text-[#123458] uppercase">
                  {data?.scope === 'admin' ? 'Grand Total Current Storage' : 'Current Storage (Live)'}
                </p>
                <p className="mt-1 text-2xl font-semibold text-[#015596]">{formatHours(totals.current_storage.total_duration_hours)} hrs</p>
                <p className="text-sm text-[#4f6781]">{formatCurrency(allPricingTotals.estimatedStorageCost)}</p>
                <p className="text-xs text-[#4f6781]">{formatInteger(totals.current_storage.total_recordings)} recordings</p>
              </div>
              <div className="rounded-xl border border-[#d9ece6] bg-[#f7fcfa] px-4 py-3">
                <p className="text-xs font-semibold tracking-wide text-[#123458] uppercase">
                  {data?.scope === 'admin' ? 'Grand Total Estimated Billing' : 'Est. Next Invoice Arrears'}
                </p>
                <p className="mt-1 text-2xl font-semibold text-[#0e7c86]">{formatCurrency(allPricingTotals.usageOnly)}</p>
                <p className="text-xs text-[#4f6781]">{data?.scope === 'reseller' ? 'Will appear on next month’s invoice' : 'Usage-only: transcription + recording + storage'}</p>
                <p className="mt-1 text-xs font-semibold text-[#123458]">Full AI bundle est: {formatCurrency(allBundleTotals.fullAiSuite)}</p>
              </div>
            </div>
          </MotionReveal>
        )}

        {!loading && data?.scope === 'reseller' && (
          <div className="mt-10 space-y-6">
            <div className="rounded-xl border border-[#d7e4ee] bg-white px-4 py-3">
              <p className="text-sm/6 font-semibold text-[#123458]">Reseller: {data.reseller_name || data.reseller_id}</p>
              <p className="text-sm text-[#4f6781]">{data.sites.length} sites</p>
              <p className="text-sm font-semibold text-[#0e7c86]">Estimated Billing: {formatCurrency(resellerBundleTotals?.usageOnly ?? 0)}</p>
              {resellerBundleTotals && (
                <p className="text-xs text-[#4f6781]">
                  Bundle estimates - Base: {formatCurrency(resellerBundleTotals.domainBase)} · Base+Recording:{' '}
                  {formatCurrency(resellerBundleTotals.domainPlusRecording)} · Full AI: {formatCurrency(resellerBundleTotals.fullAiSuite)}
                </p>
              )}
            </div>

            <div className="rounded-xl border border-[#d7e4ee] bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[#0b1b2b]">Customer Site Access</h2>
                <p className="text-xs text-[#4f6781]">One-click login with a short-lived token</p>
              </div>
              {siteLaunchError && (
                <div className="mt-3 rounded-lg border border-[#ff9f01]/35 bg-[#fff7eb] px-3 py-2 text-sm text-[#123458]">{siteLaunchError}</div>
              )}
              <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {data.sites.map((site, index) => {
                  const canLaunch = Boolean(site.enabled && (HAS_LOGIN_BASE_OVERRIDE || site.domain))
                  const isLaunching = launchingSiteId === site.site_id
                  return (
                    <MotionReveal key={`site-access-${site.site_id}`} delay={(index % 6) * 0.04} y={12} amount={0.2}>
                      <article className="rounded-lg border border-[#e5eef5] bg-[#fbfdff] p-3">
                        <p className="text-sm font-semibold text-[#0b1b2b]">{site.customer_name}</p>
                        <p className="mt-1 text-xs text-[#4f6781]">Domain: {site.domain || 'Not configured'}</p>
                        <p className="mt-1 text-xs text-[#4f6781]">Status: {site.enabled ? 'Enabled' : 'Disabled'}</p>
                        <button
                          type="button"
                          onClick={() => {
                            void handleLoginAsCustomer(site)
                          }}
                          disabled={!canLaunch || isLaunching || launchingSiteId !== null}
                          className="mt-3 inline-flex w-full items-center justify-center rounded-lg border border-[#0e7c86] bg-[#0e7c86] px-3 py-2 text-xs font-semibold text-white transition hover:border-[#0b6670] hover:bg-[#0b6670] disabled:cursor-not-allowed disabled:border-[#c5d3df] disabled:bg-[#e8eef3] disabled:text-[#7b8fa3]"
                        >
                          {isLaunching ? 'Launching...' : 'Login as Customer'}
                        </button>
                      </article>
                    </MotionReveal>
                  )
                })}
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-[#d7e4ee]">
              <table className="min-w-full divide-y divide-[#d7e4ee]">
                <thead className="bg-[#f4f8fb]">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-[#123458] uppercase">Site ID</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-[#123458] uppercase">Site</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-[#123458] uppercase">Domain</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-[#123458] uppercase">Enabled</th>
                    <th className="px-4 py-3 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Users</th>
                    <th className="px-4 py-3 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Base $</th>
                    <th className="px-4 py-3 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Base+Rec $</th>
                    <th className="px-4 py-3 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Full AI $</th>
                    <th className="px-4 py-3 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Transcription Hrs</th>
                    <th className="px-4 py-3 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Period Rec Hrs</th>
                    <th className="px-4 py-3 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Storage Hrs</th>
                    <th className="px-4 py-3 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Est Billing $</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef4f8] bg-white">
                  {data.sites.map((site) => {
                    const bundlePricing = getSiteBundleTotals(site)
                    return (
                      <tr key={site.site_id}>
                        <td className="px-4 py-3 text-sm text-[#4f6781]">{site.site_id}</td>
                        <td className="px-4 py-3 text-sm text-[#0b1b2b]">{site.customer_name}</td>
                        <td className="px-4 py-3 text-sm text-[#0b1b2b]">{site.domain}</td>
                        <td className="px-4 py-3 text-sm text-[#4f6781]">{site.enabled ? 'Yes' : 'No'}</td>
                        <td className="px-4 py-3 text-right text-sm text-[#4f6781]">{formatInteger(site.billing_user_count ?? 0)}</td>
                        <td className="px-4 py-3 text-right text-sm text-[#123458]">{formatCurrency(bundlePricing.domainBase)}</td>
                        <td className="px-4 py-3 text-right text-sm text-[#123458]">{formatCurrency(bundlePricing.domainPlusRecording)}</td>
                        <td className="px-4 py-3 text-right text-sm font-semibold text-[#0e7c86]">{formatCurrency(bundlePricing.fullAiSuite)}</td>
                        <td className="px-4 py-3 text-right text-sm font-semibold text-[#123458]">{formatHours(site.transcription_hours)}</td>
                        <td className="px-4 py-3 text-right text-sm text-[#123458]">{formatHours(site.period_recording.recording_hours)}</td>
                        <td className="px-4 py-3 text-right text-sm text-[#123458]">{formatHours(site.current_storage.total_duration_hours)}</td>
                        <td className="px-4 py-3 text-right text-sm font-semibold text-[#0e7c86]">{formatCurrency(getSiteEstimatedBilling(site))}</td>
                      </tr>
                    )
                  })}
                  {data.sites.length === 0 && (
                    <tr>
                      <td colSpan={12} className="px-4 py-8 text-center text-sm text-[#4f6781]">
                        No sites found for this reseller.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {!loading && data?.scope === 'admin' && (
          <div className="mt-10 space-y-6">
            {data.resellers.length === 0 && (
              <div className="rounded-xl border border-[#d7e4ee] bg-white px-4 py-6 text-sm/6 text-[#4f6781]">
                No reseller usage rows found for this period.
              </div>
            )}
            {data.resellers.map((reseller) => {
              const resellerBundleTotals = summarizeSitePricing(reseller.sites)
              return (
                <div key={reseller.reseller_db_id} className="rounded-xl border border-[#d7e4ee] bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-base font-semibold text-[#0b1b2b]">{reseller.reseller_name}</p>
                    <p className="text-sm text-[#4f6781]">{reseller.sites.length} sites</p>
                  </div>

                  <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                    <div className="rounded-lg border border-[#e5eef5] bg-[#fbfdff] px-3 py-2">
                      <p className="text-xs font-semibold tracking-wide text-[#123458] uppercase">Subtotal Transcription</p>
                      <p className="text-sm font-semibold text-[#015596]">{formatHours(reseller.subtotal.transcription_hours)} hrs</p>
                      <p className="text-xs text-[#4f6781]">{formatCurrency(resellerBundleTotals.estimatedTranscriptionCost)}</p>
                    </div>
                    <div className="rounded-lg border border-[#e5eef5] bg-[#fbfdff] px-3 py-2">
                      <p className="text-xs font-semibold tracking-wide text-[#123458] uppercase">Subtotal Recording</p>
                      <p className="text-sm font-semibold text-[#015596]">{formatHours(reseller.subtotal.period_recording.recording_hours)} hrs</p>
                      <p className="text-xs text-[#4f6781]">{formatCurrency(resellerBundleTotals.estimatedRecordingCost)}</p>
                    </div>
                    <div className="rounded-lg border border-[#e5eef5] bg-[#fbfdff] px-3 py-2">
                      <p className="text-xs font-semibold tracking-wide text-[#123458] uppercase">Subtotal Storage</p>
                      <p className="text-sm font-semibold text-[#015596]">{formatHours(reseller.subtotal.current_storage.total_duration_hours)} hrs</p>
                      <p className="text-xs text-[#4f6781]">{formatCurrency(resellerBundleTotals.estimatedStorageCost)}</p>
                    </div>
                    <div className="rounded-lg border border-[#e5eef5] bg-[#fbfdff] px-3 py-2">
                      <p className="text-xs font-semibold tracking-wide text-[#123458] uppercase">Bundle Base</p>
                      <p className="text-sm font-semibold text-[#015596]">{formatCurrency(resellerBundleTotals.domainBase)}</p>
                    </div>
                    <div className="rounded-lg border border-[#e5eef5] bg-[#fbfdff] px-3 py-2">
                      <p className="text-xs font-semibold tracking-wide text-[#123458] uppercase">Bundle Base+Rec</p>
                      <p className="text-sm font-semibold text-[#015596]">{formatCurrency(resellerBundleTotals.domainPlusRecording)}</p>
                    </div>
                    <div className="rounded-lg border border-[#d9ece6] bg-[#f7fcfa] px-3 py-2">
                      <p className="text-xs font-semibold tracking-wide text-[#123458] uppercase">Bundle Full AI</p>
                      <p className="text-sm font-semibold text-[#0e7c86]">{formatCurrency(resellerBundleTotals.fullAiSuite)}</p>
                      <p className="text-xs text-[#4f6781]">Usage-only subtotal: {formatCurrency(resellerBundleTotals.usageOnly)}</p>
                    </div>
                  </div>

                  <div className="mt-4 overflow-x-auto rounded-lg border border-[#e5eef5] bg-white">
                    <table className="min-w-full divide-y divide-[#e5eef5]">
                      <thead className="bg-[#f4f8fb]">
                        <tr>
                          <th className="px-3 py-2 text-left text-xs font-semibold tracking-wide text-[#123458] uppercase">Site ID</th>
                          <th className="px-3 py-2 text-left text-xs font-semibold tracking-wide text-[#123458] uppercase">Site</th>
                          <th className="px-3 py-2 text-left text-xs font-semibold tracking-wide text-[#123458] uppercase">Domain</th>
                          <th className="px-3 py-2 text-left text-xs font-semibold tracking-wide text-[#123458] uppercase">Enabled</th>
                          <th className="px-3 py-2 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Users</th>
                          <th className="px-3 py-2 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Base $</th>
                          <th className="px-3 py-2 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Base+Rec $</th>
                          <th className="px-3 py-2 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Full AI $</th>
                          <th className="px-3 py-2 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Transcription Hrs</th>
                          <th className="px-3 py-2 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Period Rec Hrs</th>
                          <th className="px-3 py-2 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Storage Hrs</th>
                          <th className="px-3 py-2 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Est Billing $</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#eef4f8]">
                        {reseller.sites.map((site) => {
                          const bundlePricing = getSiteBundleTotals(site)
                          return (
                            <tr key={`${reseller.reseller_db_id}-${site.site_id}`}>
                              <td className="px-3 py-2 text-sm text-[#4f6781]">{site.site_id}</td>
                              <td className="px-3 py-2 text-sm text-[#0b1b2b]">{site.customer_name}</td>
                              <td className="px-3 py-2 text-sm text-[#0b1b2b]">{site.domain}</td>
                              <td className="px-3 py-2 text-sm text-[#4f6781]">{site.enabled ? 'Yes' : 'No'}</td>
                              <td className="px-3 py-2 text-right text-sm text-[#4f6781]">{formatInteger(site.billing_user_count ?? 0)}</td>
                              <td className="px-3 py-2 text-right text-sm text-[#123458]">{formatCurrency(bundlePricing.domainBase)}</td>
                              <td className="px-3 py-2 text-right text-sm text-[#123458]">{formatCurrency(bundlePricing.domainPlusRecording)}</td>
                              <td className="px-3 py-2 text-right text-sm font-semibold text-[#0e7c86]">{formatCurrency(bundlePricing.fullAiSuite)}</td>
                              <td className="px-3 py-2 text-right text-sm font-semibold text-[#123458]">{formatHours(site.transcription_hours)}</td>
                              <td className="px-3 py-2 text-right text-sm text-[#123458]">{formatHours(site.period_recording.recording_hours)}</td>
                              <td className="px-3 py-2 text-right text-sm text-[#123458]">{formatHours(site.current_storage.total_duration_hours)}</td>
                              <td className="px-3 py-2 text-right text-sm font-semibold text-[#0e7c86]">{formatCurrency(getSiteEstimatedBilling(site))}</td>
                            </tr>
                          )
                        })}
                        {reseller.sites.length === 0 && (
                          <tr>
                            <td colSpan={12} className="px-3 py-4 text-center text-sm text-[#4f6781]">
                              No sites for this reseller.
                            </td>
                          </tr>
                        )}
                      </tbody>
                      <tfoot className="bg-[#f8fbfe]">
                        <tr>
                          <td colSpan={8} className="px-3 py-2 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">
                            Subtotal
                          </td>
                          <td className="px-3 py-2 text-right text-sm font-semibold text-[#123458]">
                            {formatHours(reseller.subtotal.transcription_hours)}
                          </td>
                          <td className="px-3 py-2 text-right text-sm font-semibold text-[#123458]">
                            {formatHours(reseller.subtotal.period_recording.recording_hours)}
                          </td>
                          <td className="px-3 py-2 text-right text-sm font-semibold text-[#123458]">
                            {formatHours(reseller.subtotal.current_storage.total_duration_hours)}
                          </td>
                          <td className="px-3 py-2 text-right text-sm font-semibold text-[#0e7c86]">
                            {formatCurrency(resellerBundleTotals.usageOnly)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {!loading && !data && !errorMessage && (
          <div className="mt-10 rounded-xl border border-[#d7e4ee] bg-white px-4 py-6 text-sm/6 text-[#4f6781]">
            No usage data available.
          </div>
        )}
          </div>
        )}

        {activeTab === 'sites' && (
          <div className="w-full rounded-[var(--radius-card)] border border-[#d9ece6] bg-white/96 p-6 shadow-[0_24px_56px_rgb(18_52_88/10%)] sm:p-10">
            <div className="mx-auto flex max-w-5xl flex-col gap-4">
              <h1 className="text-4xl font-semibold tracking-tight text-balance text-[#015596] sm:text-5xl">Customer Sites</h1>
              <p className="text-lg/8 text-[#4f6781]">
                View all customer sites linked to your reseller account and launch one-click customer access.
              </p>
              {data && (
                <div className="rounded-xl border border-[#d7e4ee] bg-[#f4f8fb] px-4 py-3 text-sm text-[#123458]">
                  Period context: {data.period.start_date} to {data.period.end_date}
                  {data.period.billing_month ? ` (${data.period.billing_month})` : ''}
                </div>
              )}
            </div>

            {!loading && data && (
              <div className="mt-6 grid gap-3 rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] p-4 sm:grid-cols-2 lg:grid-cols-4">
                <label className="text-sm/6 font-semibold text-[#123458]">
                  Search site
                  <input
                    type="text"
                    value={siteSearchInput}
                    onChange={(event) => setSiteSearchInput(event.target.value)}
                    placeholder="Site ID, customer, display, domain"
                    className="mt-1 block w-full rounded-lg border border-[#d7e4ee] bg-white px-3 py-2 text-sm text-[#0b1b2b]"
                  />
                </label>
                <label className="text-sm/6 font-semibold text-[#123458]">
                  Status
                  <select
                    value={siteStatusFilter}
                    onChange={(event) => setSiteStatusFilter(event.target.value as SiteStatusFilter)}
                    className="mt-1 block w-full rounded-lg border border-[#d7e4ee] bg-white px-3 py-2 text-sm text-[#0b1b2b]"
                  >
                    <option value="all">All statuses</option>
                    <option value="enabled">Enabled only</option>
                    <option value="disabled">Disabled only</option>
                  </select>
                </label>
                {data.scope === 'admin' && (
                  <label className="text-sm/6 font-semibold text-[#123458]">
                    Reseller
                    <select
                      value={siteResellerFilter}
                      onChange={(event) => setSiteResellerFilter(event.target.value)}
                      className="mt-1 block w-full rounded-lg border border-[#d7e4ee] bg-white px-3 py-2 text-sm text-[#0b1b2b]"
                    >
                      <option value="all">All resellers</option>
                      {adminResellerOptions.map((r) => (
                        <option key={`sites-filter-${r.id}`} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div className="rounded-lg border border-[#d7e4ee] bg-white px-3 py-2 text-sm text-[#123458] sm:col-span-2 lg:col-span-1">
                  Showing <span className="font-semibold">{siteFilterCounts.shown}</span> of{' '}
                  <span className="font-semibold">{siteFilterCounts.total}</span> sites
                </div>
              </div>
            )}

            {errorMessage && (
              <div className="mt-8 max-w-xl rounded-xl border border-[#ff9f01]/35 bg-[#fff7eb] px-4 py-3 text-sm/6 text-[#123458]">
                {errorMessage}
              </div>
            )}

            {siteLaunchError && (
              <div className="mt-4 max-w-xl rounded-xl border border-[#ff9f01]/35 bg-[#fff7eb] px-4 py-3 text-sm/6 text-[#123458]">
                {siteLaunchError}
              </div>
            )}

            {loading && (
              <div className="mt-10 rounded-xl border border-[#d7e4ee] bg-white px-4 py-6 text-sm/6 text-[#4f6781]">Loading sites...</div>
            )}

            {!loading && data?.scope === 'reseller' && (
              <div className="mt-10 space-y-6">
                <div className="rounded-xl border border-[#d7e4ee] bg-white px-4 py-3">
                  <p className="text-sm/6 font-semibold text-[#123458]">Reseller: {data.reseller_name || data.reseller_id}</p>
                  <p className="text-sm text-[#4f6781]">{filteredSitesResellerRows.length} linked customer sites</p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {filteredSitesResellerRows.map((site, index) => {
                    const canLaunch = Boolean(site.enabled && (HAS_LOGIN_BASE_OVERRIDE || site.domain))
                    const isLaunching = launchingSiteId === site.site_id
                    return (
                      <MotionReveal key={`sites-card-${site.site_id}`} delay={(index % 6) * 0.04} y={12} amount={0.2}>
                        <article className="rounded-lg border border-[#e5eef5] bg-[#fbfdff] p-3">
                          <p className="text-sm font-semibold text-[#0b1b2b]">{site.customer_name}</p>
                          <p className="mt-1 text-xs text-[#4f6781]">Site ID: {site.site_id}</p>
                          <p className="mt-1 text-xs text-[#4f6781]">Domain: {site.domain || 'Not configured'}</p>
                          <p className="mt-1 text-xs text-[#4f6781]">Status: {site.enabled ? 'Enabled' : 'Disabled'}</p>
                          <button
                            type="button"
                            onClick={() => {
                              void handleLoginAsCustomer(site)
                            }}
                            disabled={!canLaunch || isLaunching || launchingSiteId !== null}
                            className="mt-3 inline-flex w-full items-center justify-center rounded-lg border border-[#0e7c86] bg-[#0e7c86] px-3 py-2 text-xs font-semibold text-white transition hover:border-[#0b6670] hover:bg-[#0b6670] disabled:cursor-not-allowed disabled:border-[#c5d3df] disabled:bg-[#e8eef3] disabled:text-[#7b8fa3]"
                          >
                            {isLaunching ? 'Launching...' : 'Login as Customer'}
                          </button>
                        </article>
                      </MotionReveal>
                    )
                  })}
                </div>

                <div className="overflow-x-auto rounded-xl border border-[#d7e4ee]">
                  <table className="min-w-full divide-y divide-[#d7e4ee]">
                    <thead className="bg-[#f4f8fb]">
                      <tr>
                        <th className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-[#123458] uppercase">Site ID</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-[#123458] uppercase">Site</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-[#123458] uppercase">Domain</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-[#123458] uppercase">Enabled</th>
                        <th className="px-4 py-3 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Users</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eef4f8] bg-white">
                      {filteredSitesResellerRows.map((site) => {
                        return (
                          <tr key={`sites-row-${site.site_id}`}>
                            <td className="px-4 py-3 text-sm text-[#4f6781]">{site.site_id}</td>
                            <td className="px-4 py-3 text-sm text-[#0b1b2b]">{site.customer_name}</td>
                            <td className="px-4 py-3 text-sm text-[#0b1b2b]">{site.domain || 'Not configured'}</td>
                            <td className="px-4 py-3 text-sm text-[#4f6781]">{site.enabled ? 'Yes' : 'No'}</td>
                            <td className="px-4 py-3 text-right text-sm text-[#4f6781]">{formatInteger(site.billing_user_count ?? 0)}</td>
                          </tr>
                        )
                      })}
                      {filteredSitesResellerRows.length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-4 py-8 text-center text-sm text-[#4f6781]">
                            No sites match the current filters.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {!loading && data?.scope === 'admin' && (
              <div className="mt-10 space-y-6">
                {filteredSitesAdminResellers.map((reseller) => (
                  <div key={`sites-admin-${reseller.reseller_db_id}`} className="rounded-xl border border-[#d7e4ee] bg-white p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-base font-semibold text-[#0b1b2b]">{reseller.reseller_name}</p>
                      <p className="text-sm text-[#4f6781]">{reseller.sites.length} sites</p>
                    </div>

                    <div className="mt-4 overflow-x-auto rounded-lg border border-[#e5eef5] bg-white">
                      <table className="min-w-full divide-y divide-[#e5eef5]">
                        <thead className="bg-[#f4f8fb]">
                          <tr>
                            <th className="px-3 py-2 text-left text-xs font-semibold tracking-wide text-[#123458] uppercase">Site ID</th>
                            <th className="px-3 py-2 text-left text-xs font-semibold tracking-wide text-[#123458] uppercase">Site</th>
                            <th className="px-3 py-2 text-left text-xs font-semibold tracking-wide text-[#123458] uppercase">Domain</th>
                            <th className="px-3 py-2 text-left text-xs font-semibold tracking-wide text-[#123458] uppercase">Enabled</th>
                            <th className="px-3 py-2 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Users</th>
                            <th className="px-3 py-2 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Access</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#eef4f8]">
                          {reseller.sites.map((site) => {
                            const canLaunch = Boolean(site.enabled && (HAS_LOGIN_BASE_OVERRIDE || site.domain))
                            const isLaunching = launchingSiteId === site.site_id
                            return (
                              <tr key={`sites-admin-row-${reseller.reseller_db_id}-${site.site_id}`}>
                                <td className="px-3 py-2 text-sm text-[#4f6781]">{site.site_id}</td>
                                <td className="px-3 py-2 text-sm text-[#0b1b2b]">{site.customer_name}</td>
                                <td className="px-3 py-2 text-sm text-[#0b1b2b]">{site.domain || 'Not configured'}</td>
                                <td className="px-3 py-2 text-sm text-[#4f6781]">{site.enabled ? 'Yes' : 'No'}</td>
                                <td className="px-3 py-2 text-right text-sm text-[#4f6781]">{formatInteger(site.billing_user_count ?? 0)}</td>
                                <td className="px-3 py-2 text-right">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void handleLoginAsCustomer(site)
                                    }}
                                    disabled={!canLaunch || isLaunching || launchingSiteId !== null}
                                    className="inline-flex items-center justify-center rounded-lg border border-[#0e7c86] bg-[#0e7c86] px-3 py-1.5 text-xs font-semibold text-white transition hover:border-[#0b6670] hover:bg-[#0b6670] disabled:cursor-not-allowed disabled:border-[#c5d3df] disabled:bg-[#e8eef3] disabled:text-[#7b8fa3]"
                                  >
                                    {isLaunching ? 'Launching...' : 'Login'}
                                  </button>
                                </td>
                              </tr>
                            )
                          })}
                          {reseller.sites.length === 0 && (
                            <tr>
                              <td colSpan={6} className="px-3 py-4 text-center text-sm text-[#4f6781]">
                                No sites for this reseller.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
                {filteredSitesAdminResellers.length === 0 && (
                  <div className="rounded-xl border border-[#d7e4ee] bg-white px-4 py-6 text-sm/6 text-[#4f6781]">
                    No sites match the current filters.
                  </div>
                )}
              </div>
            )}

            {!loading && !data && !errorMessage && (
              <div className="mt-10 rounded-xl border border-[#d7e4ee] bg-white px-4 py-6 text-sm/6 text-[#4f6781]">
                No site data available.
              </div>
            )}
          </div>
        )}

        {activeTab === 'pricing' && (
          <div className="w-full space-y-6">
            {/* Cost Estimator — primary content for resellers */}
            <div className="rounded-[var(--radius-card)] border border-[#d9ece6] bg-white/96 p-6 shadow-[0_24px_56px_rgb(18_52_88/10%)] sm:p-10">
              <h2 className="text-lg font-semibold text-[#0b1b2b]">Cost Estimator</h2>
              <p className="mt-1 text-sm text-[#4f6781]">
                Toggle features and adjust quantities to estimate monthly costs per site.
              </p>
              <div className="mt-5">
                <Suspense fallback={<div className="rounded-xl border border-[#d7e4ee] bg-white px-4 py-6 text-sm text-[#4f6781]">Loading calculator...</div>}>
                  <PricingCalculator />
                </Suspense>
              </div>
            </div>

            {/* Your Sites — site-level pricing breakdown */}
            {!loading && data?.scope === 'reseller' && (
              <div className="rounded-[var(--radius-card)] border border-[#d9ece6] bg-white/96 p-6 shadow-[0_24px_56px_rgb(18_52_88/10%)] sm:p-10">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-[#0b1b2b]">Your Sites</h2>
                    <p className="mt-1 text-sm text-[#4f6781]">
                      {filteredPricingResellerRows.length} site{filteredPricingResellerRows.length !== 1 ? 's' : ''} · Billing period: {data.period.start_date} to {data.period.end_date}
                    </p>
                  </div>
                </div>

                {filteredPricingResellerRows.length > 2 && (
                  <div className="mt-4 grid gap-3 rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] p-4 sm:grid-cols-2">
                    <label className="text-sm/6 font-semibold text-[#123458]">
                      Search
                      <input
                        type="text"
                        value={pricingSearchInput}
                        onChange={(event) => setPricingSearchInput(event.target.value)}
                        placeholder="Site name, domain, ID..."
                        className="mt-1 block w-full rounded-lg border border-[#d7e4ee] bg-white px-3 py-2 text-sm text-[#0b1b2b]"
                      />
                    </label>
                    <label className="text-sm/6 font-semibold text-[#123458]">
                      Status
                      <select
                        value={pricingStatusFilter}
                        onChange={(event) => setPricingStatusFilter(event.target.value as SiteStatusFilter)}
                        className="mt-1 block w-full rounded-lg border border-[#d7e4ee] bg-white px-3 py-2 text-sm text-[#0b1b2b]"
                      >
                        <option value="all">All statuses</option>
                        <option value="enabled">Enabled only</option>
                        <option value="disabled">Disabled only</option>
                      </select>
                    </label>
                  </div>
                )}

                {resellerBundleTotals && (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-xl border border-[#d7e4ee] bg-[#f4f8fb] px-4 py-3">
                      <p className="text-xs font-semibold tracking-wide text-[#123458] uppercase">Reporting</p>
                      <p className="mt-1 text-xl font-semibold text-[#015596]">{formatCurrency(resellerBundleTotals.domainBase)}</p>
                    </div>
                    <div className="rounded-xl border border-[#d7e4ee] bg-[#f4f8fb] px-4 py-3">
                      <p className="text-xs font-semibold tracking-wide text-[#123458] uppercase">Reporting + Recording</p>
                      <p className="mt-1 text-xl font-semibold text-[#015596]">{formatCurrency(resellerBundleTotals.domainPlusRecording)}</p>
                    </div>
                    <div className="rounded-xl border border-[#d9ece6] bg-[#f7fcfa] px-4 py-3">
                      <p className="text-xs font-semibold tracking-wide text-[#123458] uppercase">Full Suite (AI)</p>
                      <p className="mt-1 text-xl font-semibold text-[#0e7c86]">{formatCurrency(resellerBundleTotals.fullAiSuite)}</p>
                    </div>
                    <div className="rounded-xl border border-[#d9ece6] bg-[#f7fcfa] px-4 py-3">
                      <p className="text-xs font-semibold tracking-wide text-[#123458] uppercase">Current Usage</p>
                      <p className="mt-1 text-xl font-semibold text-[#0e7c86]">{formatCurrency(allPricingTotals.usageOnly)}</p>
                    </div>
                  </div>
                )}

                <div className="mt-4 overflow-x-auto rounded-xl border border-[#d7e4ee]">
                  <table className="min-w-full divide-y divide-[#d7e4ee]">
                    <thead className="bg-[#f4f8fb]">
                      <tr>
                        <th className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-[#123458] uppercase">Site</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-[#123458] uppercase">Domain</th>
                        <th className="px-4 py-3 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Users</th>
                        <th className="px-4 py-3 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Reporting</th>
                        <th className="px-4 py-3 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">+ Recording</th>
                        <th className="px-4 py-3 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Full Suite</th>
                        <th className="px-4 py-3 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Usage</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eef4f8] bg-white">
                      {filteredPricingResellerRows.map((site) => {
                        const bundlePricing = getSiteBundleTotals(site)
                        return (
                          <tr key={`pricing-${site.site_id}`}>
                            <td className="px-4 py-3 text-sm text-[#0b1b2b]">{site.customer_name}</td>
                            <td className="px-4 py-3 text-sm text-[#4f6781]">{site.domain || '-'}</td>
                            <td className="px-4 py-3 text-right text-sm text-[#4f6781]">{formatInteger(site.billing_user_count ?? 0)}</td>
                            <td className="px-4 py-3 text-right text-sm text-[#123458]">{formatCurrency(bundlePricing.domainBase)}</td>
                            <td className="px-4 py-3 text-right text-sm text-[#123458]">{formatCurrency(bundlePricing.domainPlusRecording)}</td>
                            <td className="px-4 py-3 text-right text-sm font-semibold text-[#0e7c86]">{formatCurrency(bundlePricing.fullAiSuite)}</td>
                            <td className="px-4 py-3 text-right text-sm font-semibold text-[#0e7c86]">{formatCurrency(getSiteEstimatedBilling(site))}</td>
                          </tr>
                        )
                      })}
                      {filteredPricingResellerRows.length === 0 && (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-sm text-[#4f6781]">
                            No sites match the current filters.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* What-if: Project add-on features */}
                <div className="mt-6">
                  <button
                    type="button"
                    onClick={() => setWhatIfOpen(!whatIfOpen)}
                    className="flex w-full items-center justify-between rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] px-5 py-3 text-left transition hover:bg-[#f0f5fa]"
                  >
                    <div>
                      <p className="text-sm font-semibold text-[#123458]">What if I add more features?</p>
                      <p className="text-xs text-[#4f6781]">Project costs for real-time, AI analytics, or redaction on top of your current plan</p>
                    </div>
                    <svg className={`h-5 w-5 shrink-0 text-[#4f6781] transition-transform ${whatIfOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" /></svg>
                  </button>

                  {whatIfOpen && (
                    <div className="mt-3 space-y-4 rounded-xl border border-[#d9ece6] bg-[#f7fcfa] p-5">
                      <div className="grid gap-3 sm:grid-cols-3">
                        <div className={`rounded-xl border p-4 transition-colors ${whatIfRealtime ? 'border-[#0e7c86]/30 bg-white' : 'border-[#d7e4ee] bg-white/60'}`}>
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className={`text-sm font-semibold ${whatIfRealtime ? 'text-[#0b1b2b]' : 'text-[#4f6781]'}`}>Real-Time</p>
                              <p className="mt-0.5 text-xs text-[#4f6781]">Live agent dashboards</p>
                              {existingFeatures.realtime.count > 0 && (
                                <p className="mt-1 text-xs font-medium text-[#0e7c86]">
                                  Active on {existingFeatures.realtime.count} site{existingFeatures.realtime.count !== 1 ? 's' : ''} ({existingFeatures.realtime.totalLicenses} agents)
                                </p>
                              )}
                            </div>
                            <button type="button" role="switch" aria-checked={whatIfRealtime} onClick={() => setWhatIfRealtime(!whatIfRealtime)}
                              className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors ${whatIfRealtime ? 'bg-[#0e7c86]' : 'bg-[#d7e4ee]'}`}>
                              <span className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${whatIfRealtime ? 'translate-x-5' : ''}`} />
                            </button>
                          </div>
                          {whatIfRealtime && (
                            <label className="mt-3 flex items-center gap-2 text-xs text-[#4f6781]">
                              Total agents
                              <input type="number" min="1" value={whatIfRealtimeAgents} onChange={e => setWhatIfRealtimeAgents(Number(e.target.value))}
                                className="w-16 rounded-md border border-[#d7e4ee] bg-white px-2 py-1 text-sm text-[#0b1b2b] outline-none focus:border-[#015596]" />
                              {existingFeatures.realtime.totalLicenses > 0 && (
                                <span className="text-[#0e7c86]">({existingFeatures.realtime.totalLicenses} existing)</span>
                              )}
                            </label>
                          )}
                        </div>

                        <div className={`rounded-xl border p-4 transition-colors ${whatIfAi ? 'border-[#0e7c86]/30 bg-white' : 'border-[#d7e4ee] bg-white/60'}`}>
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className={`text-sm font-semibold ${whatIfAi ? 'text-[#0b1b2b]' : 'text-[#4f6781]'}`}>AI / LLM</p>
                              <p className="mt-0.5 text-xs text-[#4f6781]">Sentiment &amp; agent insights</p>
                              {existingFeatures.ai.count > 0 && (
                                <p className="mt-1 text-xs font-medium text-[#0e7c86]">
                                  Active on {existingFeatures.ai.count} site{existingFeatures.ai.count !== 1 ? 's' : ''} ({existingFeatures.ai.totalLicenses} agents)
                                </p>
                              )}
                            </div>
                            <button type="button" role="switch" aria-checked={whatIfAi} onClick={() => setWhatIfAi(!whatIfAi)}
                              className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors ${whatIfAi ? 'bg-[#0e7c86]' : 'bg-[#d7e4ee]'}`}>
                              <span className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${whatIfAi ? 'translate-x-5' : ''}`} />
                            </button>
                          </div>
                          {whatIfAi && (
                            <label className="mt-3 flex items-center gap-2 text-xs text-[#4f6781]">
                              Total agents
                              <input type="number" min="1" value={whatIfAiAgents} onChange={e => setWhatIfAiAgents(Number(e.target.value))}
                                className="w-16 rounded-md border border-[#d7e4ee] bg-white px-2 py-1 text-sm text-[#0b1b2b] outline-none focus:border-[#015596]" />
                              {existingFeatures.ai.totalLicenses > 0 && (
                                <span className="text-[#0e7c86]">({existingFeatures.ai.totalLicenses} existing)</span>
                              )}
                            </label>
                          )}
                        </div>

                        <div className={`rounded-xl border p-4 transition-colors ${whatIfRedaction ? 'border-[#0e7c86]/30 bg-white' : 'border-[#d7e4ee] bg-white/60'}`}>
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className={`text-sm font-semibold ${whatIfRedaction ? 'text-[#0b1b2b]' : 'text-[#4f6781]'}`}>Redaction</p>
                              <p className="mt-0.5 text-xs text-[#4f6781]">Audio &amp; transcript PII</p>
                            </div>
                            <button type="button" role="switch" aria-checked={whatIfRedaction} onClick={() => setWhatIfRedaction(!whatIfRedaction)}
                              className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors ${whatIfRedaction ? 'bg-[#0e7c86]' : 'bg-[#d7e4ee]'}`}>
                              <span className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${whatIfRedaction ? 'translate-x-5' : ''}`} />
                            </button>
                          </div>
                          {whatIfRedaction && (
                            <label className="mt-3 flex items-center gap-2 text-xs text-[#4f6781]">
                              Hours / mo
                              <input type="number" min="0" value={whatIfRedactionHours} onChange={e => setWhatIfRedactionHours(Number(e.target.value))}
                                className="w-20 rounded-md border border-[#d7e4ee] bg-white px-2 py-1 text-sm text-[#0b1b2b] outline-none focus:border-[#015596]" />
                            </label>
                          )}
                        </div>
                      </div>

                      {whatIfAddonCost.items.length > 0 && (
                        <div className="space-y-3">
                          <div className="overflow-x-auto rounded-xl border border-[#d7e4ee]">
                            <table className="min-w-full divide-y divide-[#d7e4ee]">
                              <thead className="bg-[#f4f8fb]">
                                <tr>
                                  <th className="px-4 py-2 text-left text-xs font-semibold tracking-wide text-[#123458] uppercase">Feature</th>
                                  <th className="px-4 py-2 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Target</th>
                                  <th className="px-4 py-2 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Existing</th>
                                  <th className="px-4 py-2 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Net new</th>
                                  <th className="px-4 py-2 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Rate</th>
                                  <th className="px-4 py-2 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Added cost</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#eef4f8] bg-white">
                                {whatIfAddonCost.items.map(item => {
                                  const netNew = Math.max(0, item.qty - item.existing)
                                  return (
                                    <tr key={item.label}>
                                      <td className="px-4 py-2 text-sm text-[#0b1b2b]">{item.label}</td>
                                      <td className="px-4 py-2 text-right text-sm tabular-nums text-[#4f6781]">{item.qty} {item.unit}</td>
                                      <td className="px-4 py-2 text-right text-sm tabular-nums text-[#0e7c86]">{item.existing > 0 ? `${item.existing} ${item.unit}` : '-'}</td>
                                      <td className="px-4 py-2 text-right text-sm tabular-nums font-medium text-[#0b1b2b]">{netNew} {item.unit}</td>
                                      <td className="px-4 py-2 text-right text-sm tabular-nums text-[#4f6781]">{formatCurrency(item.rate)}</td>
                                      <td className="px-4 py-2 text-right text-sm tabular-nums font-semibold text-[#0b1b2b]">{item.total > 0 ? `+${formatCurrency(item.total)}` : formatCurrency(0)}</td>
                                    </tr>
                                  )
                                })}
                              </tbody>
                              <tfoot>
                                <tr className="bg-[#f4f8fb]">
                                  <td colSpan={5} className="px-4 py-2 text-right text-sm font-semibold text-[#123458]">Additional monthly cost</td>
                                  <td className="px-4 py-2 text-right text-lg tabular-nums font-bold text-[#0e7c86]">+{formatCurrency(whatIfAddonCost.total)}</td>
                                </tr>
                              </tfoot>
                            </table>
                          </div>

                          <div className="grid gap-3 sm:grid-cols-3">
                            <div className="rounded-xl border border-[#d7e4ee] bg-white px-4 py-3">
                              <p className="text-xs font-semibold tracking-wide text-[#123458] uppercase">Current monthly</p>
                              <p className="mt-1 text-xl font-semibold text-[#015596]">{formatCurrency(resellerBundleTotals?.fullAiSuite ?? 0)}</p>
                            </div>
                            <div className="rounded-xl border border-[#ff9f01]/30 bg-[#fff7eb] px-4 py-3">
                              <p className="text-xs font-semibold tracking-wide text-[#123458] uppercase">New add-ons</p>
                              <p className="mt-1 text-xl font-semibold text-[#ff9f01]">+{formatCurrency(whatIfAddonCost.total)}</p>
                              {whatIfAddonCost.total === 0 && whatIfAddonCost.items.length > 0 && (
                                <p className="mt-0.5 text-xs text-[#4f6781]">Already covered by existing licenses</p>
                              )}
                            </div>
                            <div className="rounded-xl border border-[#d9ece6] bg-[#f7fcfa] px-4 py-3">
                              <p className="text-xs font-semibold tracking-wide text-[#123458] uppercase">Projected monthly</p>
                              <p className="mt-1 text-xl font-semibold text-[#0e7c86]">{formatCurrency((resellerBundleTotals?.fullAiSuite ?? 0) + whatIfAddonCost.total)}</p>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Admin view — full breakdown by reseller */}
            {!loading && data?.scope === 'admin' && (
              <div className="rounded-[var(--radius-card)] border border-[#d9ece6] bg-white/96 p-6 shadow-[0_24px_56px_rgb(18_52_88/10%)] sm:p-10">
                <h2 className="text-lg font-semibold text-[#0b1b2b]">All Reseller Pricing</h2>
                {data && (
                  <p className="mt-1 text-sm text-[#4f6781]">
                    Billing period: {data.period.start_date} to {data.period.end_date}
                  </p>
                )}

                <div className="mt-4 grid gap-3 rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] p-4 sm:grid-cols-2 lg:grid-cols-3">
                  <label className="text-sm/6 font-semibold text-[#123458]">
                    Search site
                    <input
                      type="text"
                      value={pricingSearchInput}
                      onChange={(event) => setPricingSearchInput(event.target.value)}
                      placeholder="Site ID, customer, display, domain"
                      className="mt-1 block w-full rounded-lg border border-[#d7e4ee] bg-white px-3 py-2 text-sm text-[#0b1b2b]"
                    />
                  </label>
                  <label className="text-sm/6 font-semibold text-[#123458]">
                    Status
                    <select
                      value={pricingStatusFilter}
                      onChange={(event) => setPricingStatusFilter(event.target.value as SiteStatusFilter)}
                      className="mt-1 block w-full rounded-lg border border-[#d7e4ee] bg-white px-3 py-2 text-sm text-[#0b1b2b]"
                    >
                      <option value="all">All statuses</option>
                      <option value="enabled">Enabled only</option>
                      <option value="disabled">Disabled only</option>
                    </select>
                  </label>
                  <label className="text-sm/6 font-semibold text-[#123458]">
                    Reseller
                    <select
                      value={pricingResellerFilter}
                      onChange={(event) => setPricingResellerFilter(event.target.value)}
                      className="mt-1 block w-full rounded-lg border border-[#d7e4ee] bg-white px-3 py-2 text-sm text-[#0b1b2b]"
                    >
                      <option value="all">All resellers</option>
                      {adminResellerOptions.map((r) => (
                        <option key={`pricing-filter-${r.id}`} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {errorMessage && (
                  <div className="mt-4 max-w-xl rounded-xl border border-[#ff9f01]/35 bg-[#fff7eb] px-4 py-3 text-sm/6 text-[#123458]">
                    {errorMessage}
                  </div>
                )}

                {totals && (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-xl border border-[#d7e4ee] bg-[#f4f8fb] px-4 py-3">
                      <p className="text-xs font-semibold tracking-wide text-[#123458] uppercase">Grand Total Reporting</p>
                      <p className="mt-1 text-xl font-semibold text-[#015596]">{formatCurrency(allBundleTotals.domainBase)}</p>
                    </div>
                    <div className="rounded-xl border border-[#d7e4ee] bg-[#f4f8fb] px-4 py-3">
                      <p className="text-xs font-semibold tracking-wide text-[#123458] uppercase">Grand Total + Recording</p>
                      <p className="mt-1 text-xl font-semibold text-[#015596]">{formatCurrency(allBundleTotals.domainPlusRecording)}</p>
                    </div>
                    <div className="rounded-xl border border-[#d9ece6] bg-[#f7fcfa] px-4 py-3">
                      <p className="text-xs font-semibold tracking-wide text-[#123458] uppercase">Grand Total Full Suite</p>
                      <p className="mt-1 text-xl font-semibold text-[#0e7c86]">{formatCurrency(allBundleTotals.fullAiSuite)}</p>
                    </div>
                    <div className="rounded-xl border border-[#d9ece6] bg-[#f7fcfa] px-4 py-3">
                      <p className="text-xs font-semibold tracking-wide text-[#123458] uppercase">Grand Total Usage</p>
                      <p className="mt-1 text-xl font-semibold text-[#0e7c86]">{formatCurrency(allPricingTotals.usageOnly)}</p>
                    </div>
                  </div>
                )}

                <div className="mt-6 space-y-6">
                  {filteredPricingAdminResellers.length === 0 && (
                    <div className="rounded-xl border border-[#d7e4ee] bg-white px-4 py-6 text-sm/6 text-[#4f6781]">
                      No sites match the current filters.
                    </div>
                  )}
                  {filteredPricingAdminResellers.map((reseller) => {
                    const resellerBundleTotals = summarizeSitePricing(reseller.sites)
                    return (
                      <div key={`pricing-admin-${reseller.reseller_db_id}`} className="rounded-xl border border-[#d7e4ee] bg-white p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-base font-semibold text-[#0b1b2b]">{reseller.reseller_name}</p>
                          <p className="text-sm text-[#4f6781]">{reseller.sites.length} sites</p>
                        </div>

                        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                          <div className="rounded-lg border border-[#e5eef5] bg-[#fbfdff] px-3 py-2">
                            <p className="text-xs font-semibold tracking-wide text-[#123458] uppercase">Reporting</p>
                            <p className="text-sm font-semibold text-[#015596]">{formatCurrency(resellerBundleTotals.domainBase)}</p>
                          </div>
                          <div className="rounded-lg border border-[#e5eef5] bg-[#fbfdff] px-3 py-2">
                            <p className="text-xs font-semibold tracking-wide text-[#123458] uppercase">+ Recording</p>
                            <p className="text-sm font-semibold text-[#015596]">{formatCurrency(resellerBundleTotals.domainPlusRecording)}</p>
                          </div>
                          <div className="rounded-lg border border-[#d9ece6] bg-[#f7fcfa] px-3 py-2">
                            <p className="text-xs font-semibold tracking-wide text-[#123458] uppercase">Full Suite</p>
                            <p className="text-sm font-semibold text-[#0e7c86]">{formatCurrency(resellerBundleTotals.fullAiSuite)}</p>
                          </div>
                          <div className="rounded-lg border border-[#d9ece6] bg-[#f7fcfa] px-3 py-2">
                            <p className="text-xs font-semibold tracking-wide text-[#123458] uppercase">Usage</p>
                            <p className="text-sm font-semibold text-[#0e7c86]">{formatCurrency(resellerBundleTotals.usageOnly)}</p>
                          </div>
                        </div>

                        <div className="mt-4 overflow-x-auto rounded-lg border border-[#e5eef5] bg-white">
                          <table className="min-w-full divide-y divide-[#e5eef5]">
                            <thead className="bg-[#f4f8fb]">
                              <tr>
                                <th className="px-3 py-2 text-left text-xs font-semibold tracking-wide text-[#123458] uppercase">Site</th>
                                <th className="px-3 py-2 text-left text-xs font-semibold tracking-wide text-[#123458] uppercase">Domain</th>
                                <th className="px-3 py-2 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Users</th>
                                <th className="px-3 py-2 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Reporting</th>
                                <th className="px-3 py-2 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">+ Rec</th>
                                <th className="px-3 py-2 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Full Suite</th>
                                <th className="px-3 py-2 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Usage</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#eef4f8]">
                              {reseller.sites.map((site) => {
                                const bundlePricing = getSiteBundleTotals(site)
                                return (
                                  <tr key={`pricing-admin-${reseller.reseller_db_id}-${site.site_id}`}>
                                    <td className="px-3 py-2 text-sm text-[#0b1b2b]">{site.customer_name}</td>
                                    <td className="px-3 py-2 text-sm text-[#4f6781]">{site.domain || '-'}</td>
                                    <td className="px-3 py-2 text-right text-sm text-[#4f6781]">{formatInteger(site.billing_user_count ?? 0)}</td>
                                    <td className="px-3 py-2 text-right text-sm text-[#123458]">{formatCurrency(bundlePricing.domainBase)}</td>
                                    <td className="px-3 py-2 text-right text-sm text-[#123458]">{formatCurrency(bundlePricing.domainPlusRecording)}</td>
                                    <td className="px-3 py-2 text-right text-sm font-semibold text-[#0e7c86]">{formatCurrency(bundlePricing.fullAiSuite)}</td>
                                    <td className="px-3 py-2 text-right text-sm font-semibold text-[#0e7c86]">{formatCurrency(getSiteEstimatedBilling(site))}</td>
                                  </tr>
                                )
                              })}
                              {reseller.sites.length === 0 && (
                                <tr>
                                  <td colSpan={7} className="px-3 py-4 text-center text-sm text-[#4f6781]">
                                    No sites for this reseller.
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {loading && (
              <div className="rounded-[var(--radius-card)] border border-[#d9ece6] bg-white/96 p-6 shadow-[0_24px_56px_rgb(18_52_88/10%)] sm:p-10">
                <div className="rounded-xl border border-[#d7e4ee] bg-white px-4 py-6 text-sm/6 text-[#4f6781]">Loading pricing data...</div>
              </div>
            )}

            {/* Pricing PDFs */}
            <div className="rounded-[var(--radius-card)] border border-[#d9ece6] bg-white/96 p-6 shadow-[0_24px_56px_rgb(18_52_88/10%)] sm:p-10">
              <h2 className="text-lg font-semibold text-[#0b1b2b]">Reference Documents</h2>
              <p className="mt-1 text-sm text-[#4f6781]">
                View or download the full pricing sheets.
              </p>

              <div className="mt-5 space-y-6">
                {PRICING_PDF_DOCUMENTS.map((document) => (
                  <article key={document.filePath} className="rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="text-base font-semibold text-[#123458]">{document.title}</h3>
                        <p className="mt-1 text-sm/6 text-[#4f6781]">{document.summary}</p>
                      </div>
                      <a
                        href={document.filePath}
                        download={document.fileName}
                        className="inline-flex items-center justify-center rounded-full border border-[#0e7c86] bg-[#0e7c86] px-5 py-2 text-sm font-semibold text-white transition hover:border-[#0b6670] hover:bg-[#0b6670]"
                      >
                        Download PDF
                      </a>
                    </div>

                    <div className="mt-4 overflow-hidden rounded-lg border border-[#d7e4ee] bg-white">
                      <iframe src={`${document.filePath}#view=FitH`} title={document.title} className="h-[26rem] w-full" />
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'training' && (
          <div className="w-full rounded-[var(--radius-card)] border border-[#d9ece6] bg-white/96 p-6 shadow-[0_24px_56px_rgb(18_52_88/10%)] sm:p-10">
            <div className="mx-auto flex max-w-5xl flex-col gap-4">
              <h1 className="text-4xl font-semibold tracking-tight text-balance text-[#015596] sm:text-5xl">Training Hub</h1>
              <p className="text-lg/8 text-[#4f6781]">
                Quick access to reseller onboarding videos and documentation.
              </p>
            </div>

            <MotionReveal className="mt-8 grid gap-4 md:grid-cols-3" y={14} amount={0.15}>
              <Link
                href="/docs"
                className="rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] px-4 py-3 text-sm font-semibold text-[#123458] transition hover:border-[#0e7c86] hover:bg-white"
              >
                Open Documentation
              </Link>
              <Link
                href="/dashboard?tab=sites"
                className="rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] px-4 py-3 text-sm font-semibold text-[#123458] transition hover:border-[#0e7c86] hover:bg-white"
              >
                Open Customer Sites
              </Link>
              <Link
                href="/dashboard?tab=pricing"
                className="rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] px-4 py-3 text-sm font-semibold text-[#123458] transition hover:border-[#0e7c86] hover:bg-white"
              >
                Open Pricing Calculator
              </Link>
            </MotionReveal>

            <div className="mt-8 rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] p-5">
              <h2 className="text-xl font-semibold text-[#123458]">Training Videos</h2>
              <p className="mt-2 text-sm/6 text-[#4f6781]">
                Configure `NEXT_PUBLIC_TRAINING_VIDEO_1_ID` to `_3_ID` to embed your YouTube training videos.
              </p>

              {TRAINING_VIDEO_IDS.length === 0 && (
                <div className="mt-4 rounded-lg border border-[#d7e4ee] bg-white px-4 py-3 text-sm text-[#4f6781]">
                  No videos configured yet. Add YouTube IDs in `.env.local` and restart `npm run dev`.
                </div>
              )}

              {TRAINING_VIDEO_IDS.length > 0 && (
                <div className="mt-4 grid gap-4 lg:grid-cols-2">
                  {TRAINING_VIDEO_IDS.map((videoId, index) => (
                    <MotionReveal key={videoId} delay={(index % 4) * 0.06} y={12} amount={0.2}>
                      <div className="overflow-hidden rounded-lg border border-[#d7e4ee] bg-white">
                        <iframe
                          src={`https://www.youtube.com/embed/${videoId}`}
                          title={`Training video ${index + 1}`}
                          className="h-64 w-full"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                        />
                      </div>
                    </MotionReveal>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'billing' && (
          <div className="w-full rounded-[var(--radius-card)] border border-[#d9ece6] bg-white/96 p-6 shadow-[0_24px_56px_rgb(18_52_88/10%)] sm:p-10">
            <Suspense fallback={<div className="flex items-center justify-center py-20 text-sm text-[#4f6781]">Loading billing...</div>}>
              <BillingTab />
            </Suspense>
          </div>
        )}

        {activeTab === 'admin-invoices' && data?.scope === 'admin' && (
          <div className="w-full rounded-[var(--radius-card)] border border-[#d9ece6] bg-white/96 p-6 shadow-[0_24px_56px_rgb(18_52_88/10%)] sm:p-10">
            <Suspense fallback={<div className="flex items-center justify-center py-20 text-sm text-[#4f6781]">Loading invoices...</div>}>
              <AdminInvoicesTab />
            </Suspense>
          </div>
        )}

        {activeTab === 'admin-pricing' && data?.scope === 'admin' && (
          <div className="w-full rounded-[var(--radius-card)] border border-[#d9ece6] bg-white/96 p-6 shadow-[0_24px_56px_rgb(18_52_88/10%)] sm:p-10">
            <Suspense fallback={<div className="flex items-center justify-center py-20 text-sm text-[#4f6781]">Loading pricing config...</div>}>
              <AdminPricingTab />
            </Suspense>
          </div>
        )}

        {activeTab === 'admin-resellers' && data?.scope === 'admin' && (
          <div className="w-full rounded-[var(--radius-card)] border border-[#d9ece6] bg-white/96 p-6 shadow-[0_24px_56px_rgb(18_52_88/10%)] sm:p-10">
            <Suspense fallback={<div className="flex items-center justify-center py-20 text-sm text-[#4f6781]">Loading resellers...</div>}>
              <AdminResellersTab />
            </Suspense>
          </div>
        )}
      </Container>
    </section>
  )
}
