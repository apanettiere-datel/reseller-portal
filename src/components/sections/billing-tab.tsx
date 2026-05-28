'use client'

import {
  fetchInvoices,
  fetchInvoiceDetail,
  deleteInvoice,
  fetchOwnResellerSettings,
  updateOwnResellerSettings,
  fetchUsageEmailConfig,
  upsertUsageEmailConfig,
  type Invoice,
  type InvoiceLineItem,
  type UsageEmailConfig,
} from '@/lib/reseller-api'
import { getApiUrl } from '@/lib/public-api'
import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/elements/button'

function money(n: number) {
  return '$' + n.toFixed(2)
}

function fmtDate(iso: string | null | undefined) {
  if (!iso) return '-'
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

const STATUS_STYLE: Record<Invoice['status'], { bg: string; text: string; label: string }> = {
  draft: { bg: 'bg-amber-50', text: 'text-amber-700', label: 'Draft' },
  finalized: { bg: 'bg-blue-50', text: 'text-[#015596]', label: 'Finalized' },
  paid: { bg: 'bg-green-50', text: 'text-green-700', label: 'Paid' },
}

function StatusBadge({ status }: { status: Invoice['status'] }) {
  const s = STATUS_STYLE[status]
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.bg} ${s.text}`}>
      {s.label}
    </span>
  )
}

// ── Invoice Detail View ───────────────────────────────────────

function InvoiceDetailView({
  invoice,
  onBack,
}: {
  invoice: Invoice
  onBack: () => void
}) {
  const items = invoice.line_items ?? []
  const grandTotal = items.reduce((sum, item) => sum + item.total_price, 0)

  const fixedItems = items.filter(i => (i.charge_type || 'fixed') === 'fixed')
  const usageItems = items.filter(i => i.charge_type === 'usage')

  function periodLabel(items: InvoiceLineItem[], fallback: string) {
    const first = items.find(i => i.charge_period_start)
    if (first?.charge_period_start) {
      return new Date(first.charge_period_start).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    }
    return fallback
  }

  function renderItemsTable(sectionItems: InvoiceLineItem[]) {
    return (
      <div className="overflow-x-auto rounded-xl border border-[#d7e4ee]">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[#d7e4ee] bg-[#f8fbfe] text-left text-xs font-semibold text-[#4f6781]">
              <th className="px-3 py-2">Item</th>
              <th className="px-3 py-2">Description</th>
              <th className="px-3 py-2 text-right">Qty</th>
              <th className="px-3 py-2 text-right">Unit price</th>
              <th className="px-3 py-2 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {sectionItems.map(item => (
              <tr key={item.id} className="border-b border-[#d7e4ee] last:border-0">
                <td className="px-3 py-2">
                  <span className="font-mono text-xs font-semibold text-[#015596]">{item.product_code || '-'}</span>
                  {item.is_custom && (
                    <span className="ml-1.5 inline-block rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">Manual</span>
                  )}
                </td>
                <td className="px-3 py-2 text-[#4f6781]">{item.description}</td>
                <td className="px-3 py-2 text-right tabular-nums text-[#0b1b2b]">{item.qty}</td>
                <td className="px-3 py-2 text-right tabular-nums text-[#0b1b2b]">{money(item.unit_price)}</td>
                <td className="px-3 py-2 text-right tabular-nums font-medium text-[#0b1b2b]">{money(item.total_price)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {/* Navigation */}
      <button onClick={onBack} className="text-sm font-medium text-[#015596] hover:underline">
        &larr; Back to invoices
      </button>

      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h2 className="text-xl font-semibold text-[#015596]">
              {invoice.invoice_number ?? `Invoice #${invoice.id}`}
            </h2>
            <StatusBadge status={invoice.status} />
          </div>
          <p className="mt-1 text-sm text-[#4f6781]">
            {fmtDate(invoice.billing_period_start)} to {fmtDate(invoice.billing_period_end)}
          </p>
        </div>
        <a
          href={getApiUrl(`/api/invoices/${invoice.id}/pdf`)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#015596] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#01447a]"
        >
          Download PDF
        </a>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] p-4">
          <p className="text-xs font-semibold text-[#4f6781]">Line items</p>
          <p className="mt-1 text-2xl font-bold text-[#0b1b2b]">{items.length}</p>
        </div>
        <div className="rounded-xl border border-[#d7e4ee] bg-[#eef8f7] p-4">
          <p className="text-xs font-semibold text-[#4f6781]">Total</p>
          <p className="mt-1 text-2xl font-bold text-[#0b1b2b]">{money(grandTotal)}</p>
        </div>
        <div className="rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] p-4">
          <p className="text-xs font-semibold text-[#4f6781]">Status</p>
          <p className="mt-2"><StatusBadge status={invoice.status} /></p>
          {invoice.paid_at && <p className="mt-1 text-xs text-[#4f6781]">Paid {fmtDate(invoice.paid_at)}</p>}
        </div>
      </div>

      {/* Fixed charges - current period */}
      {fixedItems.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-[#0b1b2b]">
            Current Period Charges ({periodLabel(fixedItems, fmtDate(invoice.billing_period_start))})
          </h3>
          <div className="mt-2">{renderItemsTable(fixedItems)}</div>
        </div>
      )}

      {/* Usage charges - prior period arrears */}
      {usageItems.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-[#0b1b2b]">
            Prior Period Usage ({periodLabel(usageItems, 'Previous month')})
          </h3>
          <p className="mt-0.5 text-xs text-[#4f6781]">Usage charges are billed one month in arrears.</p>
          <div className="mt-2">{renderItemsTable(usageItems)}</div>
        </div>
      )}

      {/* Fallback if no charge_type separation */}
      {fixedItems.length === 0 && usageItems.length === 0 && items.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-[#0b1b2b]">Charges</h3>
          <div className="mt-2">{renderItemsTable(items)}</div>
        </div>
      )}

      {/* Grand total */}
      <div className="flex justify-end">
        <div className="rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] px-6 py-3 text-right">
          <span className="text-sm text-[#4f6781]">Grand total</span>
          <p className="text-xl font-bold text-[#0b1b2b]">{money(grandTotal)}</p>
        </div>
      </div>

      {/* Notes */}
      {invoice.notes && (
        <div className="rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] p-4">
          <p className="text-xs font-semibold text-[#4f6781]">Notes</p>
          <p className="mt-1 whitespace-pre-wrap text-sm text-[#0b1b2b]">{invoice.notes}</p>
        </div>
      )}
    </div>
  )
}

