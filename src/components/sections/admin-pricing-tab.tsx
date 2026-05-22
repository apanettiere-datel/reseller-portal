'use client'

import { Button } from '@/components/elements/button'
import {
  fetchRateCard,
  fetchResellers,
  updateRateCardProduct,
  fetchOverrides,
  createOverride,
  deleteOverride,
  type RateCardProduct,
  type PricingOverride,
  type ResellerListItem,
} from '@/lib/reseller-api'
import { useCallback, useEffect, useMemo, useState } from 'react'

function fmt(val: number) {
  return `$${val.toFixed(2)}`
}

const CATEGORY_ORDER = ['reporting', 'recording', 'storage', 'usage', 'realtime', 'ai', 'bundle'] as const

function categoryLabel(cat: string) {
  const labels: Record<string, string> = {
    reporting: 'Reporting',
    recording: 'Recording',
    storage: 'Storage',
    usage: 'Usage',
    realtime: 'Real-Time',
    ai: 'AI',
    bundle: 'Bundle',
  }
  return labels[cat] ?? cat.charAt(0).toUpperCase() + cat.slice(1)
}

function groupByCategory(products: RateCardProduct[]): Map<string, RateCardProduct[]> {
  const grouped = new Map<string, RateCardProduct[]>()
  for (const cat of CATEGORY_ORDER) {
    const items = products.filter((p) => p.category === cat)
    if (items.length > 0) grouped.set(cat, items)
  }
  for (const p of products) {
    if (!CATEGORY_ORDER.includes(p.category as (typeof CATEGORY_ORDER)[number])) {
      const existing = grouped.get(p.category) ?? []
      existing.push(p)
      grouped.set(p.category, existing)
    }
  }
  return grouped
}

type Tab = 'rate-card' | 'overrides' | 'calculator'

