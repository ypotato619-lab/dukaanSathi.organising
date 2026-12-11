import { useEffect, useState } from 'react'
import { Activity, AlertTriangle, CheckCircle2, Clock, Plus, ShieldAlert, Trash2 } from 'lucide-react'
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
import { addDaysISO, fmtDate, money, todayISO } from '../utils/format'

export default function ExpiryMonitorPage() {
  const [batches, setBatches] = useState([])
  const [alerts, setAlerts] = useState(null)
  const [products, setProducts] = useState([])
  const [categoryTab, setCategoryTab] = useState('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [toast, setToast] = useState(null)

  const [modalOpen, setModalOpen] = useState(false)
  const [form, setForm] = useState({
    product_id: '',
    batch_number: '',
    quantity: '10',
    manufacturing_date: '',
    purchase_date: todayISO(),
    expiry_date: addDaysISO(14),
    purchase_price: '',
  })
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [deleteTarget, setDeleteTarget] = useState(null)

  const loadAll = async () => {
    setLoading(true)
    setError('')
    try {
      const [eRes, aRes, pRes] = await Promise.all([
        api.get('/api/expiry'),
        api.get('/api/expiry/alerts'),
        api.get('/api/products'),
      ])
      setBatches(eRes.data.batches || [])
      setAlerts(aRes.data)
      setProducts(pRes.data)
    } catch (e) {
      setError(getErrorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  const openModal = () => {
    const p = products[0]
    setForm({
      product_id: p ? String(p.id) : '',
      batch_number: `B-${todayISO().replace(/-/g, '').slice(2)}`,
      quantity: '10',
      manufacturing_date: '',
      purchase_date: todayISO(),
      expiry_date: addDaysISO(14),
      purchase_price: p ? String(p.purchase_price) : '',
    })
    setFormError('')
    setModalOpen(true)
  }

  const handleSave = async (e) => {
    e.preventDefault()
    setFormError('')
    if (!form.product_id || Number(form.quantity) <= 0 || Number(form.purchase_price) < 0) {
      setFormError('Select a product with positive quantity and valid purchase price.')
      return
    }
    setSaving(true)
    try {
      await api.post('/api/expiry/batches', {
        product_id: Number(form.product_id),
        batch_number: form.batch_number.trim(),
        quantity: Number(form.quantity),
        manufacturing_date: form.manufacturing_date || null,
        purchase_date: form.purchase_date,
        expiry_date: form.expiry_date,
        purchase_price: Number(form.purchase_price),
      })
      setToast({ type: 'success', message: 'Inventory batch added to expiry monitor.' })
      setModalOpen(false)
      loadAll()
    } catch (err) {
      setFormError(getErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const handleResolveBatchAlert = async (batchId) => {
    try {
      await api.post(`/api/expiry/alerts/${batchId}/resolve`)
      setToast({ type: 'success', message: 'Expiry reminder marked as acknowledged/resolved.' })
      loadAll()
    } catch (err) {
      setToast({ type: 'error', message: getErrorMessage(err) })
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    try {
      await api.delete(`/api/expiry/batches/${deleteTarget.id}`)
      setToast({ type: 'success', message: `Batch ${deleteTarget.batch_number} removed.` })
      setDeleteTarget(null)
      loadAll()
    } catch (err) {
      setToast({ type: 'error', message: getErrorMessage(err) })
    }
  }

  const s = alerts?.summary
  const displayedBatches =
    categoryTab === 'expired'
      ? alerts?.expired || []
      : categoryTab === '3d'
      ? alerts?.expiring_3d || []
      : categoryTab === '7d'
      ? alerts?.expiring_7d || []
      : categoryTab === '30d'
      ? alerts?.expiring_30d || []
      : categoryTab === 'safe'
      ? alerts?.safe || []
      : batches

  const getVisualBadge = (b) => {
    if (b.days_remaining < 0) return { label: 'Expired (Red)', cls: 'bg-red-100 text-red-800 border-red-200' }
    if (b.days_remaining <= 7) return { label: 'Expiring Soon (Orange)', cls: 'bg-orange-100 text-orange-800 border-orange-200' }
    if (b.days_remaining <= 30) return { label: 'Expiring <=30d (Yellow)', cls: 'bg-yellow-100 text-yellow-800 border-yellow-200' }
    return { label: 'Safe (Green)', cls: 'bg-[#eaf5ed] text-leaf border-[#cde7d5]' }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        badge="EXPIRY MONITOR & FEFO"
        title="Batch Expiry Reminders & Stock Rotation"
        subtitle="Categorized expiry alerts (Red/Orange/Yellow/Green), FEFO rotation queue, and reminder acknowledgment."
        actions={
          <button onClick={openModal} className="inline-flex items-center gap-1.5 rounded-xl bg-forest px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#194d45]">
            <Plus size={15} /> Add Batch
          </button>
        }
      />

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      <ErrorBanner message={error} onRetry={loadAll} />

      {loading ? (
        <LoadingCards count={4} />
      ) : s ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Expired Products" value={s.expired_count} sub={`Expired value: ${money(s.expired_value)}`} icon={ShieldAlert} tone="red" />
          <StatCard label="Expiring Within 3 Days" value={s.expiring_3d_count} sub="Immediate FEFO rotation" icon={AlertTriangle} tone="amber" />
          <StatCard label="Expiring 7d / 30d" value={`${s.expiring_7d_count} / ${s.expiring_30d_count}`} sub={`${s.safe_count || 0} safe batches (>30d)`} icon={Clock} tone="navy" />
          <StatCard label="At-Risk Stock Value" value={money(s.at_risk_value)} sub="Purchase value expiring <= 30d" icon={Activity} tone="purple" />
        </div>
      ) : null}

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#e5ede8] pb-3">
        {[
          { id: 'all', label: `All Batches (${batches.length})` },
          { id: 'expired', label: `Expired (${alerts?.expired?.length || 0})` },
          { id: '3d', label: `<= 3 Days (${alerts?.expiring_3d?.length || 0})` },
          { id: '7d', label: `4–7 Days (${alerts?.expiring_7d?.length || 0})` },
          { id: '30d', label: `8–30 Days (${alerts?.expiring_30d?.length || 0})` },
          { id: 'safe', label: `Safe (${alerts?.safe?.length || 0})` },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setCategoryTab(t.id)}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${categoryTab === t.id ? 'bg-navy text-white' : 'bg-white text-muted hover:text-ink'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.45fr_1fr]">
        <div className="panel">
          <h2 className="mb-3 font-display text-base font-bold text-ink">Inventory Batches & Expiry Reminders</h2>
          {displayedBatches.length === 0 ? (
            <EmptyState icon={Activity} title="No batches in this category" body="Add product batches with expiry dates to track shelf life." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-xs">
                <thead className="bg-[#f8faf8] text-[10px] uppercase text-muted">
                  <tr>
                    <th className="px-4 py-2.5">Product / Batch</th>
                    <th className="px-3 py-2.5">Qty</th>
                    <th className="px-3 py-2.5">Expiry / Days</th>
                    <th className="px-3 py-2.5">At-Risk Value</th>
                    <th className="px-3 py-2.5">Alert Status</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {displayedBatches.map((b) => {
                    const vis = getVisualBadge(b)
                    return (
                      <tr key={b.id} className="border-t border-[#edf2ef]">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-ink">{b.product_name}</p>
                          <p className="text-[11px] text-muted">Batch {b.batch_number} · Bought {fmtDate(b.purchase_date)}</p>
                        </td>
                        <td className="px-3 py-3 font-medium">{b.quantity} {b.product_unit}</td>
                        <td className="px-3 py-3 text-muted">
                          <p>{fmtDate(b.expiry_date)}</p>
                          <p className="text-[10px] font-semibold">{b.days_remaining < 0 ? `${Math.abs(b.days_remaining)}d expired` : `${b.days_remaining}d left`}</p>
                        </td>
                        <td className="px-3 py-3 font-semibold">{money(b.at_risk_value)}</td>
                        <td className="px-3 py-3">
                          <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${vis.cls}`}>{vis.label}</span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            {b.days_remaining <= 30 && !b.alert_resolved && (
                              <button
                                onClick={() => handleResolveBatchAlert(b.id)}
                                title="Acknowledge / Resolve reminder"
                                className="inline-flex items-center gap-1 rounded-lg border border-[#dce6e0] px-2 py-1 text-[10px] font-semibold text-forest hover:bg-[#eaf5ed]"
                              >
                                <CheckCircle2 size={12} /> Resolve
                              </button>
                            )}
                            {b.alert_resolved && <StatusBadge tone="neutral">Resolved</StatusBadge>}
                            <button onClick={() => setDeleteTarget(b)} className="rounded-lg p-1.5 text-muted hover:bg-red-50 hover:text-red-600"><Trash2 size={15} /></button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="space-y-5">
          <div className="panel">
            <h2 className="font-display text-base font-bold text-ink">FEFO Stock Rotation Queue</h2>
            <p className="mt-0.5 text-xs text-muted">Sell earliest-expiring non-expired batches first. Expired batches are never recommended.</p>
            <div className="mt-3 space-y-2.5">
              {alerts?.fefo_recommendations?.length ? (
                alerts.fefo_recommendations.slice(0, 6).map((b, idx) => (
                  <div key={b.id} className="flex items-center justify-between rounded-xl border border-[#edf2ef] bg-[#fafcfa] px-3 py-2.5 text-xs">
                    <div>
                      <p className="font-semibold text-ink">#{idx + 1} · {b.product_name} ({b.batch_number})</p>
                      <p className="text-[11px] text-muted">{b.quantity} {b.product_unit} · Expires {fmtDate(b.expiry_date)}</p>
                    </div>
                    <StatusBadge tone={b.days_remaining <= 7 ? 'amber' : 'green'}>{b.days_remaining}d left</StatusBadge>
                  </div>
                ))
              ) : (
                <EmptyState title="No eligible FEFO batches" body="Add non-expired batches to see rotation priority." />
              )}
            </div>
          </div>

          <div className="panel">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-ink">Velocity-Based Expiry Risk</h2>
              <StatusBadge tone="amber">ESTIMATE</StatusBadge>
            </div>
            <p className="mt-0.5 text-xs text-muted">Estimates unsold units before expiry using 30-day sales velocity.</p>
            <div className="mt-3 space-y-2">
              {alerts?.risk_estimates?.filter((r) => r.estimated_unsold_units > 0).slice(0, 5).map((r) => (
                <div key={r.batch_id} className="rounded-xl border border-[#edf2ef] p-3 text-xs">
                  <div className="flex justify-between font-semibold">
                    <span>{r.product_name} ({r.batch_number})</span>
                    <span className="text-red-600">{r.estimated_unsold_units} {r.unit} ({money(r.estimated_at_risk_value)})</span>
                  </div>
                  <p className="mt-1 text-[11px] text-muted">Velocity: {r.daily_sales_velocity}/day · {r.days_remaining < 0 ? 'Expired' : `${r.days_remaining}d left`}</p>
                </div>
              )) || null}
            </div>
          </div>
        </div>
      </div>

      <Modal open={modalOpen} title="Add Inventory Batch" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Product *</span><select required className="form-control" value={form.product_id} onChange={(e) => { const p = products.find((x) => String(x.id) === e.target.value); setForm({ ...form, product_id: e.target.value, purchase_price: p ? String(p.purchase_price) : form.purchase_price }) }}>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Batch Number *</span><input required className="form-control" value={form.batch_number} onChange={(e) => setForm({ ...form, batch_number: e.target.value })} /></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Quantity *</span><input type="number" min="1" required className="form-control" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} /></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Purchase Price / Unit (₹) *</span><input type="number" step="0.01" min="0" required className="form-control" value={form.purchase_price} onChange={(e) => setForm({ ...form, purchase_price: e.target.value })} /></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Manufacturing Date (Optional)</span><input type="date" className="form-control" value={form.manufacturing_date} onChange={(e) => setForm({ ...form, manufacturing_date: e.target.value })} /></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Purchase Date *</span><input type="date" required className="form-control" value={form.purchase_date} onChange={(e) => setForm({ ...form, purchase_date: e.target.value })} /></label>
            <label className="block sm:col-span-2"><span className="mb-1.5 block text-xs font-semibold text-ink">Expiry Date *</span><input type="date" required className="form-control" value={form.expiry_date} onChange={(e) => setForm({ ...form, expiry_date: e.target.value })} /></label>
          </div>
          {formError && <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">{formError}</p>}
          <div className="flex justify-end gap-2.5">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-xl border border-[#dce6e0] px-4 py-2 text-xs font-semibold">Cancel</button>
            <button disabled={saving} className="rounded-xl bg-forest px-5 py-2 text-xs font-semibold text-white">{saving ? 'Saving…' : 'Save Batch'}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog open={Boolean(deleteTarget)} title="Delete Batch?" message={`Remove batch ${deleteTarget?.batch_number} from expiry tracking?`} confirmLabel="Delete" onCancel={() => setDeleteTarget(null)} onConfirm={handleDelete} />
    </div>
  )
}