// ── Main Component ────────────────────────────────────────────

const FREQ_OPTIONS = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
] as const

type FreqKey = 'daily' | 'weekly' | 'monthly'

type EmailRow = {
  email: string
  selected: Set<FreqKey>
  savedSelected: Set<FreqKey>
}

function FreqPills({ selected, onToggle, size = 'sm' }: { selected: Set<FreqKey>; onToggle: (f: FreqKey) => void; size?: 'sm' | 'xs' }) {
  const px = size === 'sm' ? 'px-2.5 py-1' : 'px-2 py-0.5'
  const text = size === 'sm' ? 'text-xs' : 'text-[11px]'
  return (
    <div className="inline-flex rounded-lg border border-[#d7e4ee] overflow-hidden">
      {FREQ_OPTIONS.map(opt => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onToggle(opt.value)}
          className={`${px} ${text} font-semibold transition border-r border-[#d7e4ee] last:border-r-0 ${
            selected.has(opt.value)
              ? 'bg-[#015596] text-white'
              : 'bg-white text-[#4f6781] hover:bg-[#f4f8fb]'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  )
}

function AccountingEmailCard() {
  const [rows, setRows] = useState<EmailRow[]>([])
  const [newEmail, setNewEmail] = useState('')
  const [newSelected, setNewSelected] = useState<Set<FreqKey>>(new Set(['monthly']))
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [fadingEmail, setFadingEmail] = useState<string | null>(null)
  const [justAdded, setJustAdded] = useState<string | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    async function load() {
      let admin = false
      try {
        await fetchOwnResellerSettings()
      } catch {
        admin = true
        setIsAdmin(true)
      }
      try {
        const emailRes = await fetchUsageEmailConfig()
        const byEmail: Record<string, Set<FreqKey>> = {}
        for (const c of emailRes.configs) {
          if (!c.enabled) continue
          if (!byEmail[c.recipient_email]) byEmail[c.recipient_email] = new Set()
          for (const f of c.frequency.split(',')) {
            if (f === 'daily' || f === 'weekly' || f === 'monthly') byEmail[c.recipient_email].add(f)
          }
        }
        setRows(
          Object.entries(byEmail).map(([em, freqs]) => ({
            email: em,
            selected: new Set(freqs),
            savedSelected: new Set(freqs),
          }))
        )
      } catch {}
      setLoading(false)
    }
    load()
  }, [])

  function showToast(msg: string) {
    setToast(msg)
    setTimeout(() => setToast(null), 3000)
  }

  function toggleRowFreq(idx: number, freq: FreqKey) {
    setRows(prev => prev.map((r, i) => {
      if (i !== idx) return r
      const next = new Set(r.selected)
      if (next.has(freq)) next.delete(freq)
      else next.add(freq)
      return { ...r, selected: next }
    }))
  }

  const setsEqual = (a: Set<FreqKey>, b: Set<FreqKey>) => a.size === b.size && [...a].every(v => b.has(v))

  async function handleSaveRow(idx: number) {
    const row = rows[idx]
    setSaving(true)
    try {
      const freq = [...row.selected].sort().join(',') || 'monthly'
      await upsertUsageEmailConfig({
        recipient_email: row.email,
        frequency: freq,
        enabled: true,
      })
      if (!isAdmin) {
        await updateOwnResellerSettings({ accounting_email: row.email })
      }
      setRows(prev => prev.map((r, i) => i === idx ? { ...r, savedSelected: new Set(r.selected) } : r))
      showToast(`Updated report schedule for ${row.email}`)
    } catch {} finally {
      setSaving(false)
    }
  }

  async function handleAdd() {
    const trimmed = newEmail.trim().toLowerCase()
    if (!trimmed || !trimmed.includes('@')) return
    if (rows.some(r => r.email === trimmed)) return
    setSaving(true)
    try {
      const freq = [...newSelected].sort().join(',') || 'monthly'
      await upsertUsageEmailConfig({
        recipient_email: trimmed,
        frequency: freq,
        enabled: true,
      })
      if (!isAdmin && rows.length === 0) {
        await updateOwnResellerSettings({ accounting_email: trimmed })
      }
      setRows(prev => [...prev, { email: trimmed, selected: new Set(newSelected), savedSelected: new Set(newSelected) }])
      setNewEmail('')
      setNewSelected(new Set(['monthly']))
      setJustAdded(trimmed)
      setTimeout(() => setJustAdded(null), 2000)
      showToast(`Added ${trimmed}`)
    } catch {} finally {
      setSaving(false)
    }
  }

  async function handleRemove(idx: number) {
    const row = rows[idx]
    setFadingEmail(row.email)
    setSaving(true)
    try {
      await upsertUsageEmailConfig({
        recipient_email: row.email,
        frequency: row.savedSelected.size > 0 ? [...row.savedSelected].sort().join(',') : 'monthly',
        enabled: false,
      })
      if (!isAdmin) {
        await updateOwnResellerSettings({ accounting_email: null })
      }
      setTimeout(() => {
        setRows(prev => prev.filter((_, i) => i !== idx))
        setFadingEmail(null)
        showToast(`Removed ${row.email}`)
      }, 300)
    } catch {
      setFadingEmail(null)
    } finally {
      setSaving(false)
    }
  }

  if (loading) return null

  return (
    <div className="space-y-4">
      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-green-200 bg-green-50 px-4 py-2.5 text-sm font-medium text-green-800">
          <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          {toast}
        </div>
      )}

      <div className="rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] p-5">
        <h3 className="text-sm font-semibold text-[#0b1b2b]">
          {isAdmin ? 'Usage report emails' : 'Accounting contact'}
        </h3>
        <p className="mt-1 text-xs text-[#4f6781]">
          {isAdmin
            ? 'Manage email addresses that receive usage reports. Select any combination of daily, weekly, and monthly.'
            : 'Invoices and usage reports are sent to addresses listed below. Select delivery frequency per recipient.'}
        </p>

        {rows.length > 0 && (
          <div className="mt-4 overflow-hidden rounded-xl border border-[#d7e4ee]">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#d7e4ee] bg-[#f8fbfe] text-left text-xs font-semibold text-[#4f6781]">
                  <th className="px-4 py-2.5">Email</th>
                  <th className="px-4 py-2.5">Frequency</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => {
                  const dirty = !setsEqual(row.selected, row.savedSelected)
                  return (
                    <tr key={row.email} className={`border-b border-[#d7e4ee] last:border-0 transition-all duration-300 ${
                      fadingEmail === row.email ? 'opacity-0 scale-y-0' :
                      justAdded === row.email ? 'bg-green-50' : 'bg-white'
                    }`}>
                      <td className="px-4 py-3">
                        <span className="font-medium text-[#0b1b2b]">{row.email}</span>
                      </td>
                      <td className="px-4 py-3">
                        <FreqPills selected={row.selected} onToggle={f => toggleRowFreq(idx, f)} size="xs" />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          {dirty && (
                            <button
                              type="button"
                              onClick={() => handleSaveRow(idx)}
                              disabled={saving}
                              className="rounded-lg bg-[#015596] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#01447a] transition disabled:opacity-50"
                            >
                              Save
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemove(idx)}
                            disabled={saving}
                            className="rounded-lg px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 transition disabled:opacity-50"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="mt-4">
          <p className="mb-2 text-xs font-medium text-[#4f6781]">Add recipient</p>
          <div className="flex items-center gap-3">
            <input
              type="email"
              value={newEmail}
              onChange={e => setNewEmail(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleAdd()}
              placeholder="email@company.com"
              className="flex-1 rounded-xl border border-[#d7e4ee] bg-white px-3 py-2 text-sm text-[#0b1b2b] outline-none transition focus:border-[#015596] focus:ring-1 focus:ring-[#015596]/20"
            />
            <FreqPills selected={newSelected} onToggle={f => {
              setNewSelected(prev => {
                const next = new Set(prev)
                if (next.has(f)) next.delete(f)
                else next.add(f)
                return next
              })
            }} />
            <Button size="md" onClick={handleAdd} disabled={saving || !newEmail.trim()}>
              {saving ? 'Adding...' : 'Add'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

export function BillingTab() {
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [fadingOut, setFadingOut] = useState<number | null>(null)

  function showToast(msg: string) {
    setToast(msg)
    setTimeout(() => setToast(null), 3000)
  }

  function loadInvoices() {
    setLoading(true)
    setError(null)
    fetchInvoices()
      .then(data => setInvoices(data.invoices))
      .catch(err => setError(err instanceof Error ? err.message : 'Failed to load invoices'))
      .finally(() => setLoading(false))
  }

  useEffect(() => { loadInvoices() }, [])

  const handleRowClick = useCallback(async (invoice: Invoice) => {
    setDetailLoading(true)
    try {
      const detail = await fetchInvoiceDetail(invoice.id)
      setSelectedInvoice(detail)
    } catch {
      setSelectedInvoice({ ...invoice, line_items: [] })
    } finally {
      setDetailLoading(false)
    }
  }, [])

  async function handleDelete(invoiceId: number) {
    setDeleting(true)
    setFadingOut(invoiceId)
    try {
      await deleteInvoice(invoiceId)
      setTimeout(() => {
        setInvoices(prev => prev.filter(inv => inv.id !== invoiceId))
        setFadingOut(null)
        setConfirmDelete(null)
        showToast('Invoice deleted')
      }, 300)
    } catch {
      setFadingOut(null)
    } finally {
      setDeleting(false)
    }
  }

  if (loading || detailLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <svg className="h-8 w-8 animate-spin text-[#015596]" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
      </div>
    )
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
    )
  }

  if (selectedInvoice) {
    return (
      <InvoiceDetailView
        invoice={selectedInvoice}
        onBack={() => setSelectedInvoice(null)}
      />
    )
  }

  if (invoices.length === 0) {
    return (
      <div className="space-y-5">
        <AccountingEmailCard />
        <div className="rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] px-6 py-16 text-center">
          <p className="text-sm font-semibold text-[#0b1b2b]">No invoices yet</p>
          <p className="mt-1 text-sm text-[#4f6781]">Invoices will appear here once they are generated by your account manager.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-green-200 bg-green-50 px-4 py-2.5 text-sm font-medium text-green-800 animate-[fadeIn_0.2s_ease-out]">
          <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          {toast}
        </div>
      )}

      <AccountingEmailCard />

      <div>
        <h2 className="text-lg font-semibold text-[#0b1b2b]">Your invoices</h2>
        <p className="mt-1 text-sm text-[#4f6781]">{invoices.length} invoice{invoices.length !== 1 ? 's' : ''} on file. Click to view details.</p>
      </div>

      <div className="overflow-x-auto rounded-xl border border-[#d7e4ee]">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[#d7e4ee] bg-[#f8fbfe] text-left text-xs font-semibold text-[#4f6781]">
              <th className="px-4 py-3">Invoice</th>
              <th className="px-4 py-3">Reseller</th>
              <th className="px-4 py-3">Period</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Issued</th>
              <th className="px-4 py-3 text-right">Total</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {invoices.map(inv => (
              <tr
                key={inv.id}
                className={`border-b border-[#d7e4ee] transition-all duration-300 hover:bg-[#f4f8fb] last:border-0 ${
                  fadingOut === inv.id ? 'opacity-0 scale-y-0 h-0' : 'opacity-100'
                }`}
              >
                <td className="px-4 py-3">
                  <span className="font-semibold text-[#015596]">{inv.invoice_number ?? `#${inv.id}`}</span>
                </td>
                <td className="px-4 py-3 font-medium text-[#0b1b2b]">{inv.reseller_name || '-'}</td>
                <td className="px-4 py-3 text-[#4f6781]">
                  {fmtDate(inv.billing_period_start)} - {fmtDate(inv.billing_period_end)}
                </td>
                <td className="px-4 py-3"><StatusBadge status={inv.status} /></td>
                <td className="px-4 py-3 text-[#4f6781]">{fmtDate(inv.finalized_at ?? inv.created_at)}</td>
                <td className="px-4 py-3 text-right tabular-nums font-medium text-[#0b1b2b]">{money(inv.total)}</td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleRowClick(inv)}
                    className="text-xs font-semibold text-[#015596] hover:underline"
                  >
                    View &rarr;
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
