import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Activity,
  ArrowUpRight,
  Award,
  CircleAlert,
  Clock,
  CreditCard,
  Crown,
  Flame,
  Plus,
  ReceiptText,
  RefreshCw,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react'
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
import { useAuth } from '../context/AuthContext'
import { EmptyState, ErrorBanner, LoadingCards, PageHeader, StatCard, StatusBadge } from '../components/UI'
import { money } from '../utils/format'

export default function DashboardPage() {
  const [summary, setSummary] = useState(null)
  const [analytics, setAnalytics] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const { user } = useAuth()
  const navigate = useNavigate()

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const [sRes, aRes] = await Promise.all([
        api.get('/api/dashboard/summary'),
        api.get('/api/dashboard/analytics', { params: { days: 30 } }),
      ])
      setSummary(sRes.data)
      setAnalytics(aRes.data)
    } catch (e) {
      setError(getErrorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const currency = summary?.currency || user?.shop?.currency || 'INR'
  const perfSeries = analytics?.revenue_vs_expenses || []

  return (
    <div className="space-y-6">
      <PageHeader
        badge="BUSINESS OVERVIEW"
        dataLabel={summary?.data_label}
        title={`Good to see you, ${user?.owner_name?.split(' ')[0] || 'there'}.`}
        subtitle={`Live snapshot for ${user?.shop?.name || 'your shop'} — all metrics and charts are computed from your database.`}
        actions={
          <>
            <button
              onClick={() => navigate('/sales')}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-forest px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-[#194d45]"
            >
              <Plus size={15} /> Record Sale
            </button>
            <button
              onClick={load}
              disabled={loading}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl border border-[#dce6e0] bg-white px-3.5 py-2.5 text-xs font-semibold text-ink shadow-sm hover:bg-[#f8faf8]"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
          </>
        }
      />

      <ErrorBanner message={error} onRetry={load} />

      {loading ? (
        <LoadingCards count={4} />
      ) : summary ? (
        <>
          {/* Primary Financial & Inventory KPIs */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Total Revenue" value={money(summary.total_revenue, currency)} sub={`Today: ${money(summary.today_sales_total, currency)} (${summary.today_sales_count})`} icon={ShoppingBag} tone="green" />
            <StatCard label="Gross Profit" value={money(summary.gross_profit, currency)} sub={`Est. Operating Profit: ${money(summary.estimated_profit, currency)}`} icon={TrendingUp} tone="navy" />
            <StatCard label="Total Expenses" value={money(summary.total_expenses, currency)} sub={`Upcoming bills: ${money(summary.upcoming_bills, currency)}`} icon={CreditCard} tone="red" />
            <StatCard label="Current Inventory Value" value={money(summary.inventory_value, currency)} sub={`${summary.total_products} products · ${summary.total_units} units`} icon={Wallet} tone="purple" />
          </div>

          {/* Alerts, Demand, Expiry & Invoice KPIs */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Low Inventory Alerts"
              value={summary.low_stock_count + summary.out_of_stock_count}
              sub={`${summary.high_demand_low_stock_count || 0} high-demand critical`}
              icon={CircleAlert}
              tone={summary.high_demand_low_stock_count > 0 ? 'red' : 'amber'}
            />
            <StatCard
              label="High / Low Demand"
              value={`${summary.high_demand_count} / ${summary.low_demand_count}`}
              sub="High-demand vs Low-demand items"
              icon={Flame}
              tone="green"
            />
            <StatCard
              label="Expiring Products"
              value={summary.expired_batches_count + summary.expiring_soon_count}
              sub={`${summary.expired_batches_count} expired · ${summary.expiring_soon_count} soon`}
              icon={Clock}
              tone="amber"
            />
            <StatCard
              label="Overdue Invoices"
              value={summary.overdue_invoices_count}
              sub={`Pending dues: ${money(summary.pending_payments, currency)}`}
              icon={ReceiptText}
              tone="red"
            />
          </div>

          {/* Customer & Product Spotlights */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="panel flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-amber-50 text-amber-700"><Crown size={20} /></span>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Highest Purchasing Customer</p>
                  <p className="font-display text-lg font-bold text-ink">{summary.highest_purchasing_customer?.customer_name || 'No customer sales yet'}</p>
                  <p className="text-xs text-muted">
                    {summary.highest_purchasing_customer
                      ? `${money(summary.highest_purchasing_customer.amount_paid, currency)} across ${summary.highest_purchasing_customer.purchases} purchase(s)`
                      : 'Record sales to identify top customers'}
                  </p>
                </div>
              </div>
              <button onClick={() => navigate('/sales')} className="text-xs font-semibold text-leaf hover:underline">View <ArrowUpRight size={13} className="inline" /></button>
            </div>

            <div className="panel flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-[#eaf5ed] text-leaf"><Award size={20} /></span>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Best-Selling Product</p>
                  <p className="font-display text-lg font-bold text-ink">{summary.best_selling_product?.name || 'No product sales yet'}</p>
                  <p className="text-xs text-muted">
                    {summary.best_selling_product
                      ? `${summary.best_selling_product.units} ${summary.best_selling_product.unit} sold · ${money(summary.best_selling_product.revenue, currency)}`
                      : 'Record sales to identify best sellers'}
                  </p>
                </div>
              </div>
              <button onClick={() => navigate('/sales')} className="text-xs font-semibold text-leaf hover:underline">View <ArrowUpRight size={13} className="inline" /></button>
            </div>
          </div>
        </>
      ) : null}

      {/* Charts Row 1: Sales & Performance + Top-Selling Products */}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="panel min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-ink">Sales & Operating Expenses (30 Days)</h2>
              <p className="text-xs text-muted">Daily revenue, gross profit, and paid expenses</p>
            </div>
            <button onClick={() => navigate('/reports')} className="text-xs font-semibold text-leaf hover:underline">Reports <ArrowUpRight size={13} className="inline" /></button>
          </div>
          {perfSeries.length > 0 ? (
            <div className="mt-4 h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={perfSeries} margin={{ top: 8, right: 10, left: -14, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf2ef" />
                  <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ border: '1px solid #dce6e0', borderRadius: 12, fontSize: 12 }} />
                  <Area type="monotone" dataKey="revenue" name="Revenue (₹)" stroke="#1E8E65" fill="#1E8E65" fillOpacity={0.18} />
                  <Area type="monotone" dataKey="gross_profit" name="Gross Profit (₹)" stroke="#0F2438" fillOpacity={0} />
                  <Area type="monotone" dataKey="expenses" name="Expenses (₹)" stroke="#d97706" fillOpacity={0} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No sales or expense records yet" body="Record your first sale to see revenue trends." />
          )}
        </section>

        <section className="panel min-w-0">
          <h2 className="font-display text-base font-bold text-ink">Top-Selling Products</h2>
          <p className="text-xs text-muted">Ranked by units sold</p>
          {summary?.best_sellers?.length ? (
            <div className="mt-4 h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summary.best_sellers} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf2ef" />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ border: '1px solid #dce6e0', borderRadius: 12, fontSize: 12 }} />
                  <Bar dataKey="units" name="Units Sold" fill="#1E8E65" radius={[6, 6, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No product sales yet" body="Best-selling products chart populates after sales." />
          )}
        </section>
      </div>

      {/* Charts Row 2: Customer Rankings, Inventory Demand Status, Expiry Risk, Outstanding Invoices */}
      <div className="grid gap-5 md:grid-cols-2">
        <section className="panel min-w-0">
          <h2 className="font-display text-base font-bold text-ink">Customer Purchasing Rankings</h2>
          <p className="text-xs text-muted">Top customers by completed spend</p>
          {summary?.top_customers_chart?.length ? (
            <div className="mt-4 h-[200px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summary.top_customers_chart} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf2ef" />
                  <XAxis dataKey="customer_name" tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ border: '1px solid #dce6e0', borderRadius: 12, fontSize: 12 }} />
                  <Bar dataKey="amount_paid" name="Amount Paid (₹)" fill="#0F2438" radius={[6, 6, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No customer rankings yet" body="Record sales to compare customer spend." />
          )}
        </section>

        <section className="panel min-w-0">
          <h2 className="font-display text-base font-bold text-ink">Inventory Demand Status</h2>
          <p className="text-xs text-muted">Active products grouped by 7d/30d demand</p>
          {summary?.inventory_demand_breakdown?.length ? (
            <div className="mt-4 h-[200px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summary.inventory_demand_breakdown} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf2ef" />
                  <XAxis dataKey="level" tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ border: '1px solid #dce6e0', borderRadius: 12, fontSize: 12 }} />
                  <Bar dataKey="count" name="Products" fill="#123B35" radius={[6, 6, 0, 0]} maxBarSize={44} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : null}
        </section>

        <section className="panel min-w-0">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-ink">Expiry Risk Distribution</h2>
              <p className="text-xs text-muted">Batch units by remaining shelf life</p>
            </div>
            <button onClick={() => navigate('/expiry-monitor')} className="text-xs font-semibold text-leaf hover:underline">Monitor <ArrowUpRight size={13} className="inline" /></button>
          </div>
          {analytics?.expiry_distribution?.some((x) => x.units > 0) ? (
            <div className="mt-4 h-[200px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.expiry_distribution} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf2ef" />
                  <XAxis dataKey="bucket" tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ border: '1px solid #dce6e0', borderRadius: 12, fontSize: 12 }} />
                  <Bar dataKey="units" name="Batch Units" fill="#d97706" radius={[6, 6, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No batch expiry data yet" body="Add batches in Expiry Monitor to visualize shelf-life risk." />
          )}
        </section>

        <section className="panel min-w-0">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-ink">Outstanding Invoice Payments</h2>
              <p className="text-xs text-muted">Pending balances by invoice</p>
            </div>
            <button onClick={() => navigate('/invoices')} className="text-xs font-semibold text-leaf hover:underline">Follow Up <ArrowUpRight size={13} className="inline" /></button>
          </div>
          {summary?.outstanding_invoices_chart?.length ? (
            <div className="mt-4 h-[200px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summary.outstanding_invoices_chart} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf2ef" />
                  <XAxis dataKey="invoice" tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ border: '1px solid #dce6e0', borderRadius: 12, fontSize: 12 }} />
                  <Bar dataKey="outstanding" name="Outstanding (₹)" fill="#dc2626" radius={[6, 6, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No outstanding invoice payments" body="All customer invoices are currently settled." />
          )}
        </section>
      </div>

      {/* Restock Insights */}
      {summary?.restock_recommendations?.length > 0 && (
        <section className="panel">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-ink">Restock & Low-Inventory Alerts</h2>
              <p className="text-xs text-muted">Live alerts calculated from current stock, 7d/30d sales velocity, and minimum thresholds</p>
            </div>
            <button onClick={() => navigate('/inventory')} className="text-xs font-semibold text-leaf hover:underline">Manage Inventory</button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {summary.restock_recommendations.map((r) => (
              <div key={r.product_id} className={`rounded-xl border p-3.5 text-xs ${r.priority === 'critical' ? 'border-red-200 bg-red-50/70' : 'border-[#edf2ef] bg-[#fafcfa]'}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-ink">{r.product_name}</span>
                  <StatusBadge tone={r.priority === 'critical' ? 'red' : 'amber'}>
                    Restock +{r.suggested_restock_qty} {r.unit}
                  </StatusBadge>
                </div>
                <p className="mt-1 text-[11px] text-muted">{r.calculation}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
