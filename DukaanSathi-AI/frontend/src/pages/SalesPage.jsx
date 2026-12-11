import { useEffect, useState } from 'react'
import { Award, Crown, Eye, Plus, RotateCcw, Search, ShoppingBag, Trash2, TrendingDown, TrendingUp, Wallet } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import api, { getErrorMessage } from '../services/api'
import {
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  LoadingCards,
  Modal,
  PageHeader,
  StatCard,
  StatusBadge,
  ToastBanner,
} from '../components/UI'
import { fmtDate, money, todayISO } from '../utils/format'

const PAYMENT_METHODS = ['Cash', 'UPI', 'Card', 'Bank transfer', 'Other']
const PERIODS = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: '7 Days' },
  { id: '30d', label: '30 Days' },
  { id: '90d', label: '3 Months' },
  { id: 'all', label: 'All Time' },
  { id: 'custom', label: 'Custom' },
]

export default function SalesPage() {
  const [tab, setTab] = useState('register')
  const [period, setPeriod] = useState('30d')
  const [sales, setSales] = useState([])
  const [products, setProducts] = useState([])
  const [customers, setCustomers] = useState([])
  const [topCustomers, setTopCustomers] = useState({ highest_purchasing_customer: null, customers: [] })
  const [bestSelling, setBestSelling] = useState({ most_popular_product: null, top_5: [], products: [] })
  const [trends, setTrends] = useState({ rising: [], declining: [] })

  const [search, setSearch] = useState('')
  const [paymentFilter, setPaymentFilter] = useState('All')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [toast, setToast] = useState(null)

  const [saleModalOpen, setSaleModalOpen] = useState(false)
  const [saleForm, setSaleForm] = useState({
    sale_date: todayISO(),
    customer_id: '',
    customer_name: 'Walk-in Customer',
    discount: '0',
    tax_amount: '0',
    payment_method: 'UPI',
    notes: '',
    items: [{ product_id: '', quantity: '1', unit_price: '' }],
  })
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  const [detailSale, setDetailSale] = useState(null)
  const [customerHistoryModal, setCustomerHistoryModal] = useState(null)
  const [cancelTarget, setCancelTarget] = useState(null)
  const [cancelling, setCancelling] = useState(false)

  const loadAll = async () => {
    setLoading(true)
    setError('')
    try {
      const insightParams = {
        period,
        start_date: period === 'custom' && startDate ? startDate : undefined,
        end_date: period === 'custom' && endDate ? endDate : undefined,
      }
      const [sRes, pRes, cRes, tcRes, bsRes, trRes] = await Promise.all([
        api.get('/api/sales', { params: { payment_method: paymentFilter, start_date: startDate || undefined, end_date: endDate || undefined } }),
        api.get('/api/products'),
        api.get('/api/customers'),
        api.get('/api/sales/top-customers', { params: insightParams }),
        api.get('/api/sales/best-selling-products', { params: insightParams }),
        api.get('/api/sales/product-trends'),
      ])
      setSales(sRes.data)
      setProducts(pRes.data)
      setCustomers(cRes.data)
      setTopCustomers(tcRes.data)
      setBestSelling(bsRes.data)
      setTrends(trRes.data)
    } catch (e) {
      setError(getErrorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [paymentFilter, period, startDate, endDate])

  const completedSales = sales.filter((s) => s.status === 'completed')
  const totalRevenue = completedSales.reduce((acc, s) => acc + Number(s.total_amount), 0)
  const totalGrossProfit = completedSales.reduce((acc, s) => acc + Number(s.gross_profit), 0)
  const todayRevenue = completedSales.filter((s) => s.sale_date === todayISO()).reduce((acc, s) => acc + Number(s.total_amount), 0)

  const openNewSaleModal = () => {
    const firstProd = products.find((p) => p.quantity > 0) || products[0]
    setSaleForm({
      sale_date: todayISO(),
      customer_id: '',
      customer_name: 'Walk-in Customer',
      discount: '0',
      tax_amount: '0',
      payment_method: 'UPI',
      notes: '',
      items: firstProd ? [{ product_id: String(firstProd.id), quantity: '1', unit_price: String(firstProd.selling_price) }] : [{ product_id: '', quantity: '1', unit_price: '' }],
    })
    setFormError('')
    setSaleModalOpen(true)
  }

  const updateLine = (idx, patch) => {
    setSaleForm((prev) => {
      const next = [...prev.items]
      next[idx] = { ...next[idx], ...patch }
      return { ...prev, items: next }
    })
  }

  const calcTotals = () => {
    let subtotal = 0
    let cogs = 0
    for (const line of saleForm.items) {
      const prod = products.find((p) => String(p.id) === String(line.product_id))
      const qty = Math.max(0, Number(line.quantity || 0))
      const price = Number(line.unit_price || prod?.selling_price || 0)
      subtotal += qty * price
      if (prod) cogs += qty * Number(prod.purchase_price)
    }
    const discount = Math.max(0, Number(saleForm.discount || 0))
    const tax = Math.max(0, Number(saleForm.tax_amount || 0))
    const finalAmt = Math.max(0, subtotal - discount + tax)
    return { subtotal, cogs, finalAmt, grossProfit: finalAmt - cogs }
  }

  const handleSaveSale = async (e) => {
    e.preventDefault()
    setFormError('')
    const validItems = saleForm.items.filter((i) => i.product_id && Number(i.quantity) > 0)
    if (validItems.length === 0) {
      setFormError('Select at least one product with quantity > 0.')
      return
    }
    setSaving(true)
    try {
      await api.post('/api/sales', {
        sale_date: saleForm.sale_date,
        customer_id: saleForm.customer_id ? Number(saleForm.customer_id) : null,
        customer_name: saleForm.customer_name.trim() || 'Walk-in Customer',
        discount: Number(saleForm.discount || 0),
        tax_amount: Number(saleForm.tax_amount || 0),
        payment_method: saleForm.payment_method,
        notes: saleForm.notes.trim(),
        items: validItems.map((i) => ({ product_id: Number(i.product_id), quantity: Number(i.quantity), unit_price: i.unit_price ? Number(i.unit_price) : null })),
      })
      setToast({ type: 'success', message: 'Sale recorded, stock updated, and low-inventory alerts refreshed.' })
      setSaleModalOpen(false)
      loadAll()
    } catch (err) {
      setFormError(getErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const handleCancelSale = async () => {
    if (!cancelTarget) return
    setCancelling(true)
    try {
      await api.post(`/api/sales/${cancelTarget.id}/cancel`)
      setToast({ type: 'success', message: `Sale ${cancelTarget.sale_number} cancelled and stock restored.` })
      setCancelTarget(null)
      loadAll()
    } catch (err) {
      setToast({ type: 'error', message: getErrorMessage(err) })
    } finally {
      setCancelling(false)
    }
  }

  const visibleSales = sales.filter((s) => {
    if (!search.trim()) return true
    const q = search.trim().toLowerCase()
    return s.sale_number.toLowerCase().includes(q) || s.customer_name.toLowerCase().includes(q) || s.items.some((i) => i.product_name.toLowerCase().includes(q))
  })

  const totals = calcTotals()
  const topCust = topCustomers.highest_purchasing_customer
  const topProd = bestSelling.most_popular_product

  return (
    <div className="space-y-6">
      <PageHeader
        badge="SALES & CUSTOMER INSIGHTS"
        title="Sales Register & Performance Analytics"
        subtitle="Record multi-item sales, track highest purchasing customers, and monitor best-selling or declining products."
        actions={
          <button onClick={openNewSaleModal} className="inline-flex items-center gap-1.5 rounded-xl bg-forest px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#194d45]">
            <Plus size={15} /> Record Sale
          </button>
        }
      />

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      <ErrorBanner message={error} onRetry={loadAll} />

      {loading ? (
        <LoadingCards count={4} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Total Sales Revenue" value={money(totalRevenue)} sub={`Today: ${money(todayRevenue)} (${completedSales.length} sales)`} icon={ShoppingBag} tone="green" />
          <StatCard label="Gross Profit" value={money(totalGrossProfit)} sub="Revenue − COGS" icon={TrendingUp} tone="navy" />
          <StatCard
            label="Highest Purchasing Customer"
            value={topCust ? topCust.customer_name : 'No data'}
            sub={topCust ? `Paid: ${money(topCust.total_amount_paid)} (${topCust.purchase_count} orders)` : 'Record sales to rank'}
            icon={Crown}
            tone="amber"
          />
          <StatCard
            label="Best-Selling Product"
            value={topProd ? topProd.product_name : 'No data'}
            sub={topProd ? `${topProd.total_units_sold} ${topProd.unit} · ${money(topProd.total_revenue)}` : 'Record sales to rank'}
            icon={Award}
            tone="purple"
          />
        </div>
      )}

      {/* Tabs & Period Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5ede8] pb-3">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'register', label: 'Sales Register' },
            { id: 'customers', label: 'Top Customers' },
            { id: 'products', label: 'Best-Selling & Trends' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`rounded-xl px-4 py-2 text-xs font-semibold ${tab === t.id ? 'bg-navy text-white' : 'bg-white text-muted hover:text-ink'}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              onClick={() => setPeriod(p.id)}
              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${period === p.id ? 'bg-forest text-white' : 'border border-[#dce6e0] bg-white text-muted hover:text-ink'}`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {period === 'custom' && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#dce6e0] bg-white p-3 text-xs">
          <span className="font-semibold">Custom Range:</span>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="form-control !w-auto" />
          <span className="text-muted">to</span>
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="form-control !w-auto" />
        </div>
      )}

      {tab === 'register' && (
        <div className="panel space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search sale #, customer, or product…" className="form-control !pl-9" />
            </div>
            <select value={paymentFilter} onChange={(e) => setPaymentFilter(e.target.value)} className="form-control !w-auto">
              <option value="All">All Payment Methods</option>
              {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>

          {visibleSales.length === 0 ? (
            <EmptyState icon={ShoppingBag} title="No sales found" body="Record a customer sale to automatically update revenue and inventory." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead className="bg-[#f8faf8] text-[10px] uppercase tracking-wider text-muted">
                  <tr>
                    <th className="px-4 py-3">Sale #</th>
                    <th className="px-3 py-3">Date</th>
                    <th className="px-3 py-3">Customer</th>
                    <th className="px-3 py-3">Items</th>
                    <th className="px-3 py-3">Payment</th>
                    <th className="px-3 py-3">Total</th>
                    <th className="px-3 py-3">Gross Profit</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleSales.map((s) => (
                    <tr key={s.id} className="border-t border-[#edf2ef] hover:bg-[#fbfdfb]">
                      <td className="px-4 py-3.5 font-semibold text-ink">{s.sale_number}</td>
                      <td className="px-3 py-3.5 text-muted">{fmtDate(s.sale_date)}</td>
                      <td className="px-3 py-3.5">{s.customer_name}</td>
                      <td className="px-3 py-3.5 text-muted">{s.items.length} item(s)</td>
                      <td className="px-3 py-3.5">{s.payment_method}</td>
                      <td className="px-3 py-3.5 font-bold text-ink">{money(s.total_amount)}</td>
                      <td className="px-3 py-3.5 font-semibold text-leaf">{money(s.gross_profit)}</td>
                      <td className="px-3 py-3.5"><StatusBadge tone={s.status === 'completed' ? 'green' : 'red'}>{s.status}</StatusBadge></td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button onClick={() => setDetailSale(s)} title="View receipt" className="rounded-lg p-1.5 text-muted hover:bg-canvas hover:text-navy"><Eye size={15} /></button>
                          {s.status === 'completed' && <button onClick={() => setCancelTarget(s)} title="Cancel sale" className="rounded-lg p-1.5 text-muted hover:bg-red-50 hover:text-red-600"><RotateCcw size={15} /></button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'customers' && (
        <div className="space-y-5">
          {topCust && (
            <div className="rounded-2xl border border-[#d6e6dc] bg-gradient-to-r from-[#f1f8f4] to-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="grid h-11 w-11 place-items-center rounded-xl bg-navy text-lime"><Crown size={20} /></div>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-leaf">Highest Purchasing Customer</p>
                    <h3 className="font-display text-lg font-bold text-ink">{topCust.customer_name}</h3>
                    <p className="text-xs text-muted">Last purchase: {fmtDate(topCust.last_purchase_date)} · {topCust.purchase_count} order(s) · {topCust.total_products_purchased} units</p>
                  </div>
                </div>
                <div className="flex gap-5 text-xs">
                  <div><p className="text-muted">Total Billed</p><p className="font-bold text-ink">{money(topCust.total_billed_amount)}</p></div>
                  <div><p className="text-muted">Actual Paid</p><p className="font-bold text-leaf">{money(topCust.total_amount_paid)}</p></div>
                </div>
              </div>
            </div>
          )}

          <div className="panel">
            <h2 className="mb-3 font-display text-base font-bold text-ink">Customer Purchasing Rankings</h2>
            {topCustomers.customers?.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-left text-xs">
                  <thead className="bg-[#f8faf8] text-[10px] uppercase text-muted">
                    <tr>
                      <th className="px-4 py-2.5">Customer</th>
                      <th className="px-3 py-2.5">Orders</th>
                      <th className="px-3 py-2.5">Products Bought</th>
                      <th className="px-3 py-2.5">Total Billed</th>
                      <th className="px-3 py-2.5">Actual Paid</th>
                      <th className="px-3 py-2.5">Last Purchase</th>
                      <th className="px-4 py-2.5 text-right">History</th>
                    </tr>
                  </thead>
                  <tbody>
                    {topCustomers.customers.map((c, idx) => (
                      <tr key={idx} className="border-t border-[#edf2ef]">
                        <td className="px-4 py-3 font-semibold text-ink">{c.customer_name}</td>
                        <td className="px-3 py-3">{c.purchase_count}</td>
                        <td className="px-3 py-3">{c.total_products_purchased}</td>
                        <td className="px-3 py-3">{money(c.total_billed_amount)}</td>
                        <td className="px-3 py-3 font-bold text-leaf">{money(c.total_amount_paid)}</td>
                        <td className="px-3 py-3 text-muted">{fmtDate(c.last_purchase_date)}</td>
                        <td className="px-4 py-3 text-right">
                          <button onClick={() => setCustomerHistoryModal(c)} className="text-xs font-semibold text-navy hover:underline">View History</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState title="No customer purchase data for this period" body="Try selecting a wider date range." />
            )}
          </div>
        </div>
      )}

      {tab === 'products' && (
        <div className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="panel">
              <h2 className="font-display text-base font-bold text-ink">Top 5 Best-Selling Products</h2>
              <p className="text-xs text-muted">Units sold across completed sales</p>
              {bestSelling.top_5?.length ? (
                <div className="mt-4 h-[230px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={bestSelling.top_5} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf2ef" />
                      <XAxis dataKey="product_name" tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                      <Tooltip contentStyle={{ border: '1px solid #dce6e0', borderRadius: 12, fontSize: 12 }} />
                      <Bar dataKey="total_units_sold" name="Units Sold" fill="#1E8E65" radius={[6, 6, 0, 0]} maxBarSize={40} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <EmptyState title="No product sales in selected period" body="Record sales to view top-selling products." />
              )}
            </div>

            <div className="panel">
              <div className="flex items-center gap-2">
                <TrendingDown size={18} className="text-amber-600" />
                <h2 className="font-display text-base font-bold text-ink">Products With Declining Sales</h2>
              </div>
              <p className="text-xs text-muted">Comparing last 7 days vs prior 7 days</p>
              <div className="mt-3 space-y-2.5">
                {trends.declining?.length ? (
                  trends.declining.slice(0, 6).map((p) => (
                    <div key={p.product_id} className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/50 px-3 py-2.5 text-xs">
                      <div>
                        <p className="font-semibold text-ink">{p.product_name}</p>
                        <p className="text-[11px] text-muted">Prev 7d: {p.prev_7d_units} → Last 7d: {p.units_sold_7d} {p.unit}</p>
                      </div>
                      <StatusBadge tone="amber">Declining</StatusBadge>
                    </div>
                  ))
                ) : (
                  <EmptyState title="No declining products detected" body="Product sales are stable or growing compared to the prior 7 days." />
                )}
              </div>
            </div>
          </div>

          <div className="panel">
            <h2 className="mb-3 font-display text-base font-bold text-ink">Best-Selling Products Breakdown</h2>
            {bestSelling.products?.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead className="bg-[#f8faf8] text-[10px] uppercase text-muted">
                    <tr><th className="px-4 py-2.5">Product</th><th className="px-3 py-2.5">Units Sold</th><th className="px-3 py-2.5">Revenue</th><th className="px-3 py-2.5">Transactions</th><th className="px-3 py-2.5">Demand</th><th className="px-3 py-2.5">Trend</th></tr>
                  </thead>
                  <tbody>
                    {bestSelling.products.map((p, idx) => (
                      <tr key={idx} className="border-t border-[#edf2ef]">
                        <td className="px-4 py-3 font-semibold text-ink">{p.product_name}</td>
                        <td className="px-3 py-3 font-bold text-navy">{p.total_units_sold} {p.unit}</td>
                        <td className="px-3 py-3 font-semibold text-leaf">{money(p.total_revenue)}</td>
                        <td className="px-3 py-3">{p.transaction_count}</td>
                        <td className="px-3 py-3"><StatusBadge tone={p.demand_level === 'high' ? 'green' : p.demand_level === 'medium' ? 'navy' : 'neutral'}>{p.demand_level}</StatusBadge></td>
                        <td className="px-3 py-3"><StatusBadge tone={p.sales_trend === 'rising' ? 'green' : p.sales_trend === 'declining' ? 'amber' : 'neutral'}>{p.sales_trend}</StatusBadge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState title="No sales records in selected period" body="Adjust the period filter to view product rankings." />
            )}
          </div>
        </div>
      )}

      {/* Record Sale Modal */}
      <Modal open={saleModalOpen} title="Record New Sale" subtitle="Stock decreases automatically upon saving." onClose={() => setSaleModalOpen(false)} maxWidth="max-w-2xl">
        <form onSubmit={handleSaveSale} className="space-y-4">
          <div className="grid gap-3.5 sm:grid-cols-3">
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Sale Date *</span><input type="date" required className="form-control" value={saleForm.sale_date} onChange={(e) => setSaleForm({ ...saleForm, sale_date: e.target.value })} /></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Customer (Optional)</span><select className="form-control" value={saleForm.customer_id} onChange={(e) => { const cid = e.target.value; const c = customers.find((x) => String(x.id) === cid); setSaleForm({ ...saleForm, customer_id: cid, customer_name: c ? c.name : 'Walk-in Customer' }) }}><option value="">Walk-in Customer</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Payment Method *</span><select className="form-control" value={saleForm.payment_method} onChange={(e) => setSaleForm({ ...saleForm, payment_method: e.target.value })}>{PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}</select></label>
          </div>
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-ink">Sale Items *</span>
              <button type="button" onClick={() => { const p = products[0]; setSaleForm((prev) => ({ ...prev, items: [...prev.items, { product_id: p ? String(p.id) : '', quantity: '1', unit_price: p ? String(p.selling_price) : '' }] })) }} className="text-xs font-semibold text-leaf hover:underline">+ Add Item Row</button>
            </div>
            {saleForm.items.map((line, idx) => (
              <div key={idx} className="grid items-end gap-2 rounded-xl border border-[#edf2ef] bg-[#fafcfa] p-3 sm:grid-cols-[1.8fr_0.8fr_0.9fr_auto]">
                <select required className="form-control" value={line.product_id} onChange={(e) => { const p = products.find((x) => String(x.id) === e.target.value); updateLine(idx, { product_id: e.target.value, unit_price: p ? String(p.selling_price) : '' }) }}>
                  <option value="">Select product…</option>
                  {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.quantity} {p.unit} left)</option>)}
                </select>
                <input type="number" min="1" required className="form-control" value={line.quantity} onChange={(e) => updateLine(idx, { quantity: e.target.value })} />
                <input type="number" step="0.01" min="0" required className="form-control" value={line.unit_price} onChange={(e) => updateLine(idx, { unit_price: e.target.value })} />
                {saleForm.items.length > 1 && <button type="button" onClick={() => setSaleForm((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== idx) }))} className="rounded-lg p-2 text-muted hover:bg-red-50 hover:text-red-600"><Trash2 size={15} /></button>}
              </div>
            ))}
          </div>
          <div className="grid gap-3.5 sm:grid-cols-3">
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Discount (₹)</span><input type="number" step="0.01" min="0" className="form-control" value={saleForm.discount} onChange={(e) => setSaleForm({ ...saleForm, discount: e.target.value })} /></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Tax (₹)</span><input type="number" step="0.01" min="0" className="form-control" value={saleForm.tax_amount} onChange={(e) => setSaleForm({ ...saleForm, tax_amount: e.target.value })} /></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Notes</span><input className="form-control" value={saleForm.notes} onChange={(e) => setSaleForm({ ...saleForm, notes: e.target.value })} /></label>
          </div>
          <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#eef6f1] p-3.5 text-xs sm:grid-cols-4">
            <div><p className="text-muted">Subtotal</p><p className="font-bold">{money(totals.subtotal)}</p></div>
            <div><p className="text-muted">Final Amount</p><p className="font-bold text-forest">{money(totals.finalAmt)}</p></div>
            <div><p className="text-muted">Est. COGS</p><p className="font-bold">{money(totals.cogs)}</p></div>
            <div><p className="text-muted">Gross Profit</p><p className="font-bold text-leaf">{money(totals.grossProfit)}</p></div>
          </div>
          {formError && <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">{formError}</p>}
          <div className="flex justify-end gap-2.5">
            <button type="button" onClick={() => setSaleModalOpen(false)} className="rounded-xl border border-[#dce6e0] px-4 py-2 text-xs font-semibold text-ink">Cancel</button>
            <button disabled={saving} className="rounded-xl bg-forest px-5 py-2 text-xs font-semibold text-white">{saving ? 'Recording…' : 'Complete Sale'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(detailSale)} title={`Sale Receipt — ${detailSale?.sale_number || ''}`} subtitle={`${detailSale?.customer_name} · ${fmtDate(detailSale?.sale_date)}`} onClose={() => setDetailSale(null)}>
        {detailSale && (
          <div className="space-y-3 text-xs">
            <table className="w-full text-left">
              <thead className="bg-[#f8faf8] text-[10px] uppercase text-muted"><tr><th className="px-3 py-2">Item</th><th className="px-3 py-2">Qty</th><th className="px-3 py-2 text-right">Total</th></tr></thead>
              <tbody>{detailSale.items.map((it) => <tr key={it.id} className="border-t border-[#edf2ef]"><td className="px-3 py-2">{it.product_name}</td><td className="px-3 py-2">{it.quantity} {it.unit}</td><td className="px-3 py-2 text-right font-semibold">{money(it.line_total)}</td></tr>)}</tbody>
            </table>
            <div className="rounded-xl bg-[#f7faf8] p-3 space-y-1">
              <div className="flex justify-between"><span>Final Amount</span><b>{money(detailSale.total_amount)}</b></div>
              <div className="flex justify-between text-leaf"><span>COGS / Gross Profit</span><span>{money(detailSale.total_cogs)} / {money(detailSale.gross_profit)}</span></div>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(customerHistoryModal)} title={`Purchase History — ${customerHistoryModal?.customer_name || ''}`} subtitle={`Billed: ${money(customerHistoryModal?.total_billed_amount)} · Paid: ${money(customerHistoryModal?.total_amount_paid)}`} onClose={() => setCustomerHistoryModal(null)}>
        {customerHistoryModal && (
          <div className="space-y-2 text-xs">
            {customerHistoryModal.purchase_history?.map((h, i) => (
              <div key={i} className="flex items-center justify-between rounded-xl border border-[#edf2ef] p-2.5">
                <div><p className="font-semibold">{h.reference} ({h.type})</p><p className="text-[11px] text-muted">{fmtDate(h.date)} · {h.items} line(s)</p></div>
                <div className="text-right"><p className="font-bold text-ink">{money(h.billed)}</p><p className="text-[11px] text-leaf">Paid: {money(h.paid)}</p></div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      <ConfirmDialog open={Boolean(cancelTarget)} title="Cancel Sale & Reverse Stock?" message={`Cancelling ${cancelTarget?.sale_number} restores sold quantities into inventory.`} confirmLabel="Cancel Sale" busy={cancelling} onCancel={() => setCancelTarget(null)} onConfirm={handleCancelSale} />
    </div>
  )
}