function PillTabs({ active, onChange }: { active: Tab; onChange: (t: Tab) => void }) {
  const tabs: { value: Tab; label: string }[] = [
    { value: 'rate-card', label: 'Rate card' },
    { value: 'overrides', label: 'Reseller overrides' },
    { value: 'calculator', label: 'Pricing calculator' },
  ]
  return (
    <div className="inline-flex rounded-full border border-[#d7e4ee] bg-[#f4f8fb] p-1">
      {tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          onClick={() => onChange(t.value)}
          className={`rounded-full px-5 py-1.5 text-sm font-semibold transition-colors ${
            active === t.value
              ? 'bg-[#015596] text-white shadow-sm'
              : 'text-[#4f6781] hover:text-[#0b1b2b]'
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}

// ── Rate Card View ─────────────────────────────────────────

function RateCardView() {
  const [products, setProducts] = useState<RateCardProduct[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editValues, setEditValues] = useState({ partner_price: '', list_price: '', intro_price: '', intro_months: '' })
  const [saving, setSaving] = useState(false)

  const loadRateCard = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const { products: data } = await fetchRateCard()
      setProducts(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load rate card')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { loadRateCard() }, [loadRateCard])

  function startEdit(p: RateCardProduct) {
    setEditingId(p.id)
    setEditValues({
      partner_price: String(p.partner_price),
      list_price: String(p.list_price),
      intro_price: p.intro_price != null ? String(p.intro_price) : '',
      intro_months: p.intro_months != null ? String(p.intro_months) : '',
    })
  }

  async function saveEdit(productId: number) {
    setSaving(true)
    try {
      const data: Parameters<typeof updateRateCardProduct>[1] = {
        partner_price: parseFloat(editValues.partner_price),
        list_price: parseFloat(editValues.list_price),
      }
      if (editValues.intro_price !== '') data.intro_price = parseFloat(editValues.intro_price)
      if (editValues.intro_months !== '') data.intro_months = parseInt(editValues.intro_months, 10)
      const { product: updated } = await updateRateCardProduct(productId, data)
      setProducts(prev => prev.map(p => p.id === productId ? updated : p))
      setEditingId(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <p className="py-12 text-center text-sm text-[#4f6781]">Loading rate card...</p>
  if (error) return <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>

  const grouped = groupByCategory(products)

  return (
    <div className="space-y-6">
      {Array.from(grouped.entries()).map(([category, items]) => (
        <div key={category}>
          <h3 className="mb-2 text-sm font-semibold text-[#015596]">{categoryLabel(category)}</h3>
          <div className="overflow-x-auto rounded-xl border border-[#d7e4ee]">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#d7e4ee] bg-[#f8fbfe] text-xs font-semibold text-[#4f6781]">
                  <th className="px-3 py-2">Code</th>
                  <th className="px-3 py-2">Description</th>
                  <th className="px-3 py-2">Unit</th>
                  <th className="px-3 py-2 text-right">Users</th>
                  <th className="px-3 py-2 text-right">Partner</th>
                  <th className="px-3 py-2 text-right">List</th>
                  <th className="px-3 py-2">Intro</th>
                  <th className="px-3 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {items.map(p => {
                  const isEditing = editingId === p.id
                  return (
                    <tr key={p.id} className="border-b border-[#d7e4ee] last:border-0 hover:bg-[#f4f8fb]">
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-xs font-semibold text-[#015596]">{p.product_code}</td>
                      <td className="px-3 py-2 text-[#4f6781]">{p.description}</td>
                      <td className="px-3 py-2 text-xs text-[#4f6781]">{p.unit_type}</td>
                      <td className="px-3 py-2 text-right text-xs text-[#4f6781]">
                        {p.min_users != null ? `${p.min_users}-${p.max_users}` : '-'}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {isEditing ? (
                          <input type="number" step="0.01" value={editValues.partner_price}
                            onChange={e => setEditValues(v => ({ ...v, partner_price: e.target.value }))}
                            className="w-20 rounded border border-[#d7e4ee] px-1.5 py-0.5 text-right text-sm outline-none focus:border-[#015596]" />
                        ) : <span className="tabular-nums font-medium text-[#0b1b2b]">{fmt(p.partner_price)}</span>}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {isEditing ? (
                          <input type="number" step="0.01" value={editValues.list_price}
                            onChange={e => setEditValues(v => ({ ...v, list_price: e.target.value }))}
                            className="w-20 rounded border border-[#d7e4ee] px-1.5 py-0.5 text-right text-sm outline-none focus:border-[#015596]" />
                        ) : <span className="tabular-nums text-[#4f6781]">{fmt(p.list_price)}</span>}
                      </td>
                      <td className="px-3 py-2 text-xs text-[#4f6781]">
                        {isEditing ? (
                          <div className="flex items-center gap-1">
                            <input type="number" step="0.01" placeholder="$" value={editValues.intro_price}
                              onChange={e => setEditValues(v => ({ ...v, intro_price: e.target.value }))}
                              className="w-16 rounded border border-[#d7e4ee] px-1.5 py-0.5 text-sm outline-none focus:border-[#015596]" />
                            <span>/</span>
                            <input type="number" step="1" placeholder="mo" value={editValues.intro_months}
                              onChange={e => setEditValues(v => ({ ...v, intro_months: e.target.value }))}
                              className="w-12 rounded border border-[#d7e4ee] px-1.5 py-0.5 text-sm outline-none focus:border-[#015596]" />
                          </div>
                        ) : p.intro_price != null ? `${fmt(p.intro_price)} / ${p.intro_months ?? '?'} mo` : '-'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right">
                        {isEditing ? (
                          <div className="flex gap-1">
                            <button disabled={saving} onClick={() => saveEdit(p.id)}
                              className="rounded bg-[#0e7c86] px-2.5 py-0.5 text-xs font-semibold text-white hover:bg-[#0b6670] disabled:opacity-50">
                              {saving ? '...' : 'Save'}
                            </button>
                            <button onClick={() => setEditingId(null)}
                              className="text-xs font-semibold text-[#4f6781] hover:underline">Cancel</button>
                          </div>
                        ) : (
                          <button onClick={() => startEdit(p)}
                            className="text-xs font-semibold text-[#015596] hover:underline">Edit</button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  )
}

// ── Overrides View ─────────────────────────────────────────

function OverridesView() {
  const [resellers, setResellers] = useState<ResellerListItem[]>([])
  const [products, setProducts] = useState<RateCardProduct[]>([])
  const [selectedReseller, setSelectedReseller] = useState<number | null>(null)
  const [overrides, setOverrides] = useState<PricingOverride[]>([])
  const [loading, setLoading] = useState(true)
  const [ovLoading, setOvLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showAddForm, setShowAddForm] = useState(false)
  const [newProductCode, setNewProductCode] = useState('')
  const [newPrice, setNewPrice] = useState('')
  const [newNote, setNewNote] = useState('')
  const [newEffStart, setNewEffStart] = useState('')
  const [newEffEnd, setNewEffEnd] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setLoading(true)
    Promise.all([fetchResellers(), fetchRateCard()])
      .then(([resData, rcData]) => {
        setResellers(resData.resellers)
        setProducts(rcData.products)
      })
      .catch(e => setError(e instanceof Error ? e.message : 'Failed to load'))
      .finally(() => setLoading(false))
  }, [])

  const loadOverrides = useCallback(async (resellerId: number) => {
    setOvLoading(true)
    try {
      const { overrides: data } = await fetchOverrides(resellerId)
      setOverrides(data)
    } catch {
      setOverrides([])
    } finally {
      setOvLoading(false)
    }
  }, [])

  function handleResellerChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const val = e.target.value
    if (!val) { setSelectedReseller(null); setOverrides([]); return }
    const id = parseInt(val, 10)
    setSelectedReseller(id)
    loadOverrides(id)
  }

  async function handleDelete(overrideId: number) {
    try {
      await deleteOverride(overrideId)
      if (selectedReseller) loadOverrides(selectedReseller)
    } catch {}
  }

  async function handleAddOverride(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedReseller || !newProductCode || !newPrice) return
    setSaving(true)
    try {
      await createOverride({
        reseller_id: selectedReseller,
        product_code: newProductCode,
        override_price: parseFloat(newPrice),
        effective_start: newEffStart || null,
        effective_end: newEffEnd || null,
        note: newNote.trim() || undefined,
      })
      setNewProductCode('')
      setNewPrice('')
      setNewNote('')
      setNewEffStart('')
      setNewEffEnd('')
      setShowAddForm(false)
      loadOverrides(selectedReseller)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create override')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <p className="py-12 text-center text-sm text-[#4f6781]">Loading...</p>

  return (
    <div className="space-y-5">
      <div className="flex items-end gap-3">
        <div className="w-56">
          <label className="text-xs font-semibold text-[#4f6781]">Reseller</label>
          <select
            value={selectedReseller ?? ''}
            onChange={handleResellerChange}
            className="mt-1 block w-full rounded-lg border border-[#d7e4ee] px-2.5 py-1.5 text-sm outline-none focus:border-[#015596]"
          >
            <option value="">Select a reseller...</option>
            {resellers.map(r => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
        </div>
      </div>

      {!selectedReseller && (
        <p className="py-8 text-center text-sm text-[#4f6781]">Select a reseller to view and manage their pricing overrides.</p>
      )}

      {selectedReseller && ovLoading && <p className="py-8 text-center text-sm text-[#4f6781]">Loading overrides...</p>}

      {selectedReseller && !ovLoading && (
        <>
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#0b1b2b]">
              {overrides.length} override{overrides.length !== 1 ? 's' : ''}
            </h3>
            <button
              onClick={() => setShowAddForm(!showAddForm)}
              className="text-xs font-semibold text-[#0e7c86] hover:underline"
            >
              {showAddForm ? 'Cancel' : '+ Add override'}
            </button>
          </div>

          {showAddForm && (
            <form onSubmit={handleAddOverride} className="space-y-2 rounded-lg border border-[#d7e4ee] bg-[#f8fbfe] p-3">
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <label className="text-xs font-semibold text-[#4f6781]">Product</label>
                  <select
                    value={newProductCode}
                    onChange={e => {
                      setNewProductCode(e.target.value)
                      const p = products.find(r => r.product_code === e.target.value)
                      if (p) setNewPrice(String(p.partner_price))
                    }}
                    className="mt-1 block w-full rounded-lg border border-[#d7e4ee] px-2 py-1.5 text-sm"
                    required
                  >
                    <option value="">Select...</option>
                    {products.map(p => (
                      <option key={p.product_code} value={p.product_code}>
                        {p.product_code} - {p.description} ({fmt(p.partner_price)})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="w-28">
                  <label className="text-xs font-semibold text-[#4f6781]">Override price</label>
                  <input type="number" step="0.01" value={newPrice}
                    onChange={e => setNewPrice(e.target.value)}
                    className="mt-1 block w-full rounded-lg border border-[#d7e4ee] px-2 py-1.5 text-sm text-right" required />
                </div>
                <div className="flex-1">
                  <label className="text-xs font-semibold text-[#4f6781]">Note</label>
                  <input type="text" value={newNote}
                    onChange={e => setNewNote(e.target.value)} placeholder="Optional"
                    className="mt-1 block w-full rounded-lg border border-[#d7e4ee] px-2 py-1.5 text-sm" />
                </div>
              </div>
              <div className="flex items-end gap-2">
                <div className="w-40">
                  <label className="text-xs font-semibold text-[#4f6781]">Effective start</label>
                  <input type="date" value={newEffStart}
                    onChange={e => setNewEffStart(e.target.value)}
                    className="mt-1 block w-full rounded-lg border border-[#d7e4ee] px-2 py-1.5 text-sm" />
                </div>
                <div className="w-40">
                  <label className="text-xs font-semibold text-[#4f6781]">Effective end</label>
                  <input type="date" value={newEffEnd}
                    onChange={e => setNewEffEnd(e.target.value)}
                    className="mt-1 block w-full rounded-lg border border-[#d7e4ee] px-2 py-1.5 text-sm" />
                </div>
                <span className="pb-1.5 text-xs text-[#4f6781]">Leave blank for no expiration</span>
                <div className="ml-auto">
                  <Button size="md" type="submit" disabled={saving}>
                    {saving ? 'Saving...' : 'Save'}
                  </Button>
                </div>
              </div>
            </form>
          )}

          {error && <p className="text-sm text-red-600">{error}</p>}

          {overrides.length === 0 ? (
            <p className="py-4 text-sm text-[#4f6781]">Using default rate card. Add overrides for custom pricing.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-[#d7e4ee]">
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
                    const defaultProduct = products.find(p => p.product_code === o.product_code)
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
                          <button onClick={() => handleDelete(o.id)} className="text-xs text-red-500 hover:underline">Remove</button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  )
}

// ── Pricing Calculator ─────────────────────────────────────

export function PricingCalculator() {
  const [products, setProducts] = useState<RateCardProduct[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [users, setUsers] = useState(50)
  const [reportingEnabled, setReportingEnabled] = useState(true)
  const [recordingEnabled, setRecordingEnabled] = useState(false)
  const [transcriptionEnabled, setTranscriptionEnabled] = useState(false)
  const [transcriptionHours, setTranscriptionHours] = useState(100)
  const [realtimeEnabled, setRealtimeEnabled] = useState(false)
  const [realtimeAgents, setRealtimeAgents] = useState(5)
  const [aiEnabled, setAiEnabled] = useState(false)
  const [aiAgents, setAiAgents] = useState(5)
  const [redactionEnabled, setRedactionEnabled] = useState(false)
  const [redactionHours, setRedactionHours] = useState(50)
  const [storageHours, setStorageHours] = useState(500)

  useEffect(() => {
    fetchRateCard()
      .then(data => setProducts(data.products))
      .catch(() => setError('Unable to load rate card.'))
      .finally(() => setLoading(false))
  }, [])

  const rateMap = useMemo(() => {
    const m = new Map<string, RateCardProduct>()
    for (const p of products) m.set(p.product_code, p)
    return m
  }, [products])

  function findTier(prefix: string) {
    for (const p of products) {
      if (p.product_code.startsWith(prefix) && !p.product_code.endsWith('CRE')
        && p.min_users != null && p.max_users != null
        && users >= p.min_users && users <= p.max_users) {
        return p
      }
    }
    return null
  }

  function findRecordingTier() {
    for (const p of products) {
      if (p.product_code.endsWith('CRE')
        && p.min_users != null && p.max_users != null
        && users >= p.min_users && users <= p.max_users) {
        return p
      }
    }
    return null
  }

  const breakdown = useMemo(() => {
    const items: { label: string; code: string; qty: number; unit: string; price: number; total: number }[] = []

    if (reportingEnabled) {
      const tier = findTier('H4')
      if (tier) {
        items.push({ label: tier.description, code: tier.product_code, qty: 1, unit: '/mo', price: tier.partner_price, total: tier.partner_price })
      }
    }

    if (recordingEnabled) {
      const tier = findRecordingTier()
      if (tier) {
        items.push({ label: tier.description, code: tier.product_code, qty: 1, unit: '/mo', price: tier.partner_price, total: tier.partner_price })
      }

      const block1 = rateMap.get('HCRE Block 1')
      if (block1 && storageHours > 0) {
        items.push({ label: 'Storage — first 2,000 hr block', code: 'HCRE Block 1', qty: 1, unit: '/mo', price: block1.partner_price, total: block1.partner_price })
        if (storageHours > 2000) {
          const block500 = rateMap.get('HCRE Block 500')
          if (block500) {
            const extraBlocks = Math.ceil((storageHours - 2000) / 500)
            items.push({ label: 'Storage — additional 500 hr blocks', code: 'HCRE Block 500', qty: extraBlocks, unit: '/mo', price: block500.partner_price, total: extraBlocks * block500.partner_price })
          }
        }
      }
    }

    if (transcriptionEnabled) {
      const trans = rateMap.get('HTRANS')
      if (trans && transcriptionHours > 0) {
        items.push({ label: 'Transcription', code: 'HTRANS', qty: transcriptionHours, unit: 'hrs', price: trans.partner_price, total: transcriptionHours * trans.partner_price })
      }
    }

    if (realtimeEnabled) {
      const rt = rateMap.get('HRT500')
      if (rt) {
        const qty = Math.max(realtimeAgents, rt.min_qty || 0)
        items.push({ label: 'Real-time monitoring', code: 'HRT500', qty, unit: 'agents', price: rt.partner_price, total: qty * rt.partner_price })
      }
    }

    if (aiEnabled) {
      const ai = rateMap.get('HAIAGENT')
      if (ai) {
        items.push({ label: 'AI / LLM analytics', code: 'HAIAGENT', qty: aiAgents, unit: 'agents', price: ai.partner_price, total: aiAgents * ai.partner_price })
      }
    }

    if (redactionEnabled) {
      const redact = rateMap.get('HAIREDACT')
      if (redact && redactionHours > 0) {
        items.push({ label: 'PII redaction', code: 'HAIREDACT', qty: redactionHours, unit: 'hrs', price: redact.partner_price, total: redactionHours * redact.partner_price })
      }
    }

    return items
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, users, reportingEnabled, recordingEnabled, transcriptionEnabled, transcriptionHours,
      realtimeEnabled, realtimeAgents, aiEnabled, aiAgents, redactionEnabled, redactionHours, storageHours])

  const totalMonthly = breakdown.reduce((s, i) => s + i.total, 0)

  if (loading) {
    return (
      <div className="rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] px-4 py-10 text-center text-sm text-[#4f6781]">
        Loading rate card...
      </div>
    )
  }

  if (error) {
    return (
      <div className="rounded-xl border border-[#ff9f01]/35 bg-[#fff7eb] px-4 py-6 text-center text-sm text-[#123458]">
        {error}
      </div>
    )
  }

  const enabledCount = [reportingEnabled, recordingEnabled, transcriptionEnabled, realtimeEnabled, aiEnabled, redactionEnabled].filter(Boolean).length

  return (
    <div className="space-y-6">
      {/* Users input */}
      <div className="rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] p-5">
        <label className="text-sm font-semibold text-[#123458]">
          Number of users / extensions
          <input
            type="number"
            min="1"
            value={users}
            onChange={e => setUsers(Math.max(1, Number(e.target.value)))}
            className="ml-3 w-28 rounded-lg border border-[#d7e4ee] bg-white px-3 py-2 text-sm font-normal text-[#0b1b2b] shadow-sm outline-none transition focus:border-[#015596] focus:ring-1 focus:ring-[#015596]/20"
          />
        </label>
      </div>

      {/* Feature toggles grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <FeatureCard
          title="Reporting"
          description="CloudSWEET! call reporting and analytics"
          enabled={reportingEnabled}
          onChange={setReportingEnabled}
        />

        <FeatureCard
          title="Recording"
          description="Enhanced call recording"
          enabled={recordingEnabled}
          onChange={setRecordingEnabled}
        >
          {recordingEnabled && (
            <label className="mt-3 flex items-center gap-2 text-xs text-[#4f6781]">
              Storage hours
              <input
                type="number"
                min="0"
                value={storageHours}
                onChange={e => setStorageHours(Number(e.target.value))}
                className="w-20 rounded-md border border-[#d7e4ee] bg-white px-2 py-1 text-sm text-[#0b1b2b] outline-none focus:border-[#015596]"
              />
            </label>
          )}
        </FeatureCard>

        <FeatureCard
          title="Transcription"
          description="Speech-to-text transcription"
          enabled={transcriptionEnabled}
          onChange={setTranscriptionEnabled}
        >
          {transcriptionEnabled && (
            <label className="mt-3 flex items-center gap-2 text-xs text-[#4f6781]">
              Hours / month
              <input
                type="number"
                min="0"
                value={transcriptionHours}
                onChange={e => setTranscriptionHours(Number(e.target.value))}
                className="w-20 rounded-md border border-[#d7e4ee] bg-white px-2 py-1 text-sm text-[#0b1b2b] outline-none focus:border-[#015596]"
              />
            </label>
          )}
        </FeatureCard>

        <FeatureCard
          title="Real-Time"
          description="Live agent monitoring dashboards"
          enabled={realtimeEnabled}
          onChange={setRealtimeEnabled}
        >
          {realtimeEnabled && (
            <label className="mt-3 flex items-center gap-2 text-xs text-[#4f6781]">
              Agents
              <input
                type="number"
                min="1"
                value={realtimeAgents}
                onChange={e => setRealtimeAgents(Number(e.target.value))}
                className="w-16 rounded-md border border-[#d7e4ee] bg-white px-2 py-1 text-sm text-[#0b1b2b] outline-none focus:border-[#015596]"
              />
            </label>
          )}
        </FeatureCard>

        <FeatureCard
          title="AI / LLM"
          description="Sentiment analysis and agent insights"
          enabled={aiEnabled}
          onChange={setAiEnabled}
        >
          {aiEnabled && (
            <label className="mt-3 flex items-center gap-2 text-xs text-[#4f6781]">
              Agents
              <input
                type="number"
                min="1"
                value={aiAgents}
                onChange={e => setAiAgents(Number(e.target.value))}
                className="w-16 rounded-md border border-[#d7e4ee] bg-white px-2 py-1 text-sm text-[#0b1b2b] outline-none focus:border-[#015596]"
              />
            </label>
          )}
        </FeatureCard>

        <FeatureCard
          title="Redaction"
          description="Audio and transcript PII redaction"
          enabled={redactionEnabled}
          onChange={setRedactionEnabled}
        >
          {redactionEnabled && (
            <label className="mt-3 flex items-center gap-2 text-xs text-[#4f6781]">
              Hours / month
              <input
                type="number"
                min="0"
                value={redactionHours}
                onChange={e => setRedactionHours(Number(e.target.value))}
                className="w-20 rounded-md border border-[#d7e4ee] bg-white px-2 py-1 text-sm text-[#0b1b2b] outline-none focus:border-[#015596]"
              />
            </label>
          )}
        </FeatureCard>
      </div>

      {/* Cost breakdown */}
      {breakdown.length === 0 ? (
        <div className="rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] px-4 py-10 text-center">
          <p className="text-sm text-[#4f6781]">Enable at least one feature above to see estimated costs.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Summary cards */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-[#d7e4ee] bg-[#f4f8fb] px-4 py-3">
              <p className="text-xs font-semibold tracking-wide text-[#123458] uppercase">Features enabled</p>
              <p className="mt-1 text-2xl font-semibold text-[#015596]">{enabledCount} <span className="text-sm font-normal text-[#4f6781]">of 6</span></p>
            </div>
            <div className="rounded-xl border border-[#d9ece6] bg-[#f7fcfa] px-4 py-3">
              <p className="text-xs font-semibold tracking-wide text-[#123458] uppercase">Monthly estimate</p>
              <p className="mt-1 text-2xl font-semibold text-[#0e7c86]">{fmt(totalMonthly)}</p>
            </div>
            <div className="rounded-xl border border-[#d9ece6] bg-[#f7fcfa] px-4 py-3">
              <p className="text-xs font-semibold tracking-wide text-[#123458] uppercase">Annual estimate</p>
              <p className="mt-1 text-2xl font-semibold text-[#0e7c86]">{fmt(totalMonthly * 12)}</p>
            </div>
          </div>

          {/* Line items table */}
          <div className="overflow-x-auto rounded-xl border border-[#d7e4ee]">
            <table className="min-w-full divide-y divide-[#d7e4ee]">
              <thead className="bg-[#f4f8fb]">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-[#123458] uppercase">Item</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Qty</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Rate</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold tracking-wide text-[#123458] uppercase">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef4f8] bg-white">
                {breakdown.map(item => (
                  <tr key={item.code}>
                    <td className="px-4 py-3 text-sm text-[#0b1b2b]">{item.label}</td>
                    <td className="px-4 py-3 text-right text-sm tabular-nums text-[#4f6781]">{item.qty} {item.unit}</td>
                    <td className="px-4 py-3 text-right text-sm tabular-nums text-[#4f6781]">{fmt(item.price)}</td>
                    <td className="px-4 py-3 text-right text-sm tabular-nums font-semibold text-[#0b1b2b]">{fmt(item.total)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-[#f4f8fb]">
                  <td colSpan={3} className="px-4 py-3 text-right text-sm font-semibold text-[#123458]">Monthly total</td>
                  <td className="px-4 py-3 text-right text-lg tabular-nums font-bold text-[#0e7c86]">{fmt(totalMonthly)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

function FeatureCard({
  title,
  description,
  enabled,
  onChange,
  children,
}: {
  title: string
  description: string
  enabled: boolean
  onChange: (v: boolean) => void
  children?: React.ReactNode
}) {
  return (
    <div className={`rounded-xl border p-4 transition-colors ${enabled ? 'border-[#0e7c86]/30 bg-[#f7fcfa]' : 'border-[#d7e4ee] bg-white'}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={`text-sm font-semibold ${enabled ? 'text-[#0b1b2b]' : 'text-[#4f6781]'}`}>{title}</p>
          <p className="mt-0.5 text-xs text-[#4f6781]">{description}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          onClick={() => onChange(!enabled)}
          className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors ${enabled ? 'bg-[#0e7c86]' : 'bg-[#d7e4ee]'}`}
        >
          <span className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${enabled ? 'translate-x-5' : ''}`} />
        </button>
      </div>
      {children}
    </div>
  )
}

// ── Main ───────────────────────────────────────────────────

export function AdminPricingTab() {
  const [activeTab, setActiveTab] = useState<Tab>('rate-card')

  return (
    <div className="space-y-5">
      <PillTabs active={activeTab} onChange={setActiveTab} />

      {activeTab === 'rate-card' && <RateCardView />}
      {activeTab === 'overrides' && <OverridesView />}
      {activeTab === 'calculator' && <PricingCalculator />}
    </div>
  )
}
