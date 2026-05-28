'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  fetchUsageActivity,
  fetchRecordingStorage,
  type UsageDailySummary,
  type RecordingStorageInfo,
} from '@/lib/reseller-api'

type ViewMode = 'daily' | 'weekly' | 'monthly'

function formatDate(dateStr: string, mode?: ViewMode) {
  const d = new Date(dateStr + 'T00:00:00')
  if (mode === 'monthly') return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function getDefaultDateRange() {
  const now = new Date()
  const to = now.toISOString().slice(0, 10)
  const from = new Date(now.getTime() - 30 * 86400000).toISOString().slice(0, 10)
  return { from, to }
}

function groupByWeek(rows: UsageDailySummary[]): UsageDailySummary[] {
  const weeks: Record<string, UsageDailySummary> = {}
  for (const row of rows) {
    const d = new Date(row.activity_date + 'T00:00:00')
    const dayOfWeek = d.getDay()
    const monday = new Date(d.getTime() - ((dayOfWeek === 0 ? 6 : dayOfWeek - 1) * 86400000))
    const weekKey = `${monday.toISOString().slice(0, 10)}|${row.site_name}`

    if (!weeks[weekKey]) {
      weeks[weekKey] = {
        ...row,
        activity_date: monday.toISOString().slice(0, 10),
      }
    } else {
      const w = weeks[weekKey]
      w.total_calls += row.total_calls
      w.inbound_calls += row.inbound_calls
      w.outbound_calls += row.outbound_calls
      w.internal_calls += row.internal_calls
      w.external_calls += row.external_calls
      w.total_call_minutes += row.total_call_minutes
      w.recording_count += row.recording_count
      w.recording_minutes += row.recording_minutes
      w.transcription_count += row.transcription_count
      w.transcription_minutes += row.transcription_minutes
    }
  }
  return Object.values(weeks).sort((a, b) => b.activity_date.localeCompare(a.activity_date))
}

function groupByMonth(rows: UsageDailySummary[]): UsageDailySummary[] {
  const months: Record<string, UsageDailySummary> = {}
  for (const row of rows) {
    const monthKey = `${row.activity_date.slice(0, 7)}|${row.site_name}`

    if (!months[monthKey]) {
      months[monthKey] = {
        ...row,
        activity_date: row.activity_date.slice(0, 7) + '-01',
      }
    } else {
      const m = months[monthKey]
      m.total_calls += row.total_calls
      m.inbound_calls += row.inbound_calls
      m.outbound_calls += row.outbound_calls
      m.internal_calls += row.internal_calls
      m.external_calls += row.external_calls
      m.total_call_minutes += row.total_call_minutes
      m.recording_count += row.recording_count
      m.recording_minutes += row.recording_minutes
      m.transcription_count += row.transcription_count
      m.transcription_minutes += row.transcription_minutes
    }
  }
  return Object.values(months).sort((a, b) => b.activity_date.localeCompare(a.activity_date))
}

export function UsageActivityTab({ resellerId }: { resellerId?: number }) {
  const [view, setView] = useState<ViewMode>('daily')
  const [usage, setUsage] = useState<UsageDailySummary[]>([])
  const [storage, setStorage] = useState<RecordingStorageInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const defaults = useMemo(() => getDefaultDateRange(), [])
  const [fromDate, setFromDate] = useState(defaults.from)
  const [toDate, setToDate] = useState(defaults.to)

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [usageRes, storageRes] = await Promise.all([
        fetchUsageActivity({ reseller_id: resellerId, from_date: fromDate, to_date: toDate }),
        fetchRecordingStorage(resellerId),
      ])
      setUsage(usageRes.usage)
      setStorage(storageRes.sites)
    } catch (e: any) {
      setError(e.message || 'Failed to load usage data')
    } finally {
      setLoading(false)
    }
  }, [resellerId, fromDate, toDate])

  useEffect(() => {
    loadData()
  }, [loadData])

  const displayRows = view === 'monthly' ? groupByMonth(usage) : view === 'weekly' ? groupByWeek(usage) : usage

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h2 className="text-2xl font-semibold text-[#015596]">Usage Activity</h2>
        <p className="mt-1 text-sm text-[#4f6781]">
          View daily or weekly usage across your sites. Billed monthly.
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex rounded-lg border border-[#d9ece6] overflow-hidden">
          <button
            type="button"
            onClick={() => setView('daily')}
            className={`px-4 py-2 text-sm font-semibold transition ${
              view === 'daily' ? 'bg-[#015596] text-white' : 'bg-white text-[#123458] hover:bg-[#e8f1f8]'
            }`}
          >
            Daily
          </button>
          <button
            type="button"
            onClick={() => setView('weekly')}
            className={`px-4 py-2 text-sm font-semibold transition ${
              view === 'weekly' ? 'bg-[#015596] text-white' : 'bg-white text-[#123458] hover:bg-[#e8f1f8]'
            }`}
          >
            Weekly
          </button>
          <button
            type="button"
            onClick={() => setView('monthly')}
            className={`px-4 py-2 text-sm font-semibold transition ${
              view === 'monthly' ? 'bg-[#015596] text-white' : 'bg-white text-[#123458] hover:bg-[#e8f1f8]'
            }`}
          >
            Monthly
          </button>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-sm font-medium text-[#4f6781]">From</label>
          <input
            type="date"
            value={fromDate}
            onChange={e => setFromDate(e.target.value)}
            className="rounded-lg border border-[#d9ece6] px-3 py-2 text-sm text-[#123458]"
          />
        </div>
        <div className="flex items-center gap-2">
          <label className="text-sm font-medium text-[#4f6781]">To</label>
          <input
            type="date"
            value={toDate}
            onChange={e => setToDate(e.target.value)}
            className="rounded-lg border border-[#d9ece6] px-3 py-2 text-sm text-[#123458]"
          />
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-600">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-16 text-sm text-[#4f6781]">Loading usage data...</div>
      ) : displayRows.length === 0 ? (
        <div className="flex items-center justify-center py-16 text-sm text-[#4f6781]">No usage data for this period.</div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[#d9ece6]">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#d9ece6] bg-[#f4f9f7]">
                <th className="px-4 py-3 text-left font-semibold text-[#123458]">{view === 'monthly' ? 'Month' : view === 'weekly' ? 'Week Of' : 'Date'}</th>
                <th className="px-4 py-3 text-left font-semibold text-[#123458]">Site</th>
                <th className="px-4 py-3 text-right font-semibold text-[#123458]">Total Calls</th>
                <th className="px-4 py-3 text-right font-semibold text-[#123458]">Inbound</th>
                <th className="px-4 py-3 text-right font-semibold text-[#123458]">Outbound</th>
                <th className="px-4 py-3 text-right font-semibold text-[#123458]">Call Min</th>
                <th className="px-4 py-3 text-right font-semibold text-[#123458]">Recordings</th>
                <th className="px-4 py-3 text-right font-semibold text-[#123458]">Rec Min</th>
                <th className="px-4 py-3 text-right font-semibold text-[#123458]">Transcriptions</th>
                <th className="px-4 py-3 text-right font-semibold text-[#123458]">Trans Min</th>
              </tr>
            </thead>
            <tbody>
              {displayRows.map((row, i) => (
                <tr key={`${row.activity_date}-${row.site_name}-${i}`} className="border-b border-[#d9ece6] last:border-0 hover:bg-[#f4f9f7]/60">
                  <td className="px-4 py-3 text-[#123458]">{formatDate(row.activity_date, view)}</td>
                  <td className="px-4 py-3 text-[#123458] font-medium">{row.site_name}</td>
                  <td className="px-4 py-3 text-right text-[#123458]">{row.total_calls.toLocaleString()}</td>
                  <td className="px-4 py-3 text-right text-[#4f6781]">{row.inbound_calls.toLocaleString()}</td>
                  <td className="px-4 py-3 text-right text-[#4f6781]">{row.outbound_calls.toLocaleString()}</td>
                  <td className="px-4 py-3 text-right text-[#123458]">{row.total_call_minutes.toLocaleString(undefined, { maximumFractionDigits: 1 })}</td>
                  <td className="px-4 py-3 text-right text-[#123458]">{row.recording_count.toLocaleString()}</td>
                  <td className="px-4 py-3 text-right text-[#4f6781]">{row.recording_minutes.toLocaleString(undefined, { maximumFractionDigits: 1 })}</td>
                  <td className="px-4 py-3 text-right text-[#123458]">{row.transcription_count.toLocaleString()}</td>
                  <td className="px-4 py-3 text-right text-[#4f6781]">{row.transcription_minutes.toLocaleString(undefined, { maximumFractionDigits: 1 })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Recording Storage Section */}
      {storage.length > 0 && (
        <div>
          <h3 className="text-lg font-semibold text-[#015596] mb-3">Recording Storage</h3>
          <div className="overflow-x-auto rounded-lg border border-[#d9ece6]">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#d9ece6] bg-[#f4f9f7]">
                  <th className="px-4 py-3 text-left font-semibold text-[#123458]">Site</th>
                  <th className="px-4 py-3 text-right font-semibold text-[#123458]">Started</th>
                  <th className="px-4 py-3 text-right font-semibold text-[#123458]">Retention (days)</th>
                  <th className="px-4 py-3 text-right font-semibold text-[#123458]">Cumulative Hours</th>
                  <th className="px-4 py-3 text-right font-semibold text-[#123458]">Last Updated</th>
                </tr>
              </thead>
              <tbody>
                {storage.map(site => (
                  <tr key={site.site_id} className="border-b border-[#d9ece6] last:border-0 hover:bg-[#f4f9f7]/60">
                    <td className="px-4 py-3 text-[#123458] font-medium">{site.site_name}</td>
                    <td className="px-4 py-3 text-right text-[#4f6781]">{site.recording_start_date ? formatDate(site.recording_start_date) : '—'}</td>
                    <td className="px-4 py-3 text-right text-[#4f6781]">{site.retention_days ?? '—'}</td>
                    <td className="px-4 py-3 text-right text-[#123458] font-semibold">{site.cumulative_recording_hours.toLocaleString(undefined, { maximumFractionDigits: 1 })}</td>
                    <td className="px-4 py-3 text-right text-[#4f6781]">{site.cumulative_last_updated ? formatDate(site.cumulative_last_updated.slice(0, 10)) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
