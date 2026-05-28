'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/elements/button'
import {
  fetchResellers,
  fetchInvoices,
  fetchInvoiceDetail,
  fetchRateCard,
  generateInvoice,
  createBlankInvoice,
  updateInvoice,
  deleteInvoice,
  addLineItem,
  updateLineItem,
  deleteLineItem,
  finalizeInvoice,
  markInvoicePaid,
  sendInvoiceEmail,
  autoDraftInvoices,
  fetchUpcoming,
} from '@/lib/reseller-api'
import type { Invoice, InvoiceLineItem, ResellerListItem, RateCardProduct, UpcomingReseller } from '@/lib/reseller-api'
import { getApiUrl } from '@/lib/public-api'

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

// ── Invoice Detail / Editor ───────────────────────────────────

function InvoiceDetail({
  invoiceId,
  resellers,
  onBack,
  onDeleted,
}: {
  invoiceId: number
  resellers: ResellerListItem[]
  onBack: () => void
  onDeleted: () => void
}) {
  const [invoice, setInvoice] = useState<Invoice | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [showAddItem, setShowAddItem] = useState(false)
  const [notes, setNotes] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [emailSent, setEmailSent] = useState<string | null>(null)

  const [newDesc, setNewDesc] = useState('')
  const [newQty, setNewQty] = useState('1')
  const [newPrice, setNewPrice] = useState('')
  const [newProductCode, setNewProductCode] = useState('')

  const [rateCard, setRateCard] = useState<RateCardProduct[]>([])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [inv, rc] = await Promise.all([
        fetchInvoiceDetail(invoiceId),
        fetchRateCard(),
      ])
      setInvoice(inv)
      setNotes(inv.notes ?? '')
      setRateCard(rc.products)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load invoice')
    } finally {
      setLoading(false)
    }
  }, [invoiceId])

  useEffect(() => { load() }, [load])

  const isDraft = invoice?.status === 'draft'
  const isFinalized = invoice?.status === 'finalized'
  const items = invoice?.line_items ?? []
  const resellerName = invoice?.reseller_name ?? resellers.find(r => r.id === invoice?.reseller_db_id)?.name ?? `Reseller #${invoice?.reseller_db_id}`

  async function handleFinalize() {
    if (!invoice) return
    setBusy(true)
    try {
      await finalizeInvoice(invoice.id)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to finalize')
    } finally {
      setBusy(false)
    }
  }

  async function handleMarkPaid() {
    if (!invoice) return
    setBusy(true)
    try {
      await markInvoicePaid(invoice.id)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to mark paid')
    } finally {
      setBusy(false)
    }
  }

  async function handleSendEmail() {
    if (!invoice) return
    setBusy(true)
    setEmailSent(null)
    try {
      const res = await sendInvoiceEmail(invoice.id)
      setEmailSent(res.sent_to)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to send email')
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete() {
    if (!invoice) return
    setBusy(true)
    try {
      await deleteInvoice(invoice.id)
      onDeleted()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to delete')
      setBusy(false)
    }
  }

  async function handleNotesBlur() {
    if (!invoice || notes === (invoice.notes ?? '')) return
    try {
      await updateInvoice(invoice.id, { notes })
      await load()
    } catch {}
  }

  async function handleAddItem(e: React.FormEvent) {
    e.preventDefault()
    if (!invoice || !newDesc || !newQty || !newPrice) return
    setBusy(true)
    try {
      await addLineItem(invoice.id, {
        description: newDesc,
        qty: Number(newQty),
        unit_price: Number(newPrice),
        product_code: newProductCode || undefined,
      })
      setShowAddItem(false)
      setNewDesc('')
      setNewQty('1')
      setNewPrice('')
      setNewProductCode('')
      await load()
    } catch (e2) {
      setError(e2 instanceof Error ? e2.message : 'Failed to add item')
    } finally {
      setBusy(false)
    }
  }

  async function handleUpdateItem(itemId: number, data: { qty?: number; unit_price?: number; description?: string }) {
    if (!invoice) return
    try {
      await updateLineItem(invoice.id, itemId, data)
      await load()
    } catch {}
  }

  async function handleDeleteItem(itemId: number) {
    if (!invoice) return
    try {
      await deleteLineItem(invoice.id, itemId)
      await load()
    } catch {}
  }

  if (loading) return <div className="flex items-center justify-center py-20 text-sm text-[#4f6781]">Loading invoice...</div>
  if (!invoice) return <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error || 'Invoice not found'}</div>

  return (
    <div className="space-y-5">
      {/* Navigation */}
      <button onClick={onBack} className="text-sm font-medium text-[#015596] hover:underline">
        &larr; Back to invoices
      </button>

      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.11em] text-[#0e7c86]">{resellerName}</p>
          <div className="mt-1 flex items-center gap-3">
            <h2 className="text-xl font-semibold text-[#015596]">
              {invoice.invoice_number || `Draft #${invoice.id}`}
            </h2>
            <StatusBadge status={invoice.status} />
          </div>
          <p className="mt-1 text-sm text-[#4f6781]">
            {fmtDate(invoice.billing_period_start)} to {fmtDate(invoice.billing_period_end)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href={getApiUrl(`/api/invoices/${invoice.id}/pdf`)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#d7e4ee] px-3 py-1.5 text-xs font-semibold text-[#015596] hover:bg-[#f4f8fb]"
          >
            Download PDF
          </a>
          {isDraft && (
            <Button size="md" onClick={handleFinalize} disabled={busy}>
              {busy ? 'Finalizing...' : 'Finalize'}
            </Button>
          )}
          {isFinalized && (
            <>
              <Button size="md" onClick={handleMarkPaid} disabled={busy}>
                {busy ? 'Processing...' : 'Mark paid'}
              </Button>
              <button
                onClick={handleSendEmail}
                disabled={busy}
                className="rounded-lg border border-[#d7e4ee] px-3 py-1.5 text-xs font-semibold text-[#015596] hover:bg-[#f4f8fb] disabled:opacity-50"
              >
                Email invoice
              </button>
            </>
          )}
          {!confirmDelete && (
            <button onClick={() => setConfirmDelete(true)} className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50">
              Delete
            </button>
          )}
          {confirmDelete && (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5">
              <span className="text-xs text-red-600">Delete this invoice?</span>
              <button onClick={handleDelete} disabled={busy} className="rounded bg-red-600 px-2.5 py-0.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50">
                {busy ? '...' : 'Yes'}
              </button>
              <button onClick={() => setConfirmDelete(false)} className="text-xs font-semibold text-red-600 hover:underline">
                No
              </button>
            </div>
          )}
        </div>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {emailSent && <p className="text-sm text-green-700">Invoice emailed to {emailSent}</p>}

      {/* Summary cards */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] p-4">
          <p className="text-xs font-semibold text-[#4f6781]">Line items</p>
          <p className="mt-1 text-2xl font-bold text-[#0b1b2b]">{items.length}</p>
          <p className="mt-0.5 text-xs text-[#4f6781]">{items.filter(i => i.is_auto).length} auto, {items.filter(i => i.is_custom).length} manual</p>
        </div>
        <div className="rounded-xl border border-[#d7e4ee] bg-[#eef8f7] p-4">
          <p className="text-xs font-semibold text-[#4f6781]">Total</p>
          <p className="mt-1 text-2xl font-bold text-[#0b1b2b]">{money(invoice.total)}</p>
          <p className="mt-0.5 text-xs text-[#4f6781]">
            {isDraft ? 'Editable - add or adjust items below' : 'Locked'}
          </p>
        </div>
        <div className="rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] p-4">
          <p className="text-xs font-semibold text-[#4f6781]">Timeline</p>
          <p className="mt-1 text-sm text-[#0b1b2b]">Created {fmtDate(invoice.created_at)}</p>
          {invoice.finalized_at && <p className="text-sm text-[#0b1b2b]">Finalized {fmtDate(invoice.finalized_at)}</p>}
          {invoice.paid_at && <p className="text-sm text-green-700 font-semibold">Paid {fmtDate(invoice.paid_at)}</p>}
        </div>
      </div>

      {/* Line items */}
      <div>
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#0b1b2b]">Line items</h3>
          {isDraft && (
            <button
              onClick={() => setShowAddItem(!showAddItem)}
              className="text-xs font-semibold text-[#0e7c86] hover:underline"
            >
              {showAddItem ? 'Cancel' : '+ Add item'}
            </button>
          )}
        </div>

        {showAddItem && (
          <form onSubmit={handleAddItem} className="mt-2 rounded-lg border border-[#d7e4ee] bg-[#f8fbfe] p-3 space-y-2">
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="text-xs font-semibold text-[#4f6781]">Product (optional)</label>
                <select
                  value={newProductCode}
                  onChange={e => {
                    setNewProductCode(e.target.value)
                    const p = rateCard.find(r => r.product_code === e.target.value)
                    if (p) {
                      setNewDesc(p.description)
                      setNewPrice(String(p.partner_price))
                    }
                  }}
                  className="mt-1 block w-full rounded-lg border border-[#d7e4ee] px-2 py-1.5 text-sm"
                >
                  <option value="">Custom item</option>
                  {rateCard.map(p => (
                    <option key={p.product_code} value={p.product_code}>
                      {p.product_code} - {p.description} ({money(p.partner_price)})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="text-xs font-semibold text-[#4f6781]">Description</label>
                <input
                  value={newDesc}
                  onChange={e => setNewDesc(e.target.value)}
                  placeholder="What is this charge for?"
                  className="mt-1 block w-full rounded-lg border border-[#d7e4ee] px-2 py-1.5 text-sm"
                  required
                />
              </div>
              <div className="w-20">
                <label className="text-xs font-semibold text-[#4f6781]">Qty</label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={newQty}
                  onChange={e => setNewQty(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-[#d7e4ee] px-2 py-1.5 text-sm text-right"
                  required
                />
              </div>
              <div className="w-28">
                <label className="text-xs font-semibold text-[#4f6781]">Unit price</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={newPrice}
                  onChange={e => setNewPrice(e.target.value)}
                  placeholder="0.00"
                  className="mt-1 block w-full rounded-lg border border-[#d7e4ee] px-2 py-1.5 text-sm text-right"
                  required
                />
              </div>
              <Button size="md" type="submit" disabled={busy}>
                {busy ? 'Saving...' : 'Add'}
              </Button>
            </div>
          </form>
        )}

        <div className="mt-2 overflow-x-auto rounded-xl border border-[#d7e4ee]">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#d7e4ee] bg-[#f8fbfe] text-left text-xs font-semibold text-[#4f6781]">
                <th className="px-3 py-2">Product</th>
                <th className="px-3 py-2">Description</th>
                <th className="px-3 py-2 text-right">Qty</th>
                <th className="px-3 py-2 text-right">Unit price</th>
                <th className="px-3 py-2 text-right">Total</th>
                {isDraft && <th className="px-3 py-2"></th>}
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td colSpan={isDraft ? 6 : 5} className="px-3 py-8 text-center text-sm text-[#4f6781]">
                    No line items yet. {isDraft ? 'Click "+ Add item" to add charges.' : ''}
                  </td>
                </tr>
              ) : items.map(item => (
                <tr key={item.id} className="border-b border-[#d7e4ee] last:border-0">
                  <td className="px-3 py-2">
                    <span className="font-mono text-xs font-semibold text-[#015596]">{item.product_code || '-'}</span>
                    {item.is_custom && (
                      <span className="ml-1.5 inline-block rounded bg-[#ff9f01]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#ff9f01]">Manual</span>
                    )}
                    {item.is_auto && (
                      <span className="ml-1.5 inline-block rounded bg-[#015596]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#015596]">Auto</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-[#4f6781]">
                    {isDraft ? (
                      <input
                        defaultValue={item.description}
                        onBlur={e => {
                          if (e.target.value !== item.description) handleUpdateItem(item.id, { description: e.target.value })
                        }}
                        className="w-full rounded border border-transparent px-1.5 py-0.5 text-sm text-[#0b1b2b] outline-none hover:border-[#d7e4ee] focus:border-[#015596]"
                      />
                    ) : item.description}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-[#0b1b2b]">
                    {isDraft ? (
                      <input
                        type="number"
                        step="1"
                        defaultValue={item.qty}
                        onBlur={e => {
                          const v = Number(e.target.value)
                          if (v !== item.qty) handleUpdateItem(item.id, { qty: v })
                        }}
                        className="w-16 rounded border border-transparent px-1.5 py-0.5 text-right text-sm outline-none hover:border-[#d7e4ee] focus:border-[#015596]"
                      />
                    ) : item.qty}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-[#0b1b2b]">
                    {isDraft ? (
                      <input
                        type="number"
                        step="0.01"
                        defaultValue={item.unit_price}
                        onBlur={e => {
                          const v = Number(e.target.value)
                          if (v !== item.unit_price) handleUpdateItem(item.id, { unit_price: v })
                        }}
                        className="w-20 rounded border border-transparent px-1.5 py-0.5 text-right text-sm outline-none hover:border-[#d7e4ee] focus:border-[#015596]"
                      />
                    ) : money(item.unit_price)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums font-medium text-[#0b1b2b]">{money(item.total_price)}</td>
                  {isDraft && (
                    <td className="px-3 py-2 text-right">
                      <button onClick={() => handleDeleteItem(item.id)} className="text-xs text-red-500 hover:underline">Remove</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
            {items.length > 0 && (
              <tfoot>
                <tr className="border-t border-[#d7e4ee] bg-[#f8fbfe]">
                  <td colSpan={isDraft ? 4 : 3} className="px-3 py-2 text-right text-xs font-semibold text-[#4f6781]">Total</td>
                  <td className="px-3 py-2 text-right tabular-nums text-lg font-bold text-[#0b1b2b]">{money(invoice.total)}</td>
                  {isDraft && <td />}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Notes */}
      {isDraft ? (
        <div>
          <label className="text-xs font-semibold text-[#4f6781]">Notes</label>
          <textarea
            value={notes}
            onChange={e => setNotes(e.target.value)}
            onBlur={handleNotesBlur}
            rows={2}
            className="mt-1 w-full rounded-lg border border-[#d7e4ee] px-3 py-2 text-sm outline-none focus:border-[#015596]"
            placeholder="Internal notes (only visible to admins)"
          />
        </div>
      ) : invoice.notes ? (
        <div className="rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] p-4">
          <p className="text-xs font-semibold text-[#4f6781]">Notes</p>
          <p className="mt-1 whitespace-pre-wrap text-sm text-[#0b1b2b]">{invoice.notes}</p>
        </div>
      ) : null}
    </div>
  )
}

// ── Main Component ────────────────────────────────────────────

type StatusFilter = 'all' | 'draft' | 'finalized' | 'paid'

export function AdminInvoicesTab() {
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [resellers, setResellers] = useState<ResellerListItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<StatusFilter>('all')
  const [editingId, setEditingId] = useState<number | null>(null)
  const [showGenerate, setShowGenerate] = useState(false)

  const [genResellerId, setGenResellerId] = useState('')
  const [genMonth, setGenMonth] = useState(() => new Date().toISOString().slice(0, 7))
  const [genMode, setGenMode] = useState<'usage' | 'blank'>('usage')
  const [genBusy, setGenBusy] = useState(false)
  const [genError, setGenError] = useState<string | null>(null)
  const [upcoming, setUpcoming] = useState<UpcomingReseller[]>([])
  const [showUpcoming, setShowUpcoming] = useState(false)
  const [draftBusy, setDraftBusy] = useState(false)
  const [draftResult, setDraftResult] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [invData, resData, upData] = await Promise.all([
        fetchInvoices(),
        fetchResellers(),
        fetchUpcoming(),
      ])
      setInvoices(invData.invoices)
      setResellers(resData.resellers)
      setUpcoming(upData.upcoming)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load data')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { loadData() }, [loadData])

  const resellerMap = useMemo(() => {
    const m = new Map<number, string>()
    for (const r of resellers) m.set(r.id, r.name)
    return m
  }, [resellers])

  const counts = useMemo(() => {
    const c = { all: invoices.length, draft: 0, finalized: 0, paid: 0 }
    for (const inv of invoices) c[inv.status]++
    return c
  }, [invoices])

  const filtered = filter === 'all' ? invoices : invoices.filter(inv => inv.status === filter)

  async function handleAutoDraft() {
    setDraftBusy(true)
    setDraftResult(null)
    try {
      const res = await autoDraftInvoices()
      setDraftResult(`Created ${res.created} draft(s), skipped ${res.skipped}`)
      await loadData()
    } catch (e) {
      setDraftResult(e instanceof Error ? e.message : 'Failed to auto-draft')
    } finally {
      setDraftBusy(false)
    }
  }

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault()
    if (!genResellerId || !genMonth) return
    setGenBusy(true)
    setGenError(null)
    try {
      const result = genMode === 'usage'
        ? await generateInvoice(Number(genResellerId), genMonth)
        : await createBlankInvoice(Number(genResellerId), genMonth)
      setShowGenerate(false)
      setGenResellerId('')
      await loadData()
      setEditingId(result.invoice.id)
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Failed to create invoice')
    } finally {
      setGenBusy(false)
    }
  }

  if (editingId !== null) {
    return (
      <InvoiceDetail
        invoiceId={editingId}
        resellers={resellers}
        onBack={() => { setEditingId(null); loadData() }}
        onDeleted={() => { setEditingId(null); loadData() }}
      />
    )
  }

  if (loading) return <div className="flex items-center justify-center py-20 text-sm text-[#4f6781]">Loading invoices...</div>
  if (error) return <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>

  const filterPills: StatusFilter[] = ['all', 'draft', 'finalized', 'paid']

  return (
    <div className="space-y-5">
      {/* Header */}
      <div>
        <h2 className="text-lg font-semibold text-[#0b1b2b]">Invoices</h2>
        <p className="mt-1 text-sm text-[#4f6781]">
          {invoices.length} invoice{invoices.length !== 1 ? 's' : ''} across {resellers.length} reseller{resellers.length !== 1 ? 's' : ''}.
          Generate invoices automatically from usage, then review and finalize.
        </p>
      </div>

      {/* Upcoming Periods */}
      <div className="rounded-xl border border-[#d7e4ee] bg-[#f8fbfe]">
        <button
          onClick={() => setShowUpcoming(!showUpcoming)}
          className="flex w-full items-center justify-between px-4 py-3 text-left"
        >
          <span className="text-sm font-semibold text-[#0b1b2b]">Upcoming Billing Periods</span>
          <span className="text-xs text-[#4f6781]">{showUpcoming ? 'Hide' : 'Show'}</span>
        </button>
        {showUpcoming && (
          <div className="border-t border-[#d7e4ee] px-4 py-3 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs text-[#4f6781]">Next 3 billing periods per reseller. Auto-draft creates empty invoices for resellers whose billing cycle day is today.</p>
              <div className="flex items-center gap-2">
                <Button size="md" onClick={handleAutoDraft} disabled={draftBusy}>
                  {draftBusy ? 'Drafting...' : 'Auto-draft today'}
                </Button>
                {draftResult && <span className="text-xs text-[#4f6781]">{draftResult}</span>}
              </div>
            </div>
            <div className="overflow-x-auto rounded-xl border border-[#d7e4ee]">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#d7e4ee] bg-[#f8fbfe] text-left text-xs font-semibold text-[#4f6781]">
                    <th className="px-3 py-2">Reseller</th>
                    <th className="px-3 py-2 text-center">Cycle day</th>
                    {upcoming[0]?.periods.map((p, i) => (
                      <th key={i} className="px-3 py-2 text-center">{p.period}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {upcoming.map(r => (
                    <tr key={r.reseller_db_id} className="border-b border-[#d7e4ee] last:border-0">
                      <td className="px-3 py-2 font-semibold text-[#015596]">{r.reseller_name}</td>
                      <td className="px-3 py-2 text-center text-[#4f6781]">{r.billing_cycle_day}</td>
                      {r.periods.map((p, i) => (
                        <td key={i} className="px-3 py-2 text-center">
                          {p.status ? (
                            <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${
                              p.status === 'paid' ? 'bg-green-50 text-green-700' :
                              p.status === 'finalized' ? 'bg-blue-50 text-blue-700' :
                              'bg-amber-50 text-amber-700'
                            }`}>{p.status}</span>
                          ) : (
                            <span className="text-xs text-[#4f6781]">--</span>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          {filterPills.map(p => (
            <button
              key={p}
              onClick={() => setFilter(p)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold capitalize transition-colors ${
                filter === p
                  ? 'border-[#015596] bg-[#015596] text-white'
                  : 'border-[#d7e4ee] bg-white text-[#4f6781] hover:bg-[#f4f8fb]'
              }`}
            >
              {p} ({counts[p]})
            </button>
          ))}
        </div>
        <Button size="md" onClick={() => setShowGenerate(v => !v)}>
          {showGenerate ? 'Cancel' : 'New invoice'}
        </Button>
      </div>

      {/* Create invoice form */}
      {showGenerate && (
        <form onSubmit={handleGenerate} className="rounded-lg border border-[#d7e4ee] bg-[#f8fbfe] p-4 space-y-3">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setGenMode('usage')}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                genMode === 'usage'
                  ? 'border-[#0e7c86] bg-[#0e7c86] text-white'
                  : 'border-[#d7e4ee] bg-white text-[#4f6781] hover:bg-[#f4f8fb]'
              }`}
            >
              From usage data
            </button>
            <button
              type="button"
              onClick={() => setGenMode('blank')}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                genMode === 'blank'
                  ? 'border-[#0e7c86] bg-[#0e7c86] text-white'
                  : 'border-[#d7e4ee] bg-white text-[#4f6781] hover:bg-[#f4f8fb]'
              }`}
            >
              Blank invoice
            </button>
          </div>

          <p className="text-xs text-[#4f6781]">
            {genMode === 'usage'
              ? 'Auto-calculates charges from site usage (transcription, recording, storage). You can review and adjust before finalizing.'
              : 'Creates an empty draft for resellers without site data. Add line items manually from the rate card or as custom charges.'}
          </p>

          <div className="flex flex-wrap items-end gap-3">
            <div className="w-56">
              <label className="text-xs font-semibold text-[#4f6781]">Reseller</label>
              <select
                value={genResellerId}
                onChange={e => setGenResellerId(e.target.value)}
                className="mt-1 block w-full rounded-lg border border-[#d7e4ee] px-2.5 py-1.5 text-sm outline-none focus:border-[#015596]"
                required
              >
                <option value="">Select a reseller...</option>
                {resellers.map(r => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </select>
            </div>
            <div className="w-44">
              <label className="text-xs font-semibold text-[#4f6781]">Billing month</label>
              <input
                type="month"
                value={genMonth}
                onChange={e => setGenMonth(e.target.value)}
                className="mt-1 block w-full rounded-lg border border-[#d7e4ee] px-2.5 py-1.5 text-sm outline-none focus:border-[#015596]"
                required
              />
            </div>
            <Button size="md" type="submit" disabled={genBusy}>
              {genBusy ? 'Creating...' : genMode === 'usage' ? 'Generate from usage' : 'Create blank'}
            </Button>
          </div>
          {genError && <p className="text-sm text-red-600">{genError}</p>}
        </form>
      )}

      {/* Invoice list */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] px-6 py-16 text-center">
          <p className="text-sm font-semibold text-[#0b1b2b]">No invoices found</p>
          <p className="mt-1 text-sm text-[#4f6781]">
            {filter !== 'all' ? `No ${filter} invoices. Try a different filter.` : 'Click "New invoice" to create one from usage data or start a blank draft.'}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#d7e4ee]">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#d7e4ee] bg-[#f8fbfe] text-left text-xs font-semibold text-[#4f6781]">
                <th className="px-4 py-3">Invoice</th>
                <th className="px-4 py-3">Reseller</th>
                <th className="px-4 py-3">Period</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(inv => (
                <tr
                  key={inv.id}
                  className="cursor-pointer border-b border-[#d7e4ee] transition hover:bg-[#f4f8fb] last:border-0"
                  onClick={() => setEditingId(inv.id)}
                >
                  <td className="px-4 py-3">
                    <span className="font-semibold text-[#015596]">{inv.invoice_number || `Draft #${inv.id}`}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-semibold text-[#0b1b2b]">{inv.reseller_name ?? resellerMap.get(inv.reseller_db_id) ?? '-'}</span>
                  </td>
                  <td className="px-4 py-3 text-[#4f6781]">{fmtDate(inv.billing_period_start)} - {fmtDate(inv.billing_period_end)}</td>
                  <td className="px-4 py-3"><StatusBadge status={inv.status} /></td>
                  <td className="px-4 py-3 text-right tabular-nums font-medium text-[#0b1b2b]">{money(inv.total)}</td>
                  <td className="px-4 py-3 text-right">
                    <span className="text-xs font-semibold text-[#015596]">
                      {inv.status === 'draft' ? 'Edit' : 'View'} &rarr;
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
