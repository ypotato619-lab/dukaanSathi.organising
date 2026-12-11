import { useEffect, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, Info, Sparkles, TrendingUp, Wallet } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import api, { getErrorMessage } from '../services/api'
import { EmptyState, ErrorBanner, LoadingCards, PageHeader, StatCard, StatusBadge } from '../components/UI'
import { fmtDate, money } from '../utils/format'

export default function CashFlowPage() {
  const [period, setPeriod] = useState('daily')
  const [summary, setSummary] = useState(null)
  const [analytics, setAnalytics] = useState(null)
  const [forecast, setForecast] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadAll = async (p = period) => {
    setLoading(true)
    setError('')
    try {
      const [sRes, aRes, fRes] = await Promise.all([
        api.get('/api/cashflow/summary'),
        api.get('/api/cashflow/analytics', { params: { period: p } }),
        api.get('/api/ai/cashflow-forecast', { params: { horizon_days: 14 } }),
      ])
      setSummary(sRes.data)
      setAnalytics(aRes.data)
      setForecast(fRes.data)
    } catch (e) {
      setError(getErrorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll(period)
  }, [period])

  return (
    <div className="space-y-6">
      <PageHeader
        badge="CASH FLOW & PROFITABILITY"
        title="Financial & Cash Flow Intelligence"
        subtitle="Clear separation of revenue, COGS, gross profit, operating expenses, and cash-flow estimates."
        actions={
          <div className="inline-flex rounded-xl border border-[#dce6e0] bg-white p-1">
            {['daily', 'weekly', 'monthly'].map((p) => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                  period === p ? 'bg-navy text-white' : 'text-muted hover:text-ink'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        }
      />

      <ErrorBanner message={error} onRetry={() => loadAll(period)} />

      <div className="flex items-start gap-3 rounded-xl border border-[#d7e5dc] bg-[#f1f7f3] p-3.5 text-xs text-forest">
        <Info size={16} className="mt-0.5 shrink-0 text-leaf" />
        <p>
          <b>Accounting transparency:</b> Gross Profit = Revenue − COGS. Estimated Operating Profit = Gross Profit − Operating Expenses. Revenue is never shown as profit.
        </p>
      </div>

      {loading ? (
        <LoadingCards count={4} />
      ) : summary ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Total Revenue" value={money(summary.total_revenue)} sub={`COGS: ${money(summary.cost_of_goods_sold)}`} icon={ArrowDownLeft} tone="green" />
            <StatCard label="Gross Profit" value={money(summary.gross_profit)} sub="Revenue − Cost of Goods Sold" icon={TrendingUp} tone="navy" />
            <StatCard label="Operating Expenses" value={money(summary.operating_expenses)} sub={`Upcoming bills: ${money(summary.upcoming_bills)}`} icon={ArrowUpRight} tone="red" />
            <StatCard label="Estimated Operating Profit" value={money(summary.estimated_operating_profit)} sub={`Pending customer dues: ${money(summary.pending_customer_payments)}`} icon={Wallet} tone="purple" />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label="Cash Inflows" value={money(summary.cash_inflows)} sub="Sales + Invoice collections" icon={ArrowDownLeft} tone="green" />
            <StatCard label="Cash Outflows" value={money(summary.cash_outflows)} sub="Paid operating expenses" icon={ArrowUpRight} tone="amber" />
            <StatCard label="Net Cash Flow" value={money(summary.net_cash_flow)} sub="Inflows − Outflows" icon={Wallet} tone="navy" />
          </div>
        </>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="panel">
          <h2 className="font-display text-base font-bold text-ink">Income vs Expenses ({period})</h2>
          <p className="text-xs text-muted">Actual cash inflows compared against operating outflows</p>
          {analytics?.series?.length ? (
            <div className="mt-4 h-[230px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.series} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf2ef" />
                  <XAxis dataKey="period" tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ border: '1px solid #dce6e0', borderRadius: 12, fontSize: 12 }} />
                  <Bar dataKey="inflow" name="Inflow (₹)" fill="#1E8E65" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="outflow" name="Outflow (₹)" fill="#0F2438" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No cash flow history yet" body="Record sales, payments, or expenses to see income vs expense charts." />
          )}
        </div>

        <div className="panel">
          <h2 className="font-display text-base font-bold text-ink">Cumulative Cash Balance Trend</h2>
          <p className="text-xs text-muted">Running cumulative net balance over time</p>
          {analytics?.series?.length ? (
            <div className="mt-4 h-[230px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={analytics.series} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf2ef" />
                  <XAxis dataKey="period" tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ border: '1px solid #dce6e0', borderRadius: 12, fontSize: 12 }} />
                  <Line type="monotone" dataKey="balance" name="Balance (₹)" stroke="#123B35" strokeWidth={2.5} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No trend data yet" body="Cumulative cash balance appears once transactions are recorded." />
          )}
        </div>
      </div>

      {/* 14-day Cash Flow Forecast */}
      <div className="panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display text-base font-bold text-ink">14-Day Cash Flow Forecast</h2>
              <StatusBadge tone="amber">ESTIMATE</StatusBadge>
            </div>
            <p className="mt-0.5 text-xs text-muted">Model: {forecast?.model_used || 'Loading…'}</p>
          </div>
          {forecast?.sufficient_data && (
            <div className="flex flex-wrap gap-3 text-xs">
              <span>Est. Inflows: <b className="text-leaf">{money(forecast.projected_inflows)}</b></span>
              <span>Est. Outflows: <b className="text-red-600">{money(forecast.projected_outflows)}</b></span>
              <span>Projected Ending Balance: <b className="text-navy">{money(forecast.projected_ending_balance)}</b></span>
            </div>
          )}
        </div>
        {forecast?.sufficient_data ? (
          <>
            <div className="h-[210px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={forecast.daily_forecast} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf2ef" />
                  <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ border: '1px solid #dce6e0', borderRadius: 12, fontSize: 12 }} />
                  <Line type="monotone" dataKey="estimated_inflow" name="Est. Inflow (₹)" stroke="#1E8E65" strokeWidth={2} />
                  <Line type="monotone" dataKey="estimated_outflow" name="Est. Outflow (₹)" stroke="#dc2626" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="rounded-xl bg-[#f8faf8] p-3 text-[11px] text-muted">
              <p className="font-semibold text-ink flex items-center gap-1.5"><Sparkles size={13} className="text-leaf" /> Forecasting Assumptions & Limitations</p>
              <ul className="mt-1 list-disc pl-4 space-y-0.5">
                {forecast.assumptions?.map((a, i) => <li key={i}>{a}</li>)}
              </ul>
            </div>
          </>
        ) : (
          <EmptyState title={forecast?.message || 'Insufficient data for reliable prediction.'} body="Record at least 3 days of transactions to enable cash-flow estimation." />
        )}
      </div>

      {/* Transaction History */}
      <div className="panel">
        <h2 className="mb-3 font-display text-base font-bold text-ink">Recent Cash Transactions</h2>
        {analytics?.transactions?.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-xs">
              <thead className="bg-[#f8faf8] text-[10px] uppercase text-muted">
                <tr><th className="px-4 py-2.5">Date</th><th className="px-3 py-2.5">Source</th><th className="px-3 py-2.5">Description</th><th className="px-3 py-2.5">Method</th><th className="px-4 py-2.5 text-right">Amount</th></tr>
              </thead>
              <tbody>
                {analytics.transactions.slice(0, 20).map((tx, idx) => (
                  <tr key={idx} className="border-t border-[#edf2ef]">
                    <td className="px-4 py-2.5 text-muted">{fmtDate(tx.date)}</td>
                    <td className="px-3 py-2.5"><StatusBadge tone={tx.type === 'inflow' ? 'green' : 'red'}>{tx.source}</StatusBadge></td>
                    <td className="px-3 py-2.5 font-medium text-ink">{tx.label}</td>
                    <td className="px-3 py-2.5 text-muted">{tx.method}</td>
                    <td className={`px-4 py-2.5 text-right font-bold ${tx.type === 'inflow' ? 'text-leaf' : 'text-red-600'}`}>
                      {tx.type === 'inflow' ? '+' : '−'} {money(tx.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No cash transactions yet" body="Sales, payments, and expenses will populate your transaction ledger." />
        )}
      </div>
    </div>
  )
}
