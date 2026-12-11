import { useEffect, useState } from 'react'
import {
  BellRing,
  Copy,
  CreditCard,
  Download,
  Edit3,
  Eye,
  MessageSquare,
  Plus,
  ReceiptText,
  Search,
  Trash2,
  UserPlus,
  Users,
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
import { addDaysISO, fmtDate, money, todayISO, triggerDownload } from '../utils/format'

const PAYMENT_METHODS = ['UPI', 'Cash', 'Card', 'Bank transfer', 'Other']

export default function InvoicesPage() {
  const [tab, setTab] = useState('invoices')
  const [invoices, setInvoices] = useState([])
  const [reminders, setReminders] = useState([])
  const [customers, setCustomers] = useState([])
  const [products, setProducts] = useState([])
  const [statusFilter, setStatusFilter] = useState('All')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [toast, setToast] = useState(null)

  const [invModalOpen, setInvModalOpen] = useState(false)
  const [invForm, setInvForm] = useState({
    customer_id: '',
    customer_name: 'Walk-in Customer',
    invoice_date: todayISO(),
    due_date: addDaysISO(7),
    discount: '0',
    tax_rate: '0',
    notes: '',
    items: [{ product_id: '', quantity: '1', unit_price: '' }],
  })
  const [savingInv, setSavingInv] = useState(false)
  const [formError, setFormError] = useState('')

  const [payModal, setPayModal] = useState(null)
  const [payForm, setPayForm] = useState({ amount: '', payment_date: todayISO(), payment_method: 'UPI', reference_number: '', notes: '' })
  const [savingPay, setSavingPay] = useState(false)

  const [followUpModal, setFollowUpModal] = useState(null)
  const [followUpHistory, setFollowUpHistory] = useState([])
  const [detailInvoice, setDetailInvoice] = useState(null)

  const [custModalOpen, setCustModalOpen] = useState(false)
  const [editingCust, setEditingCust] = useState(null)
  const [custForm, setCustForm] = useState({ name: '', phone: '', email: '', address: '', notes: '' })
  const [savingCust, setSavingCust] = useState(false)
  const [custDetail, setCustDetail] = useState(null)
  const [deleteCustTarget, setDeleteCustTarget] = useState(null)
  const [deletingCust, setDeletingCust] = useState(false)

  const loadAll = async () => {
    setLoading(true)
    setError('')
    try {
      const [iRes, rRes, cRes, pRes] = await Promise.all([
        api.get('/api/invoices', { params: { status: statusFilter } }),
        api.get('/api/invoices/payment-reminders'),
        api.get('/api/customers'),
        api.get('/api/products'),
      ])
      setInvoices(iRes.data)
      setReminders(rRes.data.reminders || [])
      setCustomers(cRes.data)
      setProducts(pRes.data)
    } catch (e) {
      setError(getErrorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [statusFilter])

  const openCreateInvoice = () => {
    const p = products[0]
    setInvForm({
      customer_id: customers[0] ? String(customers[0].id) : '',
      customer_name: customers[0] ? customers[0].name : 'Walk-in Customer',
      invoice_date: todayISO(),
      due_date: addDaysISO(7),
      discount: '0',
      tax_rate: '0',
      notes: '',
      items: p ? [{ product_id: String(p.id), quantity: '1', unit_price: String(p.selling_price) }] : [{ product_id: '', quantity: '1', unit_price: '' }],
    })
    setFormError('')
    setInvModalOpen(true)
  }

  const handleCreateInvoice = async (e) => {
    e.preventDefault()
    setFormError('')
    const items = invForm.items.filter((i) => i.product_id && Number(i.quantity) > 0)
    if (!items.length) {
      setFormError('Add at least one valid product item.')
      return
    }
    setSavingInv(true)
    try {
      await api.post('/api/invoices', {
        customer_id: invForm.customer_id ? Number(invForm.customer_id) : null,
        customer_name: invForm.customer_name,
        invoice_date: invForm.invoice_date,
        due_date: invForm.due_date,
        discount: Number(invForm.discount || 0),
        tax_rate: Number(invForm.tax_rate || 0),
        notes: invForm.notes.trim(),
        items: items.map((i) => ({ product_id: Number(i.product_id), quantity: Number(i.quantity), unit_price: i.unit_price ? Number(i.unit_price) : null })),
      })
      setToast({ type: 'success', message: 'Invoice generated successfully.' })
      setInvModalOpen(false)
      loadAll()
    } catch (err) {
      setFormError(getErrorMessage(err))
    } finally {
      setSavingInv(false)
    }
  }

  const handleRecordPayment = async (e) => {
    e.preventDefault()
    if (!payModal) return
    setFormError('')
    const amt = Number(payForm.amount)
    if (!amt || amt <= 0) {
      setFormError('Payment amount must be greater than zero.')
      return
    }
    setSavingPay(true)
    try {
      await api.post(`/api/invoices/${payModal.id}/payments`, {
        amount: amt,
        payment_date: payForm.payment_date,
        payment_method: payForm.payment_method,
        reference_number: payForm.reference_number.trim(),
        notes: payForm.notes.trim(),
      })
      setToast({ type: 'success', message: `Payment recorded for ${payModal.invoice_number}.` })
      setPayModal(null)
      loadAll()
    } catch (err) {
      setFormError(getErrorMessage(err))
    } finally {
      setSavingPay(false)
    }
  }

  const handleDownloadPdf = async (inv) => {
    try {
      const res = await api.get(`/api/invoices/${inv.id}/pdf`, { responseType: 'blob' })
      triggerDownload(res.data, `${inv.invoice_number}.pdf`)
    } catch (err) {
      setToast({ type: 'error', message: getErrorMessage(err) })
    }
  }

  const handleFollowUp = async (invoiceId) => {
    try {
      const [fuRes, histRes] = await Promise.all([
        api.post(`/api/invoices/${invoiceId}/follow-up`),
        api.get(`/api/invoices/${invoiceId}/follow-up-history`),
      ])
      setFollowUpModal(fuRes.data)
      setFollowUpHistory(histRes.data)
      loadAll()
    } catch (err) {
      setToast({ type: 'error', message: getErrorMessage(err) })
    }
  }

  const handleSaveCustomer = async (e) => {
    e.preventDefault()
    setFormError('')
    setSavingCust(true)
    try {
      if (editingCust) {
        await api.put(`/api/customers/${editingCust.id}`, custForm)
        setToast({ type: 'success', message: `Updated customer "${custForm.name}".` })
      } else {
        await api.post('/api/customers', custForm)
        setToast({ type: 'success', message: `Added customer "${custForm.name}".` })
      }
      setCustModalOpen(false)
      loadAll()
    } catch (err) {
      setFormError(getErrorMessage(err))
    } finally {
      setSavingCust(false)
    }
  }

  const handleDeleteCustomer = async () => {
    if (!deleteCustTarget) return
    setDeletingCust(true)
    try {
      await api.delete(`/api/customers/${deleteCustTarget.id}`)
      setToast({ type: 'success', message: `Deleted "${deleteCustTarget.name}".` })
      setDeleteCustTarget(null)
      loadAll()
    } catch (err) {
      setToast({ type: 'error', message: getErrorMessage(err) })
    } finally {
      setDeletingCust(false)
    }
  }

  const openCustomerDetail = async (c) => {
    try {
      const { data } = await api.get(`/api/customers/${c.id}`)
      setCustDetail(data)
    } catch (err) {
      setToast({ type: 'error', message: getErrorMessage(err) })
    }
  }

  const totalBilled = invoices.reduce((a, i) => a + Number(i.total_amount), 0)
  const totalCollected = invoices.reduce((a, i) => a + Number(i.amount_paid), 0)
  const totalOutstanding = invoices.reduce((a, i) => a + Number(i.outstanding_balance), 0)
  const overdueCount = invoices.filter((i) => i.status === 'overdue').length

  const visibleInvoices = invoices.filter((i) => {
    if (!search.trim()) return true
    const q = search.trim().toLowerCase()
    return i.invoice_number.toLowerCase().includes(q) || i.customer_name.toLowerCase().includes(q)
  })

  const visibleCustomers = customers.filter((c) => {
    if (!search.trim()) return true
    const q = search.trim().toLowerCase()
    return c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q) || c.address.toLowerCase().includes(q)
  })

  const invSubtotal = invForm.items.reduce((acc, it) => {
    const p = products.find((x) => String(x.id) === String(it.product_id))
    return acc + Math.max(0, Number(it.quantity || 0)) * Number(it.unit_price || p?.selling_price || 0)
  }, 0)
  const invTaxable = Math.max(0, invSubtotal - Number(invForm.discount || 0))
  const invTax = invTaxable * (Number(invForm.tax_rate || 0) / 100)
  const invTotal = invTaxable + invTax

  const statusTone = { paid: 'green', partial: 'amber', unpaid: 'navy', overdue: 'red' }

  return (
    <div className="space-y-6">
      <PageHeader
        badge="INVOICES, PAYMENTS & REMINDERS"
        title="Invoices, Collections & Follow-Ups"
        subtitle="Generate PDF invoices, prevent overpayments, track due-date reminders, and manage customer follow-ups."
        actions={
          <>
            <button
              onClick={() => {
                setEditingCust(null)
                setCustForm({ name: '', phone: '', email: '', address: '', notes: '' })
                setFormError('')
                setCustModalOpen(true)
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#dce6e0] bg-white px-3.5 py-2.5 text-xs font-semibold text-ink hover:bg-canvas"
            >
              <UserPlus size={15} /> Add Customer
            </button>
            <button onClick={openCreateInvoice} className="inline-flex items-center gap-1.5 rounded-xl bg-forest px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#194d45]">
              <Plus size={15} /> Create Invoice
            </button>
          </>
        }
      />

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      <ErrorBanner message={error} onRetry={loadAll} />

      {loading ? (
        <LoadingCards count={4} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Total Invoiced" value={money(totalBilled)} sub={`${invoices.length} invoice(s)`} icon={ReceiptText} tone="navy" />
          <StatCard label="Amount Collected" value={money(totalCollected)} sub="Verified invoice payments" icon={CreditCard} tone="green" />
          <StatCard label="Outstanding Receivables" value={money(totalOutstanding)} sub={`${overdueCount} overdue invoice(s)`} icon={ReceiptText} tone="red" />
          <StatCard label="Pending Reminders" value={reminders.length} sub="Unpaid / partial / overdue" icon={BellRing} tone="amber" />
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-[#e5ede8] pb-3">
        <button onClick={() => setTab('invoices')} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold ${tab === 'invoices' ? 'bg-navy text-white' : 'bg-white text-muted hover:text-ink'}`}>
          <ReceiptText size={14} /> Invoices & Payments ({invoices.length})
        </button>
        <button onClick={() => setTab('reminders')} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold ${tab === 'reminders' ? 'bg-navy text-white' : 'bg-white text-muted hover:text-ink'}`}>
          <BellRing size={14} /> Payment Reminders & Follow-Ups ({reminders.length})
        </button>
        <button onClick={() => setTab('customers')} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold ${tab === 'customers' ? 'bg-navy text-white' : 'bg-white text-muted hover:text-ink'}`}>
          <Users size={14} /> Customers ({customers.length})
        </button>
      </div>

      {tab === 'invoices' && (
        <div className="panel space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search invoice # or customer…" className="form-control !pl-9" />
            </div>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="form-control !w-auto">
              <option value="All">All Statuses</option>
              <option value="paid">Paid</option>
              <option value="partial">Partially Paid</option>
              <option value="unpaid">Unpaid</option>
              <option value="overdue">Overdue</option>
            </select>
          </div>

          {visibleInvoices.length === 0 ? (
            <EmptyState icon={ReceiptText} title="No invoices found" body="Create an invoice to track customer dues and download PDFs." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[840px] text-left text-xs">
                <thead className="bg-[#f8faf8] text-[10px] uppercase tracking-wider text-muted">
                  <tr><th className="px-4 py-3">Invoice #</th><th className="px-3 py-3">Customer</th><th className="px-3 py-3">Date / Due</th><th className="px-3 py-3">Total</th><th className="px-3 py-3">Paid</th><th className="px-3 py-3">Balance</th><th className="px-3 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr>
                </thead>
                <tbody>
                  {visibleInvoices.map((inv) => (
                    <tr key={inv.id} className="border-t border-[#edf2ef] hover:bg-[#fbfdfb]">
                      <td className="px-4 py-3.5 font-semibold text-ink">{inv.invoice_number}</td>
                      <td className="px-3 py-3.5">{inv.customer_name}</td>
                      <td className="px-3 py-3.5 text-muted"><p>{fmtDate(inv.invoice_date)}</p><p className="text-[10px]">Due {fmtDate(inv.due_date)}</p></td>
                      <td className="px-3 py-3.5 font-semibold">{money(inv.total_amount)}</td>
                      <td className="px-3 py-3.5 text-leaf">{money(inv.amount_paid)}</td>
                      <td className="px-3 py-3.5 font-bold text-ink">{money(inv.outstanding_balance)}</td>
                      <td className="px-3 py-3.5"><StatusBadge tone={statusTone[inv.status] || 'neutral'}>{inv.status}</StatusBadge></td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button onClick={() => setDetailInvoice(inv)} title="View invoice" className="rounded-lg p-1.5 text-muted hover:bg-canvas hover:text-navy"><Eye size={15} /></button>
                          <button onClick={() => handleDownloadPdf(inv)} title="Download PDF" className="rounded-lg p-1.5 text-muted hover:bg-canvas hover:text-forest"><Download size={15} /></button>
                          {Number(inv.outstanding_balance) > 0 && (
                            <>
                              <button onClick={() => { setFormError(''); setPayForm({ amount: String(inv.outstanding_balance), payment_date: todayISO(), payment_method: 'UPI', reference_number: '', notes: '' }); setPayModal(inv) }} className="rounded-lg px-2 py-1 text-[11px] font-semibold text-leaf hover:bg-[#eaf5ed]">Pay</button>
                              <button onClick={() => handleFollowUp(inv.id)} className="rounded-lg px-2 py-1 text-[11px] font-semibold text-amber-700 hover:bg-amber-50">Follow Up</button>
                            </>
                          )}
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

      {tab === 'reminders' && (
        <div className="panel space-y-4">
          <div>
            <h2 className="font-display text-base font-bold text-ink">Scheduled Payment Reminders & Customer Follow-Ups</h2>
            <p className="text-xs text-muted">Schedule: 3 days before due date, on due date, 3 days after, and 7 days after. Copy polite messages to send manually.</p>
          </div>
          {reminders.length === 0 ? (
            <EmptyState icon={BellRing} title="All invoices are paid!" body="No pending payment reminders right now." />
          ) : (
            <div className="space-y-3">
              {reminders.map((r) => (
                <div key={r.invoice_id} className="rounded-xl border border-[#e6ede9] p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-ink">{r.invoice_number} · {r.customer_name}</span>
                        <StatusBadge tone={statusTone[r.status] || 'neutral'}>{r.status}</StatusBadge>
                        <StatusBadge tone="navy">{r.reminder_stage.replace(/_/g, ' ')}</StatusBadge>
                      </div>
                      <p className="mt-1 text-muted">
                        Total: {money(r.total_amount)} · Paid: {money(r.amount_paid)} · Remaining: <b className="text-red-600">{money(r.remaining_balance)}</b> · Due: {fmtDate(r.due_date)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted">
                        Follow-up status: <b>{r.follow_up_status}</b>
                        {r.last_follow_up_date ? ` · Last: ${fmtDate(r.last_follow_up_date)}` : ''}
                        {r.next_follow_up_date ? ` · Next: ${fmtDate(r.next_follow_up_date)}` : ''}
                      </p>
                    </div>
                    <button onClick={() => handleFollowUp(r.invoice_id)} className="inline-flex items-center gap-1.5 rounded-xl bg-forest px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#194d45]">
                      <MessageSquare size={14} /> Follow Up
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'customers' && (
        <div className="panel space-y-4">
          <div className="relative max-w-md">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search customer name, phone, or address…" className="form-control !pl-9" />
          </div>
          {visibleCustomers.length === 0 ? (
            <EmptyState icon={Users} title="No customers found" body="Add regular customers to track purchase history and pending balances." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[660px] text-left text-xs">
                <thead className="bg-[#f8faf8] text-[10px] uppercase text-muted"><tr><th className="px-4 py-3">Name</th><th className="px-3 py-3">Phone</th><th className="px-3 py-3">Address</th><th className="px-3 py-3">Notes</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
                <tbody>
                  {visibleCustomers.map((c) => (
                    <tr key={c.id} className="border-t border-[#edf2ef] hover:bg-[#fbfdfb]">
                      <td className="px-4 py-3.5 font-semibold text-ink">{c.name}</td>
                      <td className="px-3 py-3.5 text-muted">{c.phone || '—'}</td>
                      <td className="px-3 py-3.5 text-muted">{c.address || '—'}</td>
                      <td className="px-3 py-3.5 text-muted">{c.notes || '—'}</td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex gap-1">
                          <button onClick={() => openCustomerDetail(c)} className="rounded-lg p-1.5 text-muted hover:bg-canvas hover:text-navy"><Eye size={15} /></button>
                          <button onClick={() => { setEditingCust(c); setCustForm({ name: c.name, phone: c.phone, email: c.email, address: c.address, notes: c.notes }); setFormError(''); setCustModalOpen(true) }} className="rounded-lg p-1.5 text-muted hover:bg-canvas hover:text-ink"><Edit3 size={15} /></button>
                          <button onClick={() => setDeleteCustTarget(c)} className="rounded-lg p-1.5 text-muted hover:bg-red-50 hover:text-red-600"><Trash2 size={15} /></button>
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

      {/* Create Invoice Modal */}
      <Modal open={invModalOpen} title="Create Customer Invoice" subtitle="Invoice number and totals are calculated automatically." onClose={() => setInvModalOpen(false)} maxWidth="max-w-2xl">
        <form onSubmit={handleCreateInvoice} className="space-y-4">
          <div className="grid gap-3.5 sm:grid-cols-3">
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Customer *</span><select className="form-control" value={invForm.customer_id} onChange={(e) => { const cid = e.target.value; const c = customers.find((x) => String(x.id) === cid); setInvForm({ ...invForm, customer_id: cid, customer_name: c ? c.name : 'Walk-in Customer' }) }}><option value="">Walk-in Customer</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Invoice Date *</span><input type="date" required className="form-control" value={invForm.invoice_date} onChange={(e) => setInvForm({ ...invForm, invoice_date: e.target.value })} /></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Due Date *</span><input type="date" required className="form-control" value={invForm.due_date} onChange={(e) => setInvForm({ ...invForm, due_date: e.target.value })} /></label>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between"><span className="text-xs font-bold text-ink">Invoice Items *</span><button type="button" onClick={() => { const p = products[0]; setInvForm((prev) => ({ ...prev, items: [...prev.items, { product_id: p ? String(p.id) : '', quantity: '1', unit_price: p ? String(p.selling_price) : '' }] })) }} className="text-xs font-semibold text-leaf hover:underline">+ Add Line</button></div>
            {invForm.items.map((line, idx) => (
              <div key={idx} className="grid items-end gap-2 rounded-xl border border-[#edf2ef] bg-[#fafcfa] p-3 sm:grid-cols-[1.8fr_0.8fr_0.9fr_auto]">
                <select required className="form-control" value={line.product_id} onChange={(e) => { const p = products.find((x) => String(x.id) === e.target.value); const next = [...invForm.items]; next[idx] = { ...next[idx], product_id: e.target.value, unit_price: p ? String(p.selling_price) : '' }; setInvForm({ ...invForm, items: next }) }}><option value="">Select product…</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name} ({money(p.selling_price)}/{p.unit})</option>)}</select>
                <input type="number" min="1" required className="form-control" value={line.quantity} onChange={(e) => { const next = [...invForm.items]; next[idx] = { ...next[idx], quantity: e.target.value }; setInvForm({ ...invForm, items: next }) }} />
                <input type="number" step="0.01" min="0" required className="form-control" value={line.unit_price} onChange={(e) => { const next = [...invForm.items]; next[idx] = { ...next[idx], unit_price: e.target.value }; setInvForm({ ...invForm, items: next }) }} />
                {invForm.items.length > 1 && <button type="button" onClick={() => setInvForm({ ...invForm, items: invForm.items.filter((_, i) => i !== idx) })} className="rounded-lg p-2 text-muted hover:bg-red-50 hover:text-red-600"><Trash2 size={15} /></button>}
              </div>
            ))}
          </div>
          <div className="grid gap-3.5 sm:grid-cols-3">
            <label className="block"><span className="mb-1 block text-xs font-semibold text-ink">Discount (₹)</span><input type="number" step="0.01" min="0" className="form-control" value={invForm.discount} onChange={(e) => setInvForm({ ...invForm, discount: e.target.value })} /></label>
            <label className="block"><span className="mb-1 block text-xs font-semibold text-ink">Tax Rate (%)</span><input type="number" step="0.1" min="0" max="100" className="form-control" value={invForm.tax_rate} onChange={(e) => setInvForm({ ...invForm, tax_rate: e.target.value })} /></label>
            <label className="block"><span className="mb-1 block text-xs font-semibold text-ink">Notes (Optional)</span><input className="form-control" value={invForm.notes} onChange={(e) => setInvForm({ ...invForm, notes: e.target.value })} /></label>
          </div>
          <div className="flex flex-wrap justify-between rounded-xl bg-[#eef6f1] p-3.5 text-xs"><span>Subtotal: <b>{money(invSubtotal)}</b></span><span>Tax: <b>{money(invTax)}</b></span><span className="text-forest">Invoice Total: <b>{money(invTotal)}</b></span></div>
          {formError && <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">{formError}</p>}
          <div className="flex justify-end gap-2.5"><button type="button" onClick={() => setInvModalOpen(false)} className="rounded-xl border border-[#dce6e0] px-4 py-2 text-xs font-semibold">Cancel</button><button disabled={savingInv} className="rounded-xl bg-forest px-5 py-2 text-xs font-semibold text-white">{savingInv ? 'Generating…' : 'Generate Invoice'}</button></div>
        </form>
      </Modal>

      {/* Record Payment Modal */}
      <Modal open={Boolean(payModal)} title={`Record Payment — ${payModal?.invoice_number || ''}`} subtitle={`Outstanding balance: ${money(payModal?.outstanding_balance)}. Overpayments are prevented.`} onClose={() => setPayModal(null)}>
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Amount Received (₹) *</span><input type="number" step="0.01" min="0.01" required className="form-control" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} /></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Payment Date *</span><input type="date" required className="form-control" value={payForm.payment_date} onChange={(e) => setPayForm({ ...payForm, payment_date: e.target.value })} /></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Method *</span><select className="form-control" value={payForm.payment_method} onChange={(e) => setPayForm({ ...payForm, payment_method: e.target.value })}>{PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}</select></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Reference # (Optional)</span><input className="form-control" value={payForm.reference_number} onChange={(e) => setPayForm({ ...payForm, reference_number: e.target.value })} /></label>
          </div>
          {formError && <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">{formError}</p>}
          <div className="flex justify-end gap-2.5"><button type="button" onClick={() => setPayModal(null)} className="rounded-xl border border-[#dce6e0] px-4 py-2 text-xs font-semibold">Cancel</button><button disabled={savingPay} className="rounded-xl bg-forest px-5 py-2 text-xs font-semibold text-white">{savingPay ? 'Recording…' : 'Save Payment'}</button></div>
        </form>
      </Modal>

      {/* Follow-Up Modal */}
      <Modal open={Boolean(followUpModal)} title="Customer Payment Follow-Up" subtitle="Copy this polite reminder message and send it via WhatsApp, SMS, or email (messages are not sent automatically)." onClose={() => setFollowUpModal(null)}>
        {followUpModal && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap gap-3 rounded-xl bg-[#f7faf8] p-3">
              <span>Status: <b>{followUpModal.follow_up_status}</b></span>
              <span>Stage: <b>{followUpModal.reminder_stage?.replace(/_/g, ' ')}</b></span>
              {followUpModal.next_follow_up_date && <span>Next Follow-Up: <b>{fmtDate(followUpModal.next_follow_up_date)}</b></span>}
            </div>
            <textarea readOnly rows={4} className="form-control bg-[#f8faf8]" value={followUpModal.message} />
            <div className="flex justify-end">
              <button onClick={() => { navigator.clipboard?.writeText(followUpModal.message); setToast({ type: 'success', message: 'Reminder copied to clipboard.' }) }} className="inline-flex items-center gap-1.5 rounded-xl bg-forest px-4 py-2 text-xs font-semibold text-white">
                <Copy size={14} /> Copy Message
              </button>
            </div>
            {followUpHistory.length > 0 && (
              <div>
                <p className="mb-1.5 font-bold text-ink">Follow-Up History</p>
                {followUpHistory.map((h) => (
                  <div key={h.id} className="flex justify-between border-t border-[#edf2ef] py-1.5 text-[11px]">
                    <span>{h.reminder_stage.replace(/_/g, ' ')} · {h.follow_up_status}</span>
                    <span className="text-muted">{fmtDate(h.followed_up_at)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal open={Boolean(detailInvoice)} title={`Invoice ${detailInvoice?.invoice_number || ''}`} subtitle={`${detailInvoice?.customer_name} · Due ${fmtDate(detailInvoice?.due_date)}`} onClose={() => setDetailInvoice(null)}>
        {detailInvoice && (
          <div className="space-y-4 text-xs">
            <table className="w-full text-left"><thead className="bg-[#f8faf8] text-[10px] uppercase text-muted"><tr><th className="px-3 py-2">Item</th><th className="px-3 py-2">Qty</th><th className="px-3 py-2 text-right">Total</th></tr></thead><tbody>{detailInvoice.items.map((it) => <tr key={it.id} className="border-t border-[#edf2ef]"><td className="px-3 py-2">{it.product_name}</td><td className="px-3 py-2">{it.quantity} {it.unit}</td><td className="px-3 py-2 text-right font-semibold">{money(it.line_total)}</td></tr>)}</tbody></table>
            <div className="rounded-xl bg-[#f7faf8] p-3 space-y-1"><div className="flex justify-between"><span>Total</span><b>{money(detailInvoice.total_amount)}</b></div><div className="flex justify-between text-leaf"><span>Paid</span><b>{money(detailInvoice.amount_paid)}</b></div><div className="flex justify-between font-bold text-ink"><span>Balance</span><span>{money(detailInvoice.outstanding_balance)}</span></div></div>
          </div>
        )}
      </Modal>

      <Modal open={custModalOpen} title={editingCust ? 'Edit Customer' : 'Add Customer'} onClose={() => setCustModalOpen(false)}>
        <form onSubmit={handleSaveCustomer} className="space-y-4">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Customer Name *</span><input required className="form-control" value={custForm.name} onChange={(e) => setCustForm({ ...custForm, name: e.target.value })} /></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Phone (Optional)</span><input className="form-control" value={custForm.phone} onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })} /></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Email (Optional)</span><input type="email" className="form-control" value={custForm.email} onChange={(e) => setCustForm({ ...custForm, email: e.target.value })} /></label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Address (Optional)</span><input className="form-control" value={custForm.address} onChange={(e) => setCustForm({ ...custForm, address: e.target.value })} /></label>
            <div className="sm:col-span-2"><label className="block"><span className="mb-1.5 block text-xs font-semibold text-ink">Notes (Optional)</span><input className="form-control" value={custForm.notes} onChange={(e) => setCustForm({ ...custForm, notes: e.target.value })} /></label></div>
          </div>
          {formError && <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">{formError}</p>}
          <div className="flex justify-end gap-2.5"><button type="button" onClick={() => setCustModalOpen(false)} className="rounded-xl border border-[#dce6e0] px-4 py-2 text-xs font-semibold">Cancel</button><button disabled={savingCust} className="rounded-xl bg-forest px-5 py-2 text-xs font-semibold text-white">{savingCust ? 'Saving…' : 'Save Customer'}</button></div>
        </form>
      </Modal>

      <Modal open={Boolean(custDetail)} title={custDetail?.customer?.name || 'Customer Account'} subtitle={`${custDetail?.customer?.phone || 'No phone'} · ${custDetail?.customer?.address || ''}`} onClose={() => setCustDetail(null)}>
        {custDetail && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#f7faf8] p-3.5"><div><p className="text-muted">Total Purchases</p><p className="font-bold text-leaf">{money(custDetail.total_spent)}</p></div><div><p className="text-muted">Outstanding Balance</p><p className="font-bold text-red-600">{money(custDetail.outstanding_balance)}</p></div></div>
            <div><p className="mb-1.5 font-bold text-ink">Invoices ({custDetail.invoices.length})</p>{custDetail.invoices.length ? custDetail.invoices.map((i) => <div key={i.id} className="flex justify-between border-t border-[#edf2ef] py-2"><span>{i.invoice_number} ({i.status})</span><span>Total {money(i.total_amount)} · Due <b>{money(i.outstanding_balance)}</b></span></div>) : <p className="text-muted">No invoices.</p>}</div>
          </div>
        )}
      </Modal>

      <ConfirmDialog open={Boolean(deleteCustTarget)} title="Delete Customer?" message={`Remove "${deleteCustTarget?.name}" from your customer directory?`} confirmLabel="Delete" busy={deletingCust} onCancel={() => setDeleteCustTarget(null)} onConfirm={handleDeleteCustomer} />
    </div>
  )
}
