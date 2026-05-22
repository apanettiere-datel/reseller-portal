'use client'

import {
  fetchInvoices,
  fetchInvoiceDetail,
  fetchOwnResellerSettings,
  updateOwnResellerSettings,
  type Invoice,
  type InvoiceLineItem,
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

function AccountingEmailCard() {
  const [email, setEmail] = useState('')
  const [savedEmail, setSavedEmail] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    fetchOwnResellerSettings()
      .then(s => {
        setEmail(s.accounting_email || '')
        setSavedEmail(s.accounting_email)
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  async function handleSave() {
    setSaving(true)
    try {
      const res = await updateOwnResellerSettings({ accounting_email: email.trim() || null })
      setSavedEmail(res.accounting_email)
    } catch {
    } finally {
      setSaving(false)
    }
  }

  if (loading) return null

  return (
    <div className="rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] p-4">
      <h3 className="text-sm font-semibold text-[#0b1b2b]">Accounting contact</h3>
      <p className="mt-1 text-xs text-[#4f6781]">Invoices and billing notifications will be sent to this email address.</p>
      <div className="mt-3 flex items-end gap-2">
        <div className="flex-1">
          <input
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="accounting@company.com"
            className="block w-full rounded-lg border border-[#d7e4ee] px-2.5 py-1.5 text-sm outline-none focus:border-[#015596]"
          />
        </div>
        <Button size="md" onClick={handleSave} disabled={saving || email === (savedEmail || '')}>
          {saving ? 'Saving...' : 'Save'}
        </Button>
      </div>
      {savedEmail && (
        <p className="mt-2 text-xs text-green-700">Currently set to: {savedEmail}</p>
      )}
    </div>
  )
}

export function BillingTab() {
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    fetchInvoices()
      .then(data => { if (!cancelled) setInvoices(data.invoices) })
      .catch(err => { if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load invoices') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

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
                onClick={() => handleRowClick(inv)}
                className="cursor-pointer border-b border-[#d7e4ee] transition hover:bg-[#f4f8fb] last:border-0"
              >
                <td className="px-4 py-3">
                  <span className="font-semibold text-[#015596]">{inv.invoice_number ?? `#${inv.id}`}</span>
                </td>
                <td className="px-4 py-3 text-[#4f6781]">
                  {fmtDate(inv.billing_period_start)} - {fmtDate(inv.billing_period_end)}
                </td>
                <td className="px-4 py-3"><StatusBadge status={inv.status} /></td>
                <td className="px-4 py-3 text-[#4f6781]">{fmtDate(inv.finalized_at ?? inv.created_at)}</td>
                <td className="px-4 py-3 text-right tabular-nums font-medium text-[#0b1b2b]">{money(inv.total)}</td>
                <td className="px-4 py-3 text-right">
                  <span className="text-xs font-semibold text-[#015596]">View &rarr;</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
