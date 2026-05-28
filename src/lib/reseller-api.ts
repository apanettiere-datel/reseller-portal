import { getApiUrl } from './public-api'

const JSON_HEADERS = { 'Content-Type': 'application/json' }
const FETCH_OPTS: RequestInit = { credentials: 'include' }

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(getApiUrl(path), { ...FETCH_OPTS, ...init })
  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    const message = payload?.error || `Request failed (${response.status})`
    throw new Error(message)
  }
  return payload as T
}

// ── Auth ────────────────────────────────────────────────────

export type AuthMeResponse = {
  role: string
  email: string
  name: string | null
  reseller_id: string | null
}

export function fetchAuthMe() {
  return apiFetch<AuthMeResponse>('/api/auth/me')
}

export function postLogout() {
  return apiFetch<{ ok: true }>('/api/auth/logout', { method: 'POST' })
}

// ── Site Search ─────────────────────────────────────────────

export type SiteSearchResult = {
  site_id: number
  customer_name: string
  display_name: string
  domain: string | null
  enabled: boolean
  reseller_id: string
}

export function searchSites(query: string) {
  return apiFetch<{ results: SiteSearchResult[] }>(`/api/sites/search?q=${encodeURIComponent(query)}`)
}

// ── Pricing Rate Card ───────────────────────────────────────

export type RateCardProduct = {
  id: number
  product_code: string
  description: string
  category: string
  unit_type: string
  min_users: number | null
  max_users: number | null
  min_qty: number | null
  partner_price: number
  list_price: number
  intro_price: number | null
  intro_months: number | null
}

export function fetchRateCard() {
  return apiFetch<{ products: RateCardProduct[] }>('/api/pricing/rate-card')
}

export function updateRateCardProduct(productId: number, data: Partial<Pick<RateCardProduct, 'partner_price' | 'list_price' | 'intro_price' | 'intro_months' | 'min_qty' | 'description'>>) {
  return apiFetch<{ ok: true; product: RateCardProduct }>(`/api/pricing/rate-card/${productId}`, {
    method: 'PUT',
    headers: JSON_HEADERS,
    body: JSON.stringify(data),
  })
}

// ── Pricing Overrides ───────────────────────────────────────

export type PricingOverride = {
  id: number
  reseller_id: number
  site_id: number | null
  product_code: string
  override_price: number
  effective_start: string | null
  effective_end: string | null
  default_price: number | null
  note: string | null
}

export function fetchOverrides(resellerId: number, siteId?: number) {
  let url = `/api/pricing/overrides?reseller_id=${resellerId}`
  if (siteId) url += `&site_id=${siteId}`
  return apiFetch<{ reseller_id: string; site_id: number | null; overrides: PricingOverride[] }>(url)
}

export function createOverride(data: { reseller_id: number; site_id?: number | null; product_code: string; override_price: number; effective_start?: string | null; effective_end?: string | null; note?: string }) {
  return apiFetch<{ ok: true; override: PricingOverride }>('/api/pricing/overrides', {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify(data),
  })
}

export function deleteOverride(overrideId: number) {
  return apiFetch<{ ok: true }>(`/api/pricing/overrides/${overrideId}`, { method: 'DELETE' })
}

// ── Resellers ──────────────────────────────────────────────

export type ResellerListItem = {
  id: number
  name: string
  reseller_id?: string
  accounting_email?: string | null
  billing_cycle_day?: number
  is_premier_partner?: boolean
}

export function fetchResellers() {
  return apiFetch<{ resellers: ResellerListItem[] }>('/api/resellers')
}

// ── Invoices ────────────────────────────────────────────────

export type InvoiceLineItem = {
  id: number
  site_id: number | null
  site_label: string | null
  product_code: string
  description: string
  qty: number
  unit_price: number
  total_price: number
  is_auto: boolean
  is_custom: boolean
  charge_type: string
  charge_period_start: string | null
  charge_period_end: string | null
}

export type Invoice = {
  id: number
  invoice_number: string | null
  reseller_name: string | null
  reseller_db_id: number
  billing_period_start: string | null
  billing_period_end: string | null
  status: 'draft' | 'finalized' | 'paid'
  total: number
  notes: string | null
  created_at: string | null
  finalized_at: string | null
  paid_at: string | null
  line_items?: InvoiceLineItem[]
}

