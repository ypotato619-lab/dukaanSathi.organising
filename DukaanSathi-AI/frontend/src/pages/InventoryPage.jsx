import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  Archive,
  Boxes,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  History,
  Package,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TrendingDown,
  Upload,
  Wallet,
} from 'lucide-react'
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
import { fmtDate, money, todayISO, triggerDownload } from '../utils/format'

const PRODUCT_CATEGORIES = ['Grains', 'Pulses', 'Dairy', 'Bakery', 'Essentials', 'Beverages', 'Snacks', 'Spices', 'Personal Care', 'Home Care', 'Other']
const UNITS = ['kg', 'g', 'litre', 'ml', 'pack', 'pcs', 'bar', 'bottle', 'dozen']

const emptyProductForm = {
  name: '',
  category: 'Grains',
  sku: '',
  purchase_price: '',
  selling_price: '',
  quantity: '0',
  min_stock: '5',
  unit: 'kg',
  supplier_name: '',
  description: '',
  safety_stock: '5',
  lead_time_days: '3',
}

export default function InventoryPage() {
  const [searchParams] = useSearchParams()
  const [tab, setTab] = useState('catalogue')
  const [data, setData] = useState({ items: [], summary: null })
  const [demandData, setDemandData] = useState({ items: [], high_demand_low_stock: [], high_demand: [], low_demand: [] })
  const [alertNotifications, setAlertNotifications] = useState([])
  const [movements, setMovements] = useState([])
  const [restockRecs, setRestockRecs] = useState([])
  const [search, setSearch] = useState(searchParams.get('search') || '')
  const [categoryFilter, setCategoryFilter] = useState('All')
  const [sortBy, setSortBy] = useState('name')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [toast, setToast] = useState(null)

  const [productModalOpen, setProductModalOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState(null)
  const [productForm, setProductForm] = useState(emptyProductForm)
  const [savingProduct, setSavingProduct] = useState(false)
  const [formError, setFormError] = useState('')

  const [detailProduct, setDetailProduct] = useState(null)
  const [adjustModal, setAdjustModal] = useState(null)
  const [adjustForm, setAdjustForm] = useState({ movement_type: 'purchase', quantity: '10', unit_cost: '', reason: '', movement_date: todayISO(), batch_number: '', expiry_date: '' })
  const [savingAdjust, setSavingAdjust] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [discontinueTarget, setDiscontinueTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const [csvResult, setCsvResult] = useState(null)
  const [uploadingCsv, setUploadingCsv] = useState(false)

  const loadAll = async () => {
    setLoading(true)
    setError('')
    try {
      const [invRes, demRes, alertRes, movRes, recRes] = await Promise.all([
        api.get('/api/inventory', { params: { search: search || undefined, category: categoryFilter } }),
        api.get('/api/inventory/demand-analysis'),
        api.get('/api/inventory/alerts'),
        api.get('/api/inventory/movements', { params: { limit: 60 } }),
        api.get('/api/ai/restock-recommendations'),
      ])
      setData(invRes.data)
      setDemandData(demRes.data)
      setAlertNotifications(alertRes.data.notifications || [])
      setMovements(movRes.data)
      setRestockRecs(recRes.data.recommendations || [])
    } catch (e) {
      setError(getErrorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [categoryFilter])

  const filteredItems = [...(data.items || [])]
    .filter((i) => {
      if (!search.trim()) return true
      const q = search.trim().toLowerCase()
      return i.name.toLowerCase().includes(q) || i.category.toLowerCase().includes(q) || (i.sku && i.sku.toLowerCase().includes(q))
    })
    .sort((a, b) => {
      if (a.is_high_demand_low_stock !== b.is_high_demand_low_stock) return a.is_high_demand_low_stock ? -1 : 1
      if (sortBy === 'quantity_asc') return a.quantity - b.quantity
      if (sortBy === 'quantity_desc') return b.quantity - a.quantity
      if (sortBy === 'value_desc') return b.stock_value - a.stock_value
      return a.name.localeCompare(b.name)
    })

  const openCreateModal = () => {
    setEditingProduct(null)
    setProductForm(emptyProductForm)
    setFormError('')
    setProductModalOpen(true)
  }

  const openEditModal = (item) => {
    setEditingProduct(item)
    setProductForm({
      name: item.name,
      category: item.category,
      sku: item.sku || '',
      purchase_price: String(item.purchase_price),
      selling_price: String(item.selling_price),
      quantity: String(item.quantity),
      min_stock: String(item.min_stock),
      unit: item.unit,
      supplier_name: item.supplier_name || '',
      description: item.description || '',
      safety_stock: String(item.safety_stock ?? 5),
      lead_time_days: String(item.lead_time_days ?? 3),
    })
    setFormError('')
    setProductModalOpen(true)
  }

  const handleSaveProduct = async (e) => {
    e.preventDefault()
    setFormError('')
    const cost = Number(productForm.purchase_price)
    const price = Number(productForm.selling_price)
    const qty = Number(productForm.quantity)
    const minStock = Number(productForm.min_stock)
    if (Number.isNaN(cost) || cost < 0 || Number.isNaN(price) || price < 0 || qty < 0 || minStock < 0) {
      setFormError('Prices and stock quantities cannot be negative.')
      return
    }
    setSavingProduct(true)
    try {
      const payload = {
        name: productForm.name.trim(),
        category: productForm.category,
        sku: productForm.sku.trim() || null,
        purchase_price: cost,
        selling_price: price,
        min_stock: minStock,
        unit: productForm.unit,
        supplier_name: productForm.supplier_name.trim(),
        description: productForm.description.trim(),
        safety_stock: Number(productForm.safety_stock || 5),
        lead_time_days: Number(productForm.lead_time_days || 3),
      }
      if (editingProduct) {
        await api.put(`/api/products/${editingProduct.id}`, payload)
        setToast({ type: 'success', message: `Updated "${payload.name}".` })
      } else {
        await api.post('/api/products', { ...payload, quantity: qty })
        setToast({ type: 'success', message: `Added "${payload.name}" to inventory.` })
      }
      setProductModalOpen(false)
      loadAll()
    } catch (err) {
      setFormError(getErrorMessage(err))
    } finally {
      setSavingProduct(false)
    }
  }

  const handleAdjustStock = async (e) => {
    e.preventDefault()
    if (!adjustModal) return
    setFormError('')
    const qty = Number(adjustForm.quantity)
    if (!qty || qty <= 0) {
      setFormError('Quantity must be greater than zero.')
      return
    }
    setSavingAdjust(true)
    try {
      await api.post('/api/inventory/adjust', {
        product_id: adjustModal.id || adjustModal.product_id,
        movement_type: adjustForm.movement_type,
        quantity: qty,
        unit_cost: adjustForm.unit_cost ? Number(adjustForm.unit_cost) : null,
        reason: adjustForm.reason.trim(),
        movement_date: adjustForm.movement_date || null,
        batch_number: adjustForm.batch_number.trim() || null,
        expiry_date: adjustForm.expiry_date || null,
      })
      setToast({ type: 'success', message: `Updated stock for ${adjustModal.name || adjustModal.product_name}.` })
      setAdjustModal(null)
      loadAll()
    } catch (err) {
      setFormError(getErrorMessage(err))
    } finally {
      setSavingAdjust(false)
    }
  }

  const handleResolveAlert = async (alertId) => {
    try {
      await api.post(`/api/inventory/alerts/${alertId}/resolve`)
      setToast({ type: 'success', message: 'Low-inventory alert marked as resolved.' })
      loadAll()
    } catch (err) {
      setToast({ type: 'error', message: getErrorMessage(err) })
    }
  }

  const handleDiscontinue = async () => {
    if (!discontinueTarget) return
    setDeleting(true)
    try {
      await api.post(`/api/products/${discontinueTarget.product_id}/discontinue`)
      setToast({ type: 'success', message: `Marked "${discontinueTarget.product_name}" as discontinued. Historical sales & stock records preserved.` })
      setDiscontinueTarget(null)
      loadAll()
    } catch (err) {
      setToast({ type: 'error', message: getErrorMessage(err) })
    } finally {
      setDeleting(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await api.delete(`/api/products/${deleteTarget.id}`)
      setToast({ type: 'success', message: `Deleted "${deleteTarget.name}".` })
      setDeleteTarget(null)
      loadAll()
    } catch (err) {
      setToast({ type: 'error', message: getErrorMessage(err) })
    } finally {
      setDeleting(false)
    }
  }

  const handleDownloadCsv = async (path, filename) => {
    try {
      const res = await api.get(path, { responseType: 'blob' })
      triggerDownload(res.data, filename)
    } catch (err) {
      setToast({ type: 'error', message: getErrorMessage(err) })
    }
  }

  const handleUploadCsv = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploadingCsv(true)
    setCsvResult(null)
    try {
      const formData = new FormData()
      formData.append('file', file)
      const { data: res } = await api.post('/api/products/import-csv', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      setCsvResult(res)
      setToast({ type: 'success', message: `Imported ${res.imported_count} product(s).` })
      loadAll()
    } catch (err) {
      setToast({ type: 'error', message: getErrorMessage(err) })
    } finally {
      setUploadingCsv(false)
      e.target.value = ''
    }
  }

  const s = data.summary
  const hdLow = demandData.high_demand_low_stock || []
  const lowDemand = demandData.low_demand || []

  return (
    <div className="space-y-6">
      <PageHeader
        badge="SMART DEMAND & INVENTORY"
        title="Products & Demand Intelligence"
        subtitle="Track stock levels, highlight high-demand low-stock warnings in red, manage low-demand items, and resolve restock alerts."
        actions={
          <>
            <button
              onClick={() => handleDownloadCsv('/api/products/export-csv', 'dukaansathi_products.csv')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#dce6e0] bg-white px-3.5 py-2.5 text-xs font-semibold text-ink hover:bg-canvas"
            >
              <Download size={14} /> Export CSV
            </button>
            <button
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-forest px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#194d45]"
            >
              <Plus size={15} /> Add Product
            </button>
          </>
        }
      />

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      <ErrorBanner message={error} onRetry={loadAll} />

      {loading ? (
        <LoadingCards count={4} />
      ) : s ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Total Active Products" value={s.total_products} sub={`${s.total_units.toLocaleString('en-IN')} units in stock`} icon={Package} tone="green" />
          <StatCard label="Total Inventory Value" value={money(s.total_stock_value)} sub="Purchase cost valuation" icon={Wallet} tone="purple" />
          <StatCard label="High Demand – Low Stock" value={hdLow.length} sub="Critical items highlighted in red" icon={AlertTriangle} tone="red" />
          <StatCard label="Low Demand Products" value={lowDemand.length} sub="Review for reduction or discontinuation" icon={TrendingDown} tone="amber" />
        </div>
      ) : null}

      {/* High-Demand & Low-Stock RED Warning Panel */}
      {hdLow.length > 0 && (
        <div className="rounded-2xl border-2 border-red-300 bg-red-50/90 p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 text-red-800">
              <AlertTriangle size={20} className="shrink-0 text-red-600" />
              <div>
                <h2 className="font-display text-sm font-bold text-red-900">High Demand – Low Stock Warnings ({hdLow.length})</h2>
                <p className="text-xs text-red-700">These fast-moving items are at or below minimum stock and risk stockout.</p>
              </div>
            </div>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {hdLow.map((item) => {
              const matchingAlert = alertNotifications.find((a) => a.product_id === item.product_id)
              return (
                <div key={item.product_id} className="rounded-xl border border-red-200 bg-white p-3.5 text-xs shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-bold text-red-900">{item.product_name}</p>
                    <StatusBadge tone="red">High Demand – Low Stock</StatusBadge>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] text-ink">
                    <span>Current Stock: <b className="text-red-700">{item.current_stock} {item.unit}</b></span>
                    <span>Min Stock: <b>{item.min_stock} {item.unit}</b></span>
                    <span>Sold (7d / 30d): <b>{item.units_sold_7d} / {item.units_sold_30d}</b></span>
                    <span>Restock Qty: <b className="text-forest">+{item.suggested_restock_qty} {item.unit}</b></span>
                  </div>
                  <p className="mt-2 text-[10px] text-muted">{item.explanation}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      onClick={() => {
                        setFormError('')
                        setAdjustForm({
                          movement_type: 'purchase',
                          quantity: String(item.suggested_restock_qty || 10),
                          unit_cost: String(item.purchase_price),
                          reason: 'Restocked high-demand item',
                          movement_date: todayISO(),
                          batch_number: '',
                          expiry_date: '',
                        })
                        setAdjustModal(item)
                      }}
                      className="rounded-lg bg-red-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-red-700"
                    >
                      Restock Now
                    </button>
                    {matchingAlert && (
                      <button
                        onClick={() => handleResolveAlert(matchingAlert.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-[11px] font-semibold text-red-800 hover:bg-red-50"
                      >
                        <CheckCircle2 size={12} /> Mark Resolved
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Module Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#e5ede8] pb-3">
        {[
          { id: 'catalogue', label: 'Product Catalogue', icon: Package },
          { id: 'low_demand', label: `Low Demand Products (${lowDemand.length})`, icon: TrendingDown },
          { id: 'restock', label: 'Smart Restocking', icon: Sparkles },
          { id: 'movements', label: 'Stock Movements', icon: History },
          { id: 'csv', label: 'CSV Import', icon: Upload },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              tab === t.id ? 'bg-navy text-white shadow-sm' : 'bg-white text-muted hover:bg-canvas hover:text-ink'
            }`}
          >
            <t.icon size={14} /> {t.label}
          </button>
        ))}
      </div>

      {tab === 'catalogue' && (
        <div className="panel space-y-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-1 flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[200px]">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by product name, SKU, or category…"
                  className="form-control !pl-9"
                />
              </div>
              <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="form-control !w-auto min-w-[140px]">
                <option value="All">All Categories</option>
                {PRODUCT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="form-control !w-auto min-w-[150px]">
                <option value="name">Sort: Name (A–Z)</option>
                <option value="quantity_asc">Sort: Lowest Stock</option>
                <option value="quantity_desc">Sort: Highest Stock</option>
                <option value="value_desc">Sort: Highest Value</option>
              </select>
            </div>
            <button onClick={loadAll} className="inline-flex items-center gap-1.5 rounded-xl border border-[#dce6e0] px-3 py-2 text-xs font-semibold text-ink hover:bg-canvas">
              <RefreshCw size={13} /> Refresh
            </button>
          </div>

          {filteredItems.length === 0 ? (
            <EmptyState
              title="No matching products"
              body="Try clearing your filters or add a new product to your shop catalogue."
              action={<button onClick={openCreateModal} className="rounded-xl bg-forest px-4 py-2 text-xs font-semibold text-white">Add Product</button>}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] text-left">
                <thead className="bg-[#f8faf8] text-[10px] uppercase tracking-wider text-muted">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Product</th>
                    <th className="px-3 py-3 font-semibold">Category</th>
                    <th className="px-3 py-3 font-semibold">Demand (7d/30d)</th>
                    <th className="px-3 py-3 font-semibold">Purchase / Sell</th>
                    <th className="px-3 py-3 font-semibold">Stock</th>
                    <th className="px-3 py-3 font-semibold">Stock Value</th>
                    <th className="px-4 py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.map((item) => (
                    <tr
                      key={item.id}
                      className={`border-t border-[#edf2ef] text-xs ${
                        item.is_high_demand_low_stock ? 'bg-red-50/70 hover:bg-red-50' : 'hover:bg-[#fbfdfb]'
                      }`}
                    >
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className={`font-semibold ${item.is_high_demand_low_stock ? 'text-red-900' : 'text-ink'}`}>{item.name}</p>
                          {item.is_high_demand_low_stock && <StatusBadge tone="red">High Demand – Low Stock</StatusBadge>}
                        </div>
                        <p className="text-[11px] text-muted">{item.sku || 'No SKU'} · {item.supplier_name || 'No supplier'}</p>
                      </td>
                      <td className="px-3 py-3.5 text-muted">{item.category}</td>
                      <td className="px-3 py-3.5">
                        <StatusBadge tone={item.demand_level === 'high' ? 'green' : item.demand_level === 'medium' ? 'navy' : 'neutral'}>
                          {item.demand_level} ({item.units_sold_7d}/{item.units_sold_30d})
                        </StatusBadge>
                      </td>
                      <td className="px-3 py-3.5">
                        <span>{money(item.purchase_price)} / <b>{money(item.selling_price)}</b></span>
                      </td>
                      <td className="px-3 py-3.5">
                        <StatusBadge tone={item.status === 'out_of_stock' || item.is_high_demand_low_stock ? 'red' : item.status === 'low_stock' ? 'amber' : 'green'}>
                          {item.quantity} {item.unit}
                        </StatusBadge>
                      </td>
                      <td className="px-3 py-3.5 font-medium text-ink">{money(item.stock_value)}</td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button onClick={() => setDetailProduct(item)} title="View details" className="rounded-lg p-1.5 text-muted hover:bg-canvas hover:text-navy"><Eye size={15} /></button>
                          <button
                            onClick={() => {
                              setFormError('')
                              setAdjustForm({ movement_type: 'purchase', quantity: '10', unit_cost: String(item.purchase_price), reason: 'New stock purchase', movement_date: todayISO(), batch_number: '', expiry_date: '' })
                              setAdjustModal(item)
                            }}
                            title="Adjust / Purchase stock"
                            className="rounded-lg p-1.5 text-leaf hover:bg-[#eaf5ed]"
                          >
                            <SlidersHorizontal size={15} />
                          </button>
                          <button onClick={() => openEditModal(item)} title="Edit product" className="rounded-lg p-1.5 text-muted hover:bg-canvas hover:text-ink"><Edit3 size={15} /></button>
                          <button onClick={() => setDeleteTarget(item)} title="Delete product" className="rounded-lg p-1.5 text-muted hover:bg-red-50 hover:text-red-600"><Trash2 size={15} /></button>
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

      {tab === 'low_demand' && (
        <div className="panel space-y-4">
          <div>
            <h2 className="font-display text-base font-bold text-ink">Low Demand Products</h2>
            <p className="text-xs text-muted">Products with consistently low sales (≤1 unit in 30 days). Discontinuing preserves all historical sales & stock audit records.</p>
          </div>
          {lowDemand.length === 0 ? (
            <EmptyState title="No low-demand products detected" body="All active products have steady or high customer demand." />
          ) : (
            <div className="space-y-3">
              {lowDemand.map((item) => (
                <div key={item.product_id} className="flex flex-col justify-between gap-3 rounded-xl border border-[#e6ede9] p-4 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-ink">{item.product_name}</p>
                      <StatusBadge tone="amber">Low Demand</StatusBadge>
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      Stock: <b>{item.current_stock} {item.unit}</b> · Sold 7d/30d: <b>{item.units_sold_7d}/{item.units_sold_30d}</b> · Value: <b>{money(item.current_stock * item.purchase_price)}</b>
                    </p>
                    <p className="mt-1 text-[11px] text-muted">{item.explanation}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => {
                        setFormError('')
                        setAdjustForm({ movement_type: 'adjustment_out', quantity: '1', unit_cost: '', reason: 'Clearance / reduce low-demand stock', movement_date: todayISO(), batch_number: '', expiry_date: '' })
                        setAdjustModal(item)
                      }}
                      className="rounded-xl border border-[#dce6e0] px-3 py-1.5 text-xs font-semibold text-ink hover:bg-canvas"
                    >
                      Reduce Stock
                    </button>
                    <button
                      onClick={() => setDiscontinueTarget(item)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                    >
                      <Archive size={13} /> Stop Purchasing / Discontinue
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'restock' && (
        <div className="panel space-y-4">
          <div>
            <h2 className="font-display text-base font-bold text-ink">Smart Restocking Recommendations</h2>
            <p className="text-xs text-muted">Formula: Reorder Point = (30-day daily velocity × lead time) + safety stock. Every calculation is shown transparently.</p>
          </div>
          {restockRecs.length === 0 ? (
            <EmptyState title="No restocking items to display" body="All products are comfortably stocked above reorder points." />
          ) : (
            <div className="space-y-3">
              {restockRecs.map((r) => (
                <div key={r.product_id} className={`rounded-xl border p-4 ${r.priority === 'critical' ? 'border-red-200 bg-red-50/40' : 'border-[#e6ede9]'}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-ink">{r.product_name} <span className="text-xs font-normal text-muted">({r.category})</span></p>
                      <p className="mt-0.5 text-xs text-muted">
                        Current: <b>{r.current_stock} {r.unit}</b> · Reorder Point: <b>{r.reorder_point}</b> · 7d/30d Sales: <b>{r.sales_7d}/{r.sales_30d} {r.unit}</b>
                      </p>
                    </div>
                    <StatusBadge tone={r.priority === 'critical' ? 'red' : 'amber'}>
                      Restock +{r.suggested_restock_qty} {r.unit} ({money(r.estimated_restock_cost)})
                    </StatusBadge>
                  </div>
                  <p className="mt-2 rounded-lg bg-[#f7faf8] px-3 py-2 text-[11px] text-muted">{r.calculation}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'movements' && (
        <div className="panel">
          <h2 className="mb-3 font-display text-base font-bold text-ink">Stock Movement Audit Log</h2>
          {movements.length === 0 ? (
            <EmptyState icon={History} title="No stock movements logged yet" body="Purchases, sales, and manual adjustments are automatically audited here." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="bg-[#f8faf8] text-[10px] uppercase tracking-wider text-muted">
                  <tr>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Product</th>
                    <th className="px-4 py-2.5">Type</th>
                    <th className="px-4 py-2.5">Change</th>
                    <th className="px-4 py-2.5">Prev → New</th>
                    <th className="px-4 py-2.5">Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {movements.map((m) => (
                    <tr key={m.id} className="border-t border-[#edf2ef]">
                      <td className="px-4 py-3 text-muted">{fmtDate(m.movement_date)}</td>
                      <td className="px-4 py-3 font-semibold text-ink">{m.product_name}</td>
                      <td className="px-4 py-3"><StatusBadge tone={m.quantity_change > 0 ? 'green' : 'amber'}>{m.movement_type}</StatusBadge></td>
                      <td className={`px-4 py-3 font-bold ${m.quantity_change > 0 ? 'text-leaf' : 'text-red-600'}`}>{m.quantity_change > 0 ? `+${m.quantity_change}` : m.quantity_change} {m.unit}</td>
                      <td className="px-4 py-3 text-muted">{m.previous_quantity} → {m.new_quantity}</td>
                      <td className="px-4 py-3 text-muted">{m.reason || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'csv' && (
        <div className="panel space-y-4">
          <div>
            <h2 className="font-display text-base font-bold text-ink">Bulk Import Products via CSV</h2>
            <p className="mt-1 text-xs text-muted">Download the template CSV, fill in your shop products, and upload it here.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button onClick={() => handleDownloadCsv('/api/products/csv-template', 'dukaansathi_products_template.csv')} className="inline-flex items-center gap-2 rounded-xl border border-[#dce6e0] px-4 py-2.5 text-xs font-semibold text-ink hover:bg-canvas">
              <Download size={14} /> Download Sample CSV Template
            </button>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-forest px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#194d45]">
              <Upload size={14} /> {uploadingCsv ? 'Uploading…' : 'Upload CSV File'}
              <input type="file" accept=".csv" className="hidden" onChange={handleUploadCsv} disabled={uploadingCsv} />
            </label>
          </div>
          {csvResult && (
            <div className="rounded-xl border border-[#dce6e0] bg-[#f8faf8] p-4 text-xs">
              <p className="font-bold text-forest">Imported {csvResult.imported_count} product(s).</p>
              {csvResult.errors?.length > 0 && (
                <ul className="mt-2 list-disc space-y-1 pl-4 text-red-700">{csvResult.errors.map((err, i) => <li key={i}>{err}</li>)}</ul>
              )}
            </div>
          )}
        </div>
      )}

      {/* Product Modal */}
      <Modal open={productModalOpen} title={editingProduct ? `Edit Product — ${editingProduct.name}` : 'Add New Product'} subtitle="Fields marked with * are required." onClose={() => setProductModalOpen(false)}>
        <form onSubmit={handleSaveProduct} className="space-y-4">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <FormField label="Product Name *"><input required className="form-control" placeholder="e.g. Basmati Rice" value={productForm.name} onChange={(e) => setProductForm({ ...productForm, name: e.target.value })} /></FormField>
            <FormField label="Category *"><select className="form-control" value={productForm.category} onChange={(e) => setProductForm({ ...productForm, category: e.target.value })}>{PRODUCT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</select></FormField>
            <FormField label="SKU / Barcode (Optional)"><input className="form-control" placeholder="e.g. RICE001" value={productForm.sku} onChange={(e) => setProductForm({ ...productForm, sku: e.target.value })} /></FormField>
            <FormField label="Unit *"><select className="form-control" value={productForm.unit} onChange={(e) => setProductForm({ ...productForm, unit: e.target.value })}>{UNITS.map((u) => <option key={u} value={u}>{u}</option>)}</select></FormField>
            <FormField label="Purchase Price (₹) *"><input type="number" step="0.01" min="0" required className="form-control" value={productForm.purchase_price} onChange={(e) => setProductForm({ ...productForm, purchase_price: e.target.value })} /></FormField>
            <FormField label="Selling Price (₹) *"><input type="number" step="0.01" min="0" required className="form-control" value={productForm.selling_price} onChange={(e) => setProductForm({ ...productForm, selling_price: e.target.value })} /></FormField>
            {!editingProduct && <FormField label="Available Quantity *"><input type="number" min="0" required className="form-control" value={productForm.quantity} onChange={(e) => setProductForm({ ...productForm, quantity: e.target.value })} /></FormField>}
            <FormField label="Minimum Stock Threshold *"><input type="number" min="0" required className="form-control" value={productForm.min_stock} onChange={(e) => setProductForm({ ...productForm, min_stock: e.target.value })} /></FormField>
            <FormField label="Safety Stock (Optional)"><input type="number" min="0" className="form-control" value={productForm.safety_stock} onChange={(e) => setProductForm({ ...productForm, safety_stock: e.target.value })} /></FormField>
            <FormField label="Lead Time Days (Optional)"><input type="number" min="0" className="form-control" value={productForm.lead_time_days} onChange={(e) => setProductForm({ ...productForm, lead_time_days: e.target.value })} /></FormField>
            <FormField label="Supplier Name (Optional)"><input className="form-control" value={productForm.supplier_name} onChange={(e) => setProductForm({ ...productForm, supplier_name: e.target.value })} /></FormField>
            <div className="sm:col-span-2"><FormField label="Description (Optional)"><textarea rows={2} className="form-control" value={productForm.description} onChange={(e) => setProductForm({ ...productForm, description: e.target.value })} /></FormField></div>
          </div>
          {formError && <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">{formError}</p>}
          <div className="flex justify-end gap-2.5">
            <button type="button" onClick={() => setProductModalOpen(false)} className="rounded-xl border border-[#dce6e0] px-4 py-2 text-xs font-semibold text-ink">Cancel</button>
            <button disabled={savingProduct} className="rounded-xl bg-forest px-5 py-2 text-xs font-semibold text-white">{savingProduct ? 'Saving…' : editingProduct ? 'Save Changes' : 'Create Product'}</button>
          </div>
        </form>
      </Modal>

      {/* Adjust Stock Modal */}
      <Modal open={Boolean(adjustModal)} title={`Adjust Stock — ${adjustModal?.name || adjustModal?.product_name || ''}`} subtitle={`Current stock: ${adjustModal?.quantity ?? adjustModal?.current_stock ?? 0} ${adjustModal?.unit || ''}.`} onClose={() => setAdjustModal(null)}>
        <form onSubmit={handleAdjustStock} className="space-y-4">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <FormField label="Action Type *"><select className="form-control" value={adjustForm.movement_type} onChange={(e) => setAdjustForm({ ...adjustForm, movement_type: e.target.value })}><option value="purchase">Purchase / Add New Stock (+)</option><option value="adjustment_in">Manual Increase (+)</option><option value="adjustment_out">Manual Reduction (−)</option><option value="damage">Damaged / Missing (−)</option><option value="expiry_writeoff">Expired Write-off (−)</option></select></FormField>
            <FormField label={`Quantity (${adjustModal?.unit || 'units'}) *`}><input type="number" min="1" required className="form-control" value={adjustForm.quantity} onChange={(e) => setAdjustForm({ ...adjustForm, quantity: e.target.value })} /></FormField>
            <FormField label="Date *"><input type="date" className="form-control" value={adjustForm.movement_date} onChange={(e) => setAdjustForm({ ...adjustForm, movement_date: e.target.value })} /></FormField>
            {adjustForm.movement_type === 'purchase' && <FormField label="Unit Cost (₹)"><input type="number" step="0.01" min="0" className="form-control" value={adjustForm.unit_cost} onChange={(e) => setAdjustForm({ ...adjustForm, unit_cost: e.target.value })} /></FormField>}
            <div className="sm:col-span-2"><FormField label="Reason *"><input required className="form-control" value={adjustForm.reason} onChange={(e) => setAdjustForm({ ...adjustForm, reason: e.target.value })} /></FormField></div>
          </div>
          {formError && <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">{formError}</p>}
          <div className="flex justify-end gap-2.5">
            <button type="button" onClick={() => setAdjustModal(null)} className="rounded-xl border border-[#dce6e0] px-4 py-2 text-xs font-semibold text-ink">Cancel</button>
            <button disabled={savingAdjust} className="rounded-xl bg-forest px-5 py-2 text-xs font-semibold text-white">{savingAdjust ? 'Applying…' : 'Save Movement'}</button>
          </div>
        </form>
      </Modal>

      {/* Product Detail Modal */}
      <Modal open={Boolean(detailProduct)} title={detailProduct?.name || 'Product Details'} subtitle={detailProduct?.category} onClose={() => setDetailProduct(null)}>
        {detailProduct && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#f7faf8] p-4">
              <div><p className="text-muted">Demand Level</p><p className="font-bold uppercase text-ink">{detailProduct.demand_level} ({detailProduct.units_sold_7d} in 7d)</p></div>
              <div><p className="text-muted">Stock</p><p className="font-bold text-ink">{detailProduct.quantity} {detailProduct.unit} (Min {detailProduct.min_stock})</p></div>
              <div><p className="text-muted">Purchase / Selling</p><p className="font-semibold">{money(detailProduct.purchase_price)} / {money(detailProduct.selling_price)}</p></div>
              <div><p className="text-muted">Profit / Unit</p><p className="font-bold text-leaf">{money(detailProduct.profit_per_unit)}</p></div>
            </div>
            {detailProduct.restock_calculation && <p className="rounded-xl border border-[#dce6e0] p-3 text-muted">{detailProduct.restock_calculation}</p>}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(discontinueTarget)}
        title="Discontinue Low-Demand Product?"
        message={`Mark "${discontinueTarget?.product_name}" as discontinued and remove from active inventory? Historical sales and stock movements will be preserved.`}
        confirmLabel="Confirm Discontinue"
        danger={false}
        busy={deleting}
        onCancel={() => setDiscontinueTarget(null)}
        onConfirm={handleDiscontinue}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Product?"
        message={`Permanently delete "${deleteTarget?.name}"? To preserve historical records instead, use Low Demand → Discontinue.`}
        confirmLabel="Delete Product"
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </div>
  )
}

function FormField({ label, children }) {
  return <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">{label}</span>{children}</label>
}
