'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/elements/button'
import {
  fetchRateCard,
  fetchOverrides,
  createOverride,
  deleteOverride,
  fetchInvoices,
  generateInvoice,
  fetchResellerSettings,
  updateResellerSettings,
  type RateCardProduct,
  type PricingOverride,
  type Invoice,
  type ResellerSettings,
} from '@/lib/reseller-api'
import { getApiUrl } from '@/lib/public-api'

type StorageInfo = {
  total_duration_hours: number
  total_duration_seconds: number
  total_recordings: number
}

type RecordingInfo = {
  recording_hours: number
  recording_seconds: number
}

type SiteInfo = {
  site_id: number
  customer_name: string
  display_name: string
  domain: string | null
  enabled: boolean
  billing_user_count?: number
  transcription_hours: number
  transcription_seconds: number
  period_recording: RecordingInfo
  current_storage: StorageInfo
}

type ResellerInfo = {
  reseller_id: string
  reseller_name: string
  reseller_db_id: number
  is_premier_partner?: boolean
  sites: SiteInfo[]
}

type AdminUsagePayload = {
  scope: 'admin'
  period: { billing_month: string; start_date: string; end_date: string }
  grand_total: {
    transcription_hours: number
    current_storage: StorageInfo
    period_recording: RecordingInfo
  }
  resellers: ResellerInfo[]
}

function fmt(n: number) {
  return '$' + n.toFixed(2)
}

function fmtHrs(n: number) {
  return n.toFixed(1)
}

function lookupTranscriptionRate(products: RateCardProduct[]): number {
  const p = products.find(r => r.product_code === 'HTRANS')
  return p?.partner_price ?? 0.23
}

function estimateBilling(site: SiteInfo, txRate: number): number {
  return site.transcription_hours * txRate
}