export function fetchInvoices(params?: { reseller_id?: number; status?: string; billing_month?: string }) {
  const query = new URLSearchParams()
  if (params?.reseller_id) query.set('reseller_id', String(params.reseller_id))
  if (params?.status) query.set('status', params.status)
  if (params?.billing_month) query.set('billing_month', params.billing_month)
  const qs = query.toString()
  return apiFetch<{ invoices: Invoice[] }>(`/api/invoices${qs ? '?' + qs : ''}`)
}

export function fetchInvoiceDetail(invoiceId: number) {
  return apiFetch<Invoice>(`/api/invoices/${invoiceId}`)
}

export function createBlankInvoice(resellerId: number, billingMonth: string, notes?: string) {
  return apiFetch<{ ok: true; invoice: Invoice }>('/api/invoices/create', {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ reseller_id: resellerId, billing_month: billingMonth, notes: notes || undefined }),
  })
}

export function generateInvoice(resellerId: number, billingMonth: string) {
  return apiFetch<{ ok: true; invoice: Invoice }>('/api/invoices/generate', {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ reseller_id: resellerId, billing_month: billingMonth }),
  })
}

export function deleteInvoice(invoiceId: number) {
  return apiFetch<{ ok: true }>(`/api/invoices/${invoiceId}`, { method: 'DELETE' })
}

export function updateInvoice(invoiceId: number, data: { notes?: string }) {
  return apiFetch<{ ok: true; invoice: Invoice }>(`/api/invoices/${invoiceId}`, {
    method: 'PUT',
    headers: JSON_HEADERS,
    body: JSON.stringify(data),
  })
}

export function addLineItem(invoiceId: number, data: { site_id?: number | null; site_label?: string; product_code?: string; description: string; qty: number; unit_price: number }) {
  return apiFetch<{ ok: true; line_item: InvoiceLineItem }>(`/api/invoices/${invoiceId}/line-items`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify(data),
  })
}

export function updateLineItem(invoiceId: number, itemId: number, data: { qty?: number; unit_price?: number; description?: string }) {
  return apiFetch<{ ok: true; line_item: InvoiceLineItem }>(`/api/invoices/${invoiceId}/line-items/${itemId}`, {
    method: 'PUT',
    headers: JSON_HEADERS,
    body: JSON.stringify(data),
  })
}

export function deleteLineItem(invoiceId: number, itemId: number) {
  return apiFetch<{ ok: true }>(`/api/invoices/${invoiceId}/line-items/${itemId}`, { method: 'DELETE' })
}

export function finalizeInvoice(invoiceId: number) {
  return apiFetch<{ ok: true; invoice: Invoice }>(`/api/invoices/${invoiceId}/finalize`, { method: 'POST' })
}

export function markInvoicePaid(invoiceId: number, paidAt?: string) {
  return apiFetch<{ ok: true; invoice: Invoice }>(`/api/invoices/${invoiceId}/mark-paid`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify(paidAt ? { paid_at: paidAt } : {}),
  })
}

// ── Invoice Email ──────────────────────────────────────────

export function sendInvoiceEmail(invoiceId: number) {
  return apiFetch<{ ok: true; sent_to: string }>(`/api/invoices/${invoiceId}/send-email`, { method: 'POST' })
}

// ── Site Billing Config ────────────────────────────────────

export type SiteBillingConfig = {
  id: number
  product_code: string
  billing_interval: 'monthly' | 'quarterly' | 'annual'
  interval_start_month: number
}

export function fetchSiteBillingConfig(siteId: number) {
  return apiFetch<{ site_id: number; configs: SiteBillingConfig[] }>(`/api/sites/${siteId}/billing-config`)
}

export function upsertSiteBillingConfig(siteId: number, data: { product_code: string; billing_interval: string; interval_start_month?: number }) {
  return apiFetch<{ ok: true; config: SiteBillingConfig }>(`/api/sites/${siteId}/billing-config`, {
    method: 'PUT',
    headers: JSON_HEADERS,
    body: JSON.stringify(data),
  })
}

// ── Reseller Settings ──────────────────────────────────────

