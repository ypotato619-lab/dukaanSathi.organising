import { useEffect, useState } from 'react'
import { BarChart3, Download, FileSpreadsheet, TrendingUp, Wallet } from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import api, { getErrorMessage } from '../services/api'
import { EmptyState, ErrorBanner, LoadingCards, PageHeader, StatCard } from '../components/UI'
import { addDaysISO, money, todayISO, triggerDownload } from '../utils/format'

const REPORT_TYPES = [
  { id: 'sales', label: 'Sales Report' },
  { id: 'expenses', label: 'Expense Report' },
  { id: 'inventory', label: 'Inventory Report' },
  { id: 'profit', label: 'Profit Report' },
  { id: 'prices', label: 'Price Comparison Report' },
  { id: 'expiry', label: 'Expiry Report' },
  { id: 'customers', label: 'Customer Payment Report' },
]

export default function ReportsPage() {
  const [preset, setPreset] = useState('30')
  const [startDate, setStartDate] = useState(addDaysISO(-29))
  const [endDate, setEndDate] = useState(todayISO())
  const [analytics, setAnalytics] = useState(null)
  const [reportType, setReportType] = useState('sales')
  const [reportRows, setReportRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const applyPreset = (val) => {
    setPreset(val)
    if (val === 'custom') return
    const days = Number(val)
    setEndDate(todayISO())
    setStartDate(days === 1 ? todayISO() : addDaysISO(-(days - 1)))
  }

  const loadAll = async () => {
    setLoading(true)
    setError('')
    try {
      const [aRes, rRes] = await Promise.all([
        api.get('/api/dashboard/analytics', { params: { start_date: startDate, end_date: endDate } }),
        api.get(`/api/reports/${reportType}`, { params: { start_date: startDate, end_date: endDate, format: 'json' } }),
      ])
      setAnalytics(aRes.data)
      setReportRows(rRes.data.rows || [])
    } catch (e) {
      setError(getErrorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [startDate, endDate, reportType])

  const handleExportCsv = async () => {
    try {
      const res = await api.get(`/api/reports/${reportType}`, {
        params: { start_date: startDate, end_date: endDate, format: 'csv' },
        responseType: 'blob',
      })
      triggerDownload(res.data, `dukaansathi_${reportType}_report.csv`)
    } catch (e) {
      setError(getErrorMessage(e))
    }
  }

  const k = analytics?.kpis

  return (
    <div className="space-y-6">
      <PageHeader
        badge="ANALYTICS & REPORTS"
        title="Business Intelligence & CSV Reports"
        subtitle="Filter performance across custom date ranges and export verified reports for accounting or review."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: '1', label: 'Today' },
              { id: '7', label: '7 Days' },
              { id: '30', label: '30 Days' },
              { id: '90', label: '3 Months' },
              { id: 'custom', label: 'Custom' },
            ].map((p) => (
              <button
                key={p.id}
                onClick={() => applyPreset(p.id)}
                className={`rounded-xl px-3 py-2 text-xs font-semibold ${preset === p.id ? 'bg-navy text-white' : 'border border-[#dce6e0] bg-white text-muted hover:text-ink'}`}
              >
                {p.label}
              </button>
            ))}
          </div>
        }
      />

      {preset === 'custom' && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#dce6e0] bg-white p-3 text-xs">
          <span className="font-semibold text-ink">Custom Range:</span>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="form-control !w-auto" />
          <span className="text-muted">to</span>
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="form-control !w-auto" />
        </div>
      )}

      <ErrorBanner message={error} onRetry={loadAll} />

      {loading ? (
        <LoadingCards count={4} />
      ) : k ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Revenue" value={money(k.revenue)} sub={`Gross Profit: ${money(k.gross_profit)}`} icon={TrendingUp} tone="green" />
          <StatCard label="Operating Expenses" value={money(k.operating_expenses)} sub={`Est. Operating Profit: ${money(k.estimated_operating_profit)}`} icon={Wallet} tone="red" />
          <StatCard label="Inventory Value" value={money(k.inventory_value)} sub={`Expiry Risk (<=30d): ${money(k.expiry_risk_value)}`} icon={BarChart3} tone="navy" />
          <StatCard label="Outstanding Payments" value={money(k.outstanding_payments)} sub="Pending customer invoices" icon={FileSpreadsheet} tone="amber" />
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="panel">
          <h2 className="font-display text-base font-bold text-ink">Revenue vs Expenses Over Time</h2>
          {analytics?.revenue_vs_expenses?.length ? (
            <div className="mt-4 h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={analytics.revenue_vs_expenses} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf2ef" />
                  <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ border: '1px solid #dce6e0', borderRadius: 12, fontSize: 12 }} />
                  <Area type="monotone" dataKey="revenue" name="Revenue (₹)" stroke="#1E8E65" fill="#1E8E65" fillOpacity={0.18} />
                  <Area type="monotone" dataKey="expenses" name="Expenses (₹)" stroke="#dc2626" fill="#dc2626" fillOpacity={0.08} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No data in selected date range" body="Select a wider range or record sales and expenses." />
          )}
        </div>

        <div className="panel">
          <h2 className="font-display text-base font-bold text-ink">Sales by Product & Category</h2>
          {analytics?.sales_by_product?.length ? (
            <div className="mt-4 h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.sales_by_product} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf2ef" />
                  <XAxis dataKey="name" tick={{ fontSize: 9, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ border: '1px solid #dce6e0', borderRadius: 12, fontSize: 12 }} />
                  <Bar dataKey="revenue" name="Revenue (₹)" fill="#0F2438" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No product sales in selected range" body="Completed sales will appear here." />
          )}
        </div>
      </div>

      {/* Interactive Report Table & CSV Export */}
      <div className="panel space-y-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex flex-wrap gap-2">
            {REPORT_TYPES.map((rt) => (
              <button
                key={rt.id}
                onClick={() => setReportType(rt.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${reportType === rt.id ? 'bg-forest text-white' : 'bg-[#f4f7f5] text-muted hover:text-ink'}`}
              >
                {rt.label}
              </button>
            ))}
          </div>
          <button onClick={handleExportCsv} className="inline-flex items-center gap-1.5 rounded-xl bg-navy px-4 py-2 text-xs font-semibold text-white hover:bg-[#173552]">
            <Download size={14} /> Export CSV
          </button>
        </div>

        {reportRows.length === 0 ? (
          <EmptyState title="No rows for this report" body="Adjust the date filter or add records in this module." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="bg-[#f8faf8] text-[10px] uppercase text-muted">
                <tr>
                  {Object.keys(reportRows[0]).map((col) => (
                    <th key={col} className="px-3.5 py-2.5">{col.replace(/_/g, ' ')}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {reportRows.slice(0, 50).map((row, idx) => (
                  <tr key={idx} className="border-t border-[#edf2ef]">
                    {Object.values(row).map((val, cIdx) => (
                      <td key={cIdx} className="px-3.5 py-2.5">{String(val ?? '—')}</td>
                    ))}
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