export function AdminResellersTab() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [resellers, setResellers] = useState<ResellerInfo[]>([])
  const [period, setPeriod] = useState<AdminUsagePayload['period'] | null>(null)
  const [rateCard, setRateCard] = useState<RateCardProduct[]>([])
  const [selectedReseller, setSelectedReseller] = useState<ResellerInfo | null>(null)
  const [overrides, setOverrides] = useState<PricingOverride[]>([])
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [overrideForm, setOverrideForm] = useState({ product_code: '', override_price: '', note: '' })
  const [showOverrideForm, setShowOverrideForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [settings, setSettings] = useState<ResellerSettings | null>(null)
  const [settingsForm, setSettingsForm] = useState({ display_name: '', accounting_email: '', billing_cycle_day: '1', is_premier_partner: false, billing_address_street: '', billing_address_city: '', billing_address_state: '', billing_address_zip: '' })
  const [settingsSaving, setSettingsSaving] = useState(false)
  const [showSettings, setShowSettings] = useState(false)

  const txRate = useMemo(() => lookupTranscriptionRate(rateCard), [rateCard])

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [usageRes, rcRes] = await Promise.all([
        fetch(getApiUrl('/api/accounting/hours?billing_month=' + new Date().toISOString().slice(0, 7)), { credentials: 'include' }).then(r => r.json()),
        fetchRateCard(),
      ])
      if (usageRes.scope === 'admin') {
        setResellers(usageRes.resellers)
        setPeriod(usageRes.period)
      }
      setRateCard(rcRes.products)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load data')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { loadData() }, [loadData])

  const loadResellerDetail = useCallback(async (r: ResellerInfo) => {
    setSelectedReseller(r)
    setShowSettings(false)
    try {
      const [ovRes, invRes, sRes] = await Promise.all([
        fetchOverrides(r.reseller_db_id),
        fetchInvoices({ reseller_id: r.reseller_db_id }),
        fetchResellerSettings(r.reseller_db_id),
      ])
      setOverrides(ovRes.overrides)
      setInvoices(invRes.invoices)
      setSettings(sRes)
      setSettingsForm({
        display_name: sRes.display_name || '',
        accounting_email: sRes.accounting_email || '',
        billing_cycle_day: String(sRes.billing_cycle_day || 1),
        is_premier_partner: Boolean(sRes.is_premier_partner),
        billing_address_street: sRes.billing_address_street || '',
        billing_address_city: sRes.billing_address_city || '',
        billing_address_state: sRes.billing_address_state || '',
        billing_address_zip: sRes.billing_address_zip || '',
      })
    } catch {
      setOverrides([])
      setInvoices([])
      setSettings(null)
    }
  }, [])

  async function handleAddOverride() {
    if (!selectedReseller || !overrideForm.product_code || !overrideForm.override_price) return
    setSaving(true)
    try {
      await createOverride({
        reseller_id: selectedReseller.reseller_db_id,
        product_code: overrideForm.product_code,
        override_price: Number(overrideForm.override_price),
        note: overrideForm.note || undefined,
      })
      const ovRes = await fetchOverrides(selectedReseller.reseller_db_id)
      setOverrides(ovRes.overrides)
      setOverrideForm({ product_code: '', override_price: '', note: '' })
      setShowOverrideForm(false)
    } catch {
    } finally {
      setSaving(false)
    }
  }

  async function handleDeleteOverride(id: number) {
    if (!selectedReseller) return
    await deleteOverride(id)
    const ovRes = await fetchOverrides(selectedReseller.reseller_db_id)
    setOverrides(ovRes.overrides)
  }

  async function handleSaveSettings() {
    if (!selectedReseller) return
    setSettingsSaving(true)
    try {
      const res = await updateResellerSettings(selectedReseller.reseller_db_id, {
        display_name: settingsForm.display_name.trim() || null,
        accounting_email: settingsForm.accounting_email.trim() || null,
        billing_cycle_day: Math.max(1, Math.min(28, parseInt(settingsForm.billing_cycle_day) || 1)),
        is_premier_partner: settingsForm.is_premier_partner,
        billing_address_street: settingsForm.billing_address_street.trim() || null,
        billing_address_city: settingsForm.billing_address_city.trim() || null,
        billing_address_state: settingsForm.billing_address_state.trim() || null,
        billing_address_zip: settingsForm.billing_address_zip.trim() || null,
      })
      setSettings({
        reseller_id: res.reseller_id,
        display_name: res.display_name,
        accounting_email: res.accounting_email,
        billing_cycle_day: res.billing_cycle_day,
        is_premier_partner: res.is_premier_partner,
        billing_address_street: res.billing_address_street,
        billing_address_city: res.billing_address_city,
        billing_address_state: res.billing_address_state,
        billing_address_zip: res.billing_address_zip,
      })
    } catch {
    } finally {
      setSettingsSaving(false)
    }
  }

  async function handleGenerateInvoice() {
    if (!selectedReseller || !period) return
    setGenerating(true)
    try {
      await generateInvoice(selectedReseller.reseller_db_id, period.billing_month)
      const invRes = await fetchInvoices({ reseller_id: selectedReseller.reseller_db_id })
      setInvoices(invRes.invoices)
    } catch {
    } finally {
      setGenerating(false)
    }
  }

  if (loading) {
    return <div className="flex items-center justify-center py-20 text-sm text-[#4f6781]">Loading resellers...</div>
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
    )
  }

  if (selectedReseller) {
    const totalHrs = selectedReseller.sites.reduce((s, site) => s + site.transcription_hours, 0)
    const totalBilling = selectedReseller.sites.reduce((s, site) => s + estimateBilling(site, txRate), 0)
    const enabledCount = selectedReseller.sites.filter(s => s.enabled).length

    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between">
          <button
            onClick={() => setSelectedReseller(null)}
            className="text-sm font-medium text-[#015596] hover:underline"
          >
            &larr; Back to resellers
          </button>
          <div className="flex gap-2">
            <Button size="md" onClick={handleGenerateInvoice} disabled={generating}>
              {generating ? 'Generating...' : 'Generate invoice'}
            </Button>
          </div>
        </div>

        <div>
          <p className="text-xs font-bold uppercase tracking-[0.11em] text-[#0e7c86]">
            Reseller
          </p>
          <h2 className="mt-1 text-xl font-semibold text-[#015596]">
            {selectedReseller.reseller_name || selectedReseller.reseller_id}
          </h2>
          <p className="mt-1 text-sm text-[#4f6781]">
            {selectedReseller.sites.length} sites - {enabledCount} enabled - {fmtHrs(totalHrs)} transcription hrs this period
          </p>
        </div>

        {/* Reseller Settings */}
        <div className="rounded-xl border border-[#d7e4ee] bg-[#f8fbfe]">
          <button
            onClick={() => setShowSettings(!showSettings)}
            className="flex w-full items-center justify-between px-4 py-3 text-left"
          >
            <span className="text-sm font-semibold text-[#0b1b2b]">Settings</span>
            <span className="text-xs text-[#4f6781]">{showSettings ? 'Hide' : 'Show'}</span>
          </button>
          {showSettings && (
            <div className="space-y-3 border-t border-[#d7e4ee] px-4 py-3">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-semibold text-[#4f6781]">Display name</label>
                  <input
                    type="text"
                    value={settingsForm.display_name}
                    onChange={e => setSettingsForm(f => ({ ...f, display_name: e.target.value }))}
                    placeholder="e.g. ucvoice"
                    className="mt-1 block w-full rounded-lg border border-[#d7e4ee] px-2.5 py-1.5 text-sm outline-none focus:border-[#015596]"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-[#4f6781]">Accounting email</label>
                  <input
                    type="email"
                    value={settingsForm.accounting_email}
                    onChange={e => setSettingsForm(f => ({ ...f, accounting_email: e.target.value }))}
                    placeholder="accounting@company.com"
                    className="mt-1 block w-full rounded-lg border border-[#d7e4ee] px-2.5 py-1.5 text-sm outline-none focus:border-[#015596]"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-[#4f6781]">Billing cycle day (1-28)</label>
                  <input
                    type="number"
                    min={1}
                    max={28}
                    value={settingsForm.billing_cycle_day}
                    onChange={e => setSettingsForm(f => ({ ...f, billing_cycle_day: e.target.value }))}
                    className="mt-1 block w-full rounded-lg border border-[#d7e4ee] px-2.5 py-1.5 text-sm outline-none focus:border-[#015596]"
                  />
                </div>
              </div>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={settingsForm.is_premier_partner}
                    onChange={e => setSettingsForm(f => ({ ...f, is_premier_partner: e.target.checked }))}
                    className="h-4 w-4 rounded border-[#d7e4ee] text-[#015596] focus:ring-[#015596]"
                  />
                  <span className="font-semibold text-[#0b1b2b]">Premier Partner</span>
                </label>
                {settingsForm.is_premier_partner && (
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">Premier</span>
                )}
              </div>
              {settingsForm.is_premier_partner && (
                <div>
                  <p className="text-xs font-semibold text-[#4f6781]">Billing address (for PDF invoices)</p>
                  <div className="mt-1 grid grid-cols-2 gap-3">
                    <div className="col-span-2">
                      <input
                        type="text"
                        value={settingsForm.billing_address_street}
                        onChange={e => setSettingsForm(f => ({ ...f, billing_address_street: e.target.value }))}
                        placeholder="Street address"
                        className="block w-full rounded-lg border border-[#d7e4ee] px-2.5 py-1.5 text-sm outline-none focus:border-[#015596]"
                      />
                    </div>
                    <div>
                      <input
                        type="text"
                        value={settingsForm.billing_address_city}
                        onChange={e => setSettingsForm(f => ({ ...f, billing_address_city: e.target.value }))}
                        placeholder="City"
                        className="block w-full rounded-lg border border-[#d7e4ee] px-2.5 py-1.5 text-sm outline-none focus:border-[#015596]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={settingsForm.billing_address_state}
                        onChange={e => setSettingsForm(f => ({ ...f, billing_address_state: e.target.value }))}
                        placeholder="State"
                        className="block w-full rounded-lg border border-[#d7e4ee] px-2.5 py-1.5 text-sm outline-none focus:border-[#015596]"
                      />
                      <input
                        type="text"
                        value={settingsForm.billing_address_zip}
                        onChange={e => setSettingsForm(f => ({ ...f, billing_address_zip: e.target.value }))}
                        placeholder="ZIP"
                        className="block w-full rounded-lg border border-[#d7e4ee] px-2.5 py-1.5 text-sm outline-none focus:border-[#015596]"
                      />
                    </div>
                  </div>
                </div>
              )}
              <div className="flex justify-end">
                <Button size="md" onClick={handleSaveSettings} disabled={settingsSaving}>
                  {settingsSaving ? 'Saving...' : 'Save settings'}
                </Button>
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] p-4">
            <p className="text-xs font-semibold text-[#4f6781]">Sites</p>
            <p className="mt-1 text-2xl font-bold text-[#0b1b2b]">{enabledCount}</p>
            <p className="mt-0.5 text-xs text-[#4f6781]">of {selectedReseller.sites.length} total</p>
          </div>
          <div className="rounded-xl border border-[#d7e4ee] bg-[#eef8f7] p-4">
            <p className="text-xs font-semibold text-[#4f6781]">Transcription</p>
            <p className="mt-1 text-2xl font-bold text-[#0b1b2b]">{fmtHrs(totalHrs)} <span className="text-sm font-medium text-[#4f6781]">hrs</span></p>
            <p className="mt-0.5 text-xs text-[#4f6781]">@ {fmt(txRate)}/hr</p>
          </div>
          <div className="rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] p-4">
            <p className="text-xs font-semibold text-[#4f6781]">Estimated billing</p>
            <p className="mt-1 text-2xl font-bold text-[#0b1b2b]">{fmt(totalBilling)}</p>
            <p className="mt-0.5 text-xs text-[#4f6781]">Usage-based, before overrides</p>
          </div>
        </div>

        {/* Sites table */}
        <div>
          <h3 className="text-sm font-semibold text-[#0b1b2b]">Sites</h3>
          <div className="mt-2 overflow-x-auto rounded-xl border border-[#d7e4ee]">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#d7e4ee] bg-[#f8fbfe] text-left text-xs font-semibold text-[#4f6781]">
                  <th className="px-3 py-2">Site</th>
                  <th className="px-3 py-2">Domain</th>
                  <th className="px-3 py-2 text-right">Users</th>
                  <th className="px-3 py-2 text-right">TX Hrs</th>
                  <th className="px-3 py-2 text-right">Est. Billing</th>
                  <th className="px-3 py-2 text-center">Status</th>
                </tr>
              </thead>
              <tbody>
                {selectedReseller.sites.map(site => (
                  <tr key={site.site_id} className="border-b border-[#d7e4ee] last:border-0">
                    <td className="px-3 py-2">
                      <span className="font-medium text-[#0b1b2b]">{site.display_name || site.customer_name}</span>
                      <span className="ml-2 text-xs text-[#4f6781]">#{site.site_id}</span>
                    </td>
                    <td className="px-3 py-2 font-mono text-xs text-[#4f6781]">{site.domain || '-'}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-[#4f6781]">{site.billing_user_count ?? '-'}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-[#0b1b2b]">{fmtHrs(site.transcription_hours)}</td>
                    <td className="px-3 py-2 text-right tabular-nums font-medium text-[#0b1b2b]">{fmt(estimateBilling(site, txRate))}</td>
                    <td className="px-3 py-2 text-center">
                      <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${site.enabled ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                        {site.enabled ? 'On' : 'Off'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Pricing overrides */}
        <div>
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#0b1b2b]">Pricing overrides</h3>
            <button
              onClick={() => setShowOverrideForm(!showOverrideForm)}
              className="text-xs font-semibold text-[#0e7c86] hover:underline"
            >
              {showOverrideForm ? 'Cancel' : '+ Add override'}
            </button>
          </div>

          {showOverrideForm && (
            <div className="mt-2 flex items-end gap-2 rounded-lg border border-[#d7e4ee] bg-[#f8fbfe] p-3">
              <div className="flex-1">
                <label className="text-xs font-semibold text-[#4f6781]">Product code</label>
                <select
                  className="mt-1 block w-full rounded-lg border border-[#d7e4ee] px-2 py-1.5 text-sm"
                  value={overrideForm.product_code}
                  onChange={e => setOverrideForm(f => ({ ...f, product_code: e.target.value }))}
                >
                  <option value="">Select...</option>
                  {rateCard.map(p => (
                    <option key={p.product_code} value={p.product_code}>
                      {p.product_code} - {p.description} ({fmt(p.partner_price)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="w-28">
                <label className="text-xs font-semibold text-[#4f6781]">Override price</label>
                <input
                  type="number"
                  step="0.01"
                  className="mt-1 block w-full rounded-lg border border-[#d7e4ee] px-2 py-1.5 text-sm"
                  value={overrideForm.override_price}
                  onChange={e => setOverrideForm(f => ({ ...f, override_price: e.target.value }))}
                  placeholder="0.00"
                />
              </div>
              <div className="flex-1">
                <label className="text-xs font-semibold text-[#4f6781]">Note</label>
                <input
                  type="text"
                  className="mt-1 block w-full rounded-lg border border-[#d7e4ee] px-2 py-1.5 text-sm"
                  value={overrideForm.note}
                  onChange={e => setOverrideForm(f => ({ ...f, note: e.target.value }))}
                  placeholder="Optional"
                />
              </div>
              <Button size="md" onClick={handleAddOverride} disabled={saving}>
                {saving ? 'Saving...' : 'Save'}
              </Button>
            </div>
          )}

          {overrides.length === 0 ? (
            <p className="mt-2 text-sm text-[#4f6781]">Using default rate card. Add overrides above for custom pricing.</p>
          ) : (
            <div className="mt-2 overflow-x-auto rounded-xl border border-[#d7e4ee]">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#d7e4ee] bg-[#f8fbfe] text-left text-xs font-semibold text-[#4f6781]">
                    <th className="px-3 py-2">Product</th>
                    <th className="px-3 py-2 text-right">Default</th>
                    <th className="px-3 py-2 text-right">Override</th>
                    <th className="px-3 py-2">Effective</th>
                    <th className="px-3 py-2">Note</th>
                    <th className="px-3 py-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {overrides.map(o => {
                    const defaultProduct = rateCard.find(p => p.product_code === o.product_code)
                    const isExpired = o.effective_end ? new Date(o.effective_end) < new Date() : false
                    return (
                      <tr key={o.id} className={`border-b border-[#d7e4ee] last:border-0 ${isExpired ? 'opacity-50' : ''}`}>
                        <td className="px-3 py-2 font-mono text-xs font-semibold text-[#015596]">{o.product_code}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-[#4f6781]">{defaultProduct ? fmt(defaultProduct.partner_price) : '-'}</td>
                        <td className="px-3 py-2 text-right tabular-nums font-semibold text-[#ff9f01]">{fmt(o.override_price)}</td>
                        <td className="px-3 py-2 text-xs text-[#4f6781]">
                          {o.effective_start || o.effective_end ? (
                            <span className={isExpired ? 'text-red-500' : ''}>
                              {o.effective_start || 'start'} — {o.effective_end || 'no end'}
                              {isExpired && <span className="ml-1 font-semibold">(expired)</span>}
                            </span>
                          ) : 'Always'}
                        </td>
                        <td className="px-3 py-2 text-[#4f6781]">{o.note || '-'}</td>
                        <td className="px-3 py-2 text-right">
                          <button onClick={() => handleDeleteOverride(o.id)} className="text-xs text-red-500 hover:underline">Remove</button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Recent invoices */}
        <div>
          <h3 className="text-sm font-semibold text-[#0b1b2b]">Invoices</h3>
          {invoices.length === 0 ? (
            <p className="mt-2 text-sm text-[#4f6781]">No invoices yet. Click "Generate invoice" to create one for the current period.</p>
          ) : (
            <div className="mt-2 overflow-x-auto rounded-xl border border-[#d7e4ee]">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#d7e4ee] bg-[#f8fbfe] text-left text-xs font-semibold text-[#4f6781]">
                    <th className="px-3 py-2">Invoice #</th>
                    <th className="px-3 py-2">Period</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map(inv => (
                    <tr key={inv.id} className="border-b border-[#d7e4ee] last:border-0">
                      <td className="px-3 py-2 font-mono text-xs font-semibold text-[#015596]">{inv.invoice_number || 'DRAFT'}</td>
                      <td className="px-3 py-2 text-[#4f6781]">{inv.billing_period_start} - {inv.billing_period_end}</td>
                      <td className="px-3 py-2">
                        <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${
                          inv.status === 'paid' ? 'bg-green-50 text-green-700' :
                          inv.status === 'finalized' ? 'bg-blue-50 text-blue-700' :
                          'bg-gray-100 text-gray-500'
                        }`}>{inv.status}</span>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums font-medium text-[#0b1b2b]">{fmt(inv.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    )
  }

  // ── List view ──────────────────────────────────────────────
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-[#0b1b2b]">All reseller accounts</h2>
        <p className="mt-1 text-sm text-[#4f6781]">
          {resellers.length} resellers - {period?.billing_month || 'current'} billing period. Click a reseller to manage sites, pricing, and invoices.
        </p>
      </div>

      <div className="overflow-x-auto rounded-xl border border-[#d7e4ee]">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[#d7e4ee] bg-[#f8fbfe] text-left text-xs font-semibold text-[#4f6781]">
              <th className="px-4 py-3">Reseller</th>
              <th className="px-4 py-3 text-right">Sites</th>
              <th className="px-4 py-3 text-right">Enabled</th>
              <th className="px-4 py-3 text-right">TX Hours</th>
              <th className="px-4 py-3 text-right">Est. Billing</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {resellers.map(r => {
              const totalHrs = r.sites.reduce((s, site) => s + site.transcription_hours, 0)
              const totalBilling = r.sites.reduce((s, site) => s + estimateBilling(site, txRate), 0)
              const enabledCount = r.sites.filter(s => s.enabled).length
              return (
                <tr
                  key={r.reseller_id}
                  className="cursor-pointer border-b border-[#d7e4ee] transition hover:bg-[#f4f8fb] last:border-0"
                  onClick={() => loadResellerDetail(r)}
                >
                  <td className="px-4 py-3">
                    <span className="font-semibold text-[#015596]">{r.reseller_name || r.reseller_id}</span>
                    {r.reseller_name && r.reseller_name !== r.reseller_id && (
                      <span className="ml-2 text-xs text-[#4f6781]">({r.reseller_id})</span>
                    )}
                    {r.is_premier_partner && (
                      <span className="ml-2 inline-block rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">Premier</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-[#4f6781]">{r.sites.length}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-[#4f6781]">{enabledCount}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-[#0b1b2b]">{fmtHrs(totalHrs)}</td>
                  <td className="px-4 py-3 text-right tabular-nums font-medium text-[#0b1b2b]">{fmt(totalBilling)}</td>
                  <td className="px-4 py-3 text-right">
                    <span className="text-xs font-semibold text-[#015596]">Manage &rarr;</span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
