import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, MapPin, Plus, Scale, Search, Store, Trash2 } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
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

const PACK_UNITS = ['kg', 'g', 'litre', 'ml', 'pcs', 'dozen', 'pack']

export default function PriceComparisonPage() {
  const [searchTerm, setSearchTerm] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [competitors, setCompetitors] = useState([])
  const [locations, setLocations] = useState({ cities: [], areas: [], pincodes: [] })
  const [city, setCity] = useState('')
  const [area, setArea] = useState('')
  const [pincode, setPincode] = useState('')

  const [selectedProductId, setSelectedProductId] = useState('')
  const [comparison, setComparison] = useState(null)
  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [toast, setToast] = useState(null)

  const [storeModal, setStoreModal] = useState(false)
  const [storeForm, setStoreForm] = useState({ name: '', category: 'Grocery & Kirana', location: '', city: 'Jaipur', pincode: '', contact: '', is_verified: true })
  const [savingStore, setSavingStore] = useState(false)

  const [obsModal, setObsModal] = useState(false)
  const [obsForm, setObsForm] = useState({
    product_id: '',
    competitor_id: '',
    brand: 'Standard',
    quality_grade: 'Regular',
    pack_quantity: '1',
    pack_unit: 'kg',
    observed_price: '',
    observation_date: todayISO(),
    source: 'Manually observed',
    is_verified: true,
    notes: '',
  })
  const [savingObs, setSavingObs] = useState(false)
  const [formError, setFormError] = useState('')
  const [deleteTarget, setDeleteTarget] = useState(null)

  const loadBase = async () => {
    setLoading(true)
    setError('')
    try {
      const [sRes, cRes, lRes] = await Promise.all([
        api.get('/api/prices/search', { params: { q: searchTerm } }),
        api.get('/api/competitors'),
        api.get('/api/prices/locations'),
      ])
      setSearchResults(sRes.data)
      setCompetitors(cRes.data)
      setLocations(lRes.data)
      if (!selectedProductId && sRes.data.length > 0) {
        const preferred = sRes.data.find((p) => p.observation_count > 0) || sRes.data[0]
        setSelectedProductId(String(preferred.id))
      }
    } catch (e) {
      setError(getErrorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  const loadComparison = async (pid = selectedProductId) => {
    if (!pid) return
    try {
      const [cmpRes, hRes] = await Promise.all([
        api.get('/api/prices/compare', {
          params: {
            product_id: pid,
            city: city || undefined,
            location: area || undefined,
            pincode: pincode || undefined,
          },
        }),
        api.get(`/api/prices/history/${pid}`),
      ])
      setComparison(cmpRes.data)
      setHistory(hRes.data)
    } catch (e) {
      setToast({ type: 'error', message: getErrorMessage(e) })
    }
  }

  useEffect(() => {
    loadBase()
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => {
      api
        .get('/api/prices/search', { params: { q: searchTerm } })
        .then(({ data }) => setSearchResults(data))
        .catch(() => {})
    }, 200)
    return () => clearTimeout(timer)
  }, [searchTerm])

  useEffect(() => {
    if (selectedProductId) loadComparison(selectedProductId)
  }, [selectedProductId, city, area, pincode])

  const handleSaveStore = async (e) => {
    e.preventDefault()
    setFormError('')
    setSavingStore(true)
    try {
      await api.post('/api/competitors', storeForm)
      setToast({ type: 'success', message: `Added competitor "${storeForm.name}".` })
      setStoreModal(false)
      loadBase()
    } catch (err) {
      setFormError(getErrorMessage(err))
    } finally {
      setSavingStore(false)
    }
  }

  const handleSaveObs = async (e) => {
    e.preventDefault()
    setFormError('')
    if (!obsForm.product_id || !obsForm.competitor_id || Number(obsForm.observed_price) <= 0 || Number(obsForm.pack_quantity) <= 0) {
      setFormError('Select product, competitor, positive pack quantity, and positive price.')
      return
    }
    setSavingObs(true)
    try {
      await api.post('/api/prices/observations', {
        ...obsForm,
        product_id: Number(obsForm.product_id),
        competitor_id: Number(obsForm.competitor_id),
        pack_quantity: Number(obsForm.pack_quantity),
        observed_price: Number(obsForm.observed_price),
      })
      setToast({ type: 'success', message: 'Competitor price saved & normalized.' })
      setObsModal(false)
      setSelectedProductId(String(obsForm.product_id))
      await loadBase()
      await loadComparison(obsForm.product_id)
    } catch (err) {
      setFormError(getErrorMessage(err))
    } finally {
      setSavingObs(false)
    }
  }

  const handleDeleteObs = async () => {
    if (!deleteTarget) return
    try {
      await api.delete(`/api/prices/observations/${deleteTarget.id}`)
      setToast({ type: 'success', message: 'Price observation deleted.' })
      setDeleteTarget(null)
      loadBase()
      loadComparison(selectedProductId)
    } catch (err) {
      setToast({ type: 'error', message: getErrorMessage(err) })
    }
  }

  const rec = comparison?.recommendation
  const obsList = comparison?.observations || []
  const chartBars = comparison?.product
    ? [
        { name: 'Your Cost', price: comparison.product.purchase_price },
        { name: 'Your Price', price: comparison.product.selling_price },
        ...obsList.map((o) => ({ name: o.competitor_name.split(' ')[0], price: Number(o.normalized_unit_price) })),
      ]
    : []

  return (
    <div className="space-y-6">
      <PageHeader
        badge="LOCATION-BASED PRICE COMPARISON"
        title="Customer Product Search & Price Intelligence"
        subtitle="Search any product, filter by city, locality, or PIN code, compare normalized unit prices, and check margin-safe recommendations."
        actions={
          <>
            <button
              onClick={() => {
                setFormError('')
                setStoreForm({ name: '', category: 'Grocery & Kirana', location: '', city: 'Jaipur', pincode: '', contact: '', is_verified: true })
                setStoreModal(true)
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#dce6e0] bg-white px-3.5 py-2.5 text-xs font-semibold text-ink hover:bg-canvas"
            >
              <Store size={15} /> Add Competitor Store
            </button>
            <button
              onClick={() => {
                setFormError('')
                setObsForm({
                  product_id: selectedProductId || String(searchResults[0]?.id || ''),
                  competitor_id: String(competitors[0]?.id || ''),
                  brand: 'Standard',
                  quality_grade: 'Regular',
                  pack_quantity: '1',
                  pack_unit: 'kg',
                  observed_price: '',
                  observation_date: todayISO(),
                  source: 'Manually observed',
                  is_verified: true,
                  notes: '',
                })
                setObsModal(true)
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-forest px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#194d45]"
            >
              <Plus size={15} /> Add Competitor Price
            </button>
          </>
        }
      />

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      <ErrorBanner message={error} onRetry={loadBase} />

      {/* Prominent Customer Product Search + Location Filter Bar */}
      <div className="panel space-y-4">
        <div className="grid gap-3 md:grid-cols-[1.6fr_1fr_1fr_0.8fr]">
          <div className="relative">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-leaf" />
            <input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search for a product to compare prices..."
              className="form-control !pl-10 !py-2.5 font-medium"
            />
          </div>
          <div className="relative">
            <MapPin size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              list="city-list"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="City (e.g. Jaipur)"
              className="form-control !pl-9"
            />
            <datalist id="city-list">{locations.cities.map((c) => <option key={c} value={c} />)}</datalist>
          </div>
          <div>
            <input
              list="area-list"
              value={area}
              onChange={(e) => setArea(e.target.value)}
              placeholder="Area / Locality (e.g. Malviya Nagar)"
              className="form-control"
            />
            <datalist id="area-list">{locations.areas.map((a) => <option key={a} value={a} />)}</datalist>
          </div>
          <div>
            <input
              list="pin-list"
              value={pincode}
              onChange={(e) => setPincode(e.target.value)}
              placeholder="PIN code (Optional)"
              className="form-control"
            />
            <datalist id="pin-list">{locations.pincodes.map((p) => <option key={p} value={p} />)}</datalist>
          </div>
        </div>

        {/* Matching Product Pills */}
        <div className="flex flex-wrap gap-2">
          {searchResults.slice(0, 12).map((p) => (
            <button
              key={p.id}
              onClick={() => setSelectedProductId(String(p.id))}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                String(p.id) === String(selectedProductId)
                  ? 'border-forest bg-forest text-white'
                  : 'border-[#dce6e0] bg-[#f9fbf9] text-ink hover:border-leaf'
              }`}
            >
              <span>{p.name}</span>
              <span className="opacity-75">({p.observation_count})</span>
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <LoadingCards count={3} />
      ) : rec ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Lowest Observed Price" value={rec.competitor_min !== null ? money(rec.competitor_min) : '—'} sub={`Your selling price: ${money(rec.current_selling_price)}`} icon={Scale} tone="green" />
          <StatCard label="Highest Observed Price" value={rec.competitor_max !== null ? money(rec.competitor_max) : '—'} sub={`Your purchase cost: ${money(rec.purchase_cost)}`} icon={Scale} tone="navy" />
          <StatCard label="Average Market Price" value={rec.competitor_avg !== null ? money(rec.competitor_avg) : '—'} sub={rec.price_difference !== undefined ? `Diff: ${rec.price_difference > 0 ? '+' : ''}${money(rec.price_difference)}` : 'No observations'} icon={Store} tone="purple" />
          <StatCard label="Recommended Price" value={money(rec.recommended_price)} sub={`Current margin: ${rec.current_margin_pct}%`} icon={CheckCircle2} tone="amber" />
        </div>
      ) : null}

      <div className="panel space-y-5">
        {rec && (
          <div className="rounded-2xl border border-[#d6e6dc] bg-[#f4faf6] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 size={17} className="text-leaf" />
                <span className="font-display text-sm font-bold text-forest">Pricing Guidance — {comparison?.product?.name} (1 {comparison?.product?.unit})</span>
                <StatusBadge tone={rec.status === 'above_market' || rec.status === 'below_min_margin' ? 'amber' : 'green'}>
                  {rec.status.replace(/_/g, ' ')}
                </StatusBadge>
              </div>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-ink">{rec.explanation}</p>
            {rec.warning && (
              <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                <AlertTriangle size={14} /> {rec.warning}
              </p>
            )}
          </div>
        )}

        {obsList.length === 0 ? (
          <EmptyState
            icon={MapPin}
            title={comparison?.empty_location_message || 'No verified prices available for this product/location.'}
            body="Clear the city/locality/PIN filter or add a verified competitor price observation manually."
          />
        ) : (
          <>
            <div className="grid gap-5 lg:grid-cols-2">
              <div>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Normalized Unit Price Comparison</h3>
                <div className="h-[220px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartBars} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf2ef" />
                      <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                      <Tooltip contentStyle={{ border: '1px solid #dce6e0', borderRadius: 12, fontSize: 12 }} />
                      <Bar dataKey="price" name="Unit Price (₹)" fill="#1E8E65" radius={[6, 6, 0, 0]} maxBarSize={38} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Observed Price History</h3>
                {history.length > 0 ? (
                  <div className="h-[220px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={history} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf2ef" />
                        <XAxis dataKey="observation_date" tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                        <Tooltip contentStyle={{ border: '1px solid #dce6e0', borderRadius: 12, fontSize: 12 }} />
                        <Line type="monotone" dataKey="normalized_unit_price" name="Normalized Price (₹)" stroke="#0F2438" strokeWidth={2} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <EmptyState title="No history yet" body="Historical observations will appear here." />
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead className="bg-[#f8faf8] text-[10px] uppercase text-muted">
                  <tr>
                    <th className="px-4 py-3">Store</th>
                    <th className="px-3 py-3">Location / PIN</th>
                    <th className="px-3 py-3">Brand / Grade</th>
                    <th className="px-3 py-3">Observed Pack</th>
                    <th className="px-3 py-3">Normalized Price</th>
                    <th className="px-3 py-3">Last Updated / Source</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {obsList.map((o) => (
                    <tr key={o.id} className="border-t border-[#edf2ef]">
                      <td className="px-4 py-3 font-semibold text-ink">{o.competitor_name}</td>
                      <td className="px-3 py-3 text-muted">{o.competitor_location} {o.pincode ? `(${o.pincode})` : ''}</td>
                      <td className="px-3 py-3">{o.brand} · <span className="text-muted">{o.quality_grade}</span></td>
                      <td className="px-3 py-3">{money(o.observed_price)} / {Number(o.pack_quantity)} {o.pack_unit}</td>
                      <td className="px-3 py-3 font-bold text-navy">{money(o.normalized_unit_price)} / {o.normalized_base_unit}</td>
                      <td className="px-3 py-3">
                        <p className="text-muted">{fmtDate(o.observation_date)} · {o.source}</p>
                        <div className="mt-1 flex gap-1">
                          <StatusBadge tone={o.is_verified ? 'green' : 'neutral'}>{o.is_verified ? 'Verified' : 'Manual'}</StatusBadge>
                          {o.is_outdated && <StatusBadge tone="amber">Outdated (&gt;14d)</StatusBadge>}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button onClick={() => setDeleteTarget(o)} className="rounded-lg p-1.5 text-muted hover:bg-red-50 hover:text-red-600"><Trash2 size={15} /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Store Modal */}
      <Modal open={storeModal} title="Add Competitor Store" onClose={() => setStoreModal(false)}>
        <form onSubmit={handleSaveStore} className="space-y-4">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Store Name *</span><input required className="form-control" value={storeForm.name} onChange={(e) => setStoreForm({ ...storeForm, name: e.target.value })} /></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Category *</span><input required className="form-control" value={storeForm.category} onChange={(e) => setStoreForm({ ...storeForm, category: e.target.value })} /></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Area / Locality *</span><input required className="form-control" value={storeForm.location} onChange={(e) => setStoreForm({ ...storeForm, location: e.target.value })} /></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">City *</span><input required className="form-control" value={storeForm.city} onChange={(e) => setStoreForm({ ...storeForm, city: e.target.value })} /></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">PIN Code (Optional)</span><input className="form-control" placeholder="302017" value={storeForm.pincode} onChange={(e) => setStoreForm({ ...storeForm, pincode: e.target.value })} /></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Contact (Optional)</span><input className="form-control" value={storeForm.contact} onChange={(e) => setStoreForm({ ...storeForm, contact: e.target.value })} /></label>
          </div>
          {formError && <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">{formError}</p>}
          <div className="flex justify-end gap-2.5">
            <button type="button" onClick={() => setStoreModal(false)} className="rounded-xl border border-[#dce6e0] px-4 py-2 text-xs font-semibold">Cancel</button>
            <button disabled={savingStore} className="rounded-xl bg-forest px-5 py-2 text-xs font-semibold text-white">{savingStore ? 'Saving…' : 'Save Store'}</button>
          </div>
        </form>
      </Modal>

      {/* Observation Modal */}
      <Modal open={obsModal} title="Add Competitor Price" subtitle="Pack sizes like 500g or 250ml are normalized automatically." onClose={() => setObsModal(false)}>
        <form onSubmit={handleSaveObs} className="space-y-4">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Product *</span><select required className="form-control" value={obsForm.product_id} onChange={(e) => setObsForm({ ...obsForm, product_id: e.target.value })}>{searchResults.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Competitor Store *</span><select required className="form-control" value={obsForm.competitor_id} onChange={(e) => setObsForm({ ...obsForm, competitor_id: e.target.value })}>{competitors.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.location})</option>)}</select></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Brand *</span><input required className="form-control" value={obsForm.brand} onChange={(e) => setObsForm({ ...obsForm, brand: e.target.value })} /></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Grade / Quality *</span><input required className="form-control" value={obsForm.quality_grade} onChange={(e) => setObsForm({ ...obsForm, quality_grade: e.target.value })} /></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Pack Quantity *</span><input type="number" step="0.001" min="0.001" required className="form-control" value={obsForm.pack_quantity} onChange={(e) => setObsForm({ ...obsForm, pack_quantity: e.target.value })} /></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Pack Unit *</span><select className="form-control" value={obsForm.pack_unit} onChange={(e) => setObsForm({ ...obsForm, pack_unit: e.target.value })}>{PACK_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}</select></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Observed Price (₹) *</span><input type="number" step="0.01" min="0.01" required className="form-control" value={obsForm.observed_price} onChange={(e) => setObsForm({ ...obsForm, observed_price: e.target.value })} /></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Observation Date *</span><input type="date" required className="form-control" value={obsForm.observation_date} onChange={(e) => setObsForm({ ...obsForm, observation_date: e.target.value })} /></label>
          </div>
          {formError && <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">{formError}</p>}
          <div className="flex justify-end gap-2.5">
            <button type="button" onClick={() => setObsModal(false)} className="rounded-xl border border-[#dce6e0] px-4 py-2 text-xs font-semibold">Cancel</button>
            <button disabled={savingObs} className="rounded-xl bg-forest px-5 py-2 text-xs font-semibold text-white">{savingObs ? 'Saving…' : 'Save Price'}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog open={Boolean(deleteTarget)} title="Delete Observation?" message="Remove this competitor price entry?" confirmLabel="Delete" onCancel={() => setDeleteTarget(null)} onConfirm={handleDeleteObs} />
    </div>
  )
}