export type ResellerSettings = {
  reseller_id: string
  display_name: string | null
  accounting_email: string | null
  billing_cycle_day: number
  is_premier_partner?: boolean
  billing_address_street?: string | null
  billing_address_city?: string | null
  billing_address_state?: string | null
  billing_address_zip?: string | null
}

export function fetchResellerSettings(resellerDbId: number) {
  return apiFetch<ResellerSettings>(`/api/resellers/${resellerDbId}/settings`)
}

export function updateResellerSettings(resellerDbId: number, data: Partial<Pick<ResellerSettings, 'display_name' | 'accounting_email' | 'billing_cycle_day' | 'is_premier_partner' | 'billing_address_street' | 'billing_address_city' | 'billing_address_state' | 'billing_address_zip'>>) {
  return apiFetch<{ ok: true } & ResellerSettings>(`/api/resellers/${resellerDbId}/settings`, {
    method: 'PUT',
    headers: JSON_HEADERS,
    body: JSON.stringify(data),
  })
}

export function fetchOwnResellerSettings() {
  return apiFetch<ResellerSettings>('/api/reseller/settings')
}

export function updateOwnResellerSettings(data: { accounting_email?: string | null }) {
  return apiFetch<{ ok: true; accounting_email: string | null }>('/api/reseller/settings', {
    method: 'PUT',
    headers: JSON_HEADERS,
    body: JSON.stringify(data),
  })
}

// ── Auto-Draft & Upcoming ──────────────────────────────────

export function autoDraftInvoices() {
  return apiFetch<{ ok: true; created: number; skipped: number }>('/api/invoices/auto-draft', { method: 'POST' })
}

export type UpcomingPeriod = {
  period: string
  start: string
  end: string
  status: string | null
  invoice_id: number | null
}

export type UpcomingReseller = {
  reseller_id: string
  reseller_db_id: number
  reseller_name: string
  billing_cycle_day: number
  periods: UpcomingPeriod[]
}

export function fetchUpcoming() {
  return apiFetch<{ upcoming: UpcomingReseller[] }>('/api/invoices/upcoming')
}

// ── Usage Activity ────────────────────────────────────────────

export type UsageDailySummary = {
  id: number
  site_id: number
  site_name: string
  activity_date: string
  total_calls: number
  inbound_calls: number
  outbound_calls: number
  internal_calls: number
  external_calls: number
  total_call_minutes: number
  recording_count: number
  recording_minutes: number
  transcription_count: number
  transcription_minutes: number
}

export type RecordingStorageInfo = {
  site_id: number
  site_name: string
  recording_start_date: string | null
  retention_days: number | null
  cumulative_recording_hours: number
  cumulative_last_updated: string | null
}

export function fetchUsageActivity(params?: { reseller_id?: number; from_date?: string; to_date?: string; view?: 'daily' | 'weekly' }) {
  const query = new URLSearchParams()
  if (params?.reseller_id) query.set('reseller_id', String(params.reseller_id))
  if (params?.from_date) query.set('from_date', params.from_date)
  if (params?.to_date) query.set('to_date', params.to_date)
  if (params?.view) query.set('view', params.view)
  const qs = query.toString()
  return apiFetch<{ usage: UsageDailySummary[] }>(`/api/usage/activity${qs ? '?' + qs : ''}`)
}

export function fetchRecordingStorage(resellerId?: number) {
  const qs = resellerId ? `?reseller_id=${resellerId}` : ''
  return apiFetch<{ sites: RecordingStorageInfo[] }>(`/api/usage/recording-storage${qs}`)
}

// ── Usage Email Config ────────────────────────────────────────

export type UsageEmailConfig = {
  id: number
  reseller_id: number
  recipient_email: string
  frequency: string
  send_time_utc: string
  enabled: boolean
  last_sent_at: string | null
}

export function fetchUsageEmailConfig(resellerId?: number) {
  const qs = resellerId ? `?reseller_id=${resellerId}` : ''
  return apiFetch<{ configs: UsageEmailConfig[] }>(`/api/usage/email-config${qs}`)
}

export function upsertUsageEmailConfig(data: { reseller_id?: number; recipient_email: string; frequency: string; enabled: boolean }) {
  return apiFetch<{ ok: true; config: UsageEmailConfig }>('/api/usage/email-config', {
    method: 'PUT',
    headers: JSON_HEADERS,
    body: JSON.stringify(data),
  })
}
