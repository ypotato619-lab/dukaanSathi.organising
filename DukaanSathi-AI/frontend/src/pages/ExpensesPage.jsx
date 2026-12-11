import { useEffect, useState } from 'react'
import { CreditCard, Edit3, Plus, Search, Trash2, Wallet } from 'lucide-react'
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

const PAYMENT_METHODS = ['UPI', 'Cash', 'Card', 'Bank transfer', 'Other']

const emptyExpense = {
  category: 'Electricity',
  customCategory: '',
  description: '',
  amount: '',
  expense_date: todayISO(),
  payment_method: 'UPI',
  notes: '',
  is_paid: true,
  due_date: '',
}

export default function ExpensesPage() {
  const [expenses, setExpenses] = useState([])
  const [categories, setCategories] = useState([])
  const [categoryFilter, setCategoryFilter] = useState('All')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [toast, setToast] = useState(null)

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(emptyExpense)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const loadAll = async () => {
    setLoading(true)
    setError('')
    try {
      const [eRes, cRes] = await Promise.all([
        api.get('/api/expenses', { params: { category: categoryFilter } }),
        api.get('/api/expenses/categories'),
      ])
      setExpenses(eRes.data)
      setCategories(cRes.data.categories || [])
    } catch (e) {
      setError(getErrorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [categoryFilter])

  const openCreate = () => {
    setEditing(null)
    setForm(emptyExpense)
    setFormError('')
    setModalOpen(true)
  }

  const openEdit = (exp) => {
    setEditing(exp)
    setForm({
      category: categories.includes(exp.category) ? exp.category : 'Custom',
      customCategory: categories.includes(exp.category) ? '' : exp.category,
      description: exp.description,
      amount: String(exp.amount),
      expense_date: exp.expense_date,
      payment_method: exp.payment_method,
      notes: exp.notes || '',
      is_paid: exp.is_paid,
      due_date: exp.due_date || '',
    })
    setFormError('')
    setModalOpen(true)
  }

  const handleSave = async (e) => {
    e.preventDefault()
    setFormError('')
    const amt = Number(form.amount)
    if (!amt || amt <= 0) {
      setFormError('Expense amount must be greater than zero.')
      return
    }
    const finalCat = form.category === 'Custom' ? form.customCategory.trim() : form.category
    if (finalCat.length < 2) {
      setFormError('Please provide a valid category name.')
      return
    }
    setSaving(true)
    try {
      const payload = {
        category: finalCat,
        description: form.description.trim(),
        amount: amt,
        expense_date: form.expense_date,
        payment_method: form.payment_method,
        notes: form.notes.trim(),
        is_paid: form.is_paid,
        due_date: !form.is_paid && form.due_date ? form.due_date : null,
      }
      if (editing) {
        await api.put(`/api/expenses/${editing.id}`, payload)
        setToast({ type: 'success', message: 'Expense updated.' })
      } else {
        await api.post('/api/expenses', payload)
        setToast({ type: 'success', message: 'Expense recorded.' })
      }
      setModalOpen(false)
      loadAll()
    } catch (err) {
      setFormError(getErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await api.delete(`/api/expenses/${deleteTarget.id}`)
      setToast({ type: 'success', message: 'Expense deleted.' })
      setDeleteTarget(null)
      loadAll()
    } catch (err) {
      setToast({ type: 'error', message: getErrorMessage(err) })
    } finally {
      setDeleting(false)
    }
  }

  const visible = expenses.filter((e) => {
    if (!search.trim()) return true
    const q = search.trim().toLowerCase()
    return e.description.toLowerCase().includes(q) || e.category.toLowerCase().includes(q) || e.notes.toLowerCase().includes(q)
  })

  const thisMonthPrefix = todayISO().slice(0, 7)
  const monthlyTotal = visible.filter((e) => e.expense_date.startsWith(thisMonthPrefix) && e.is_paid && !e.is_cogs_excluded).reduce((a, b) => a + Number(b.amount), 0)
  const allPaidTotal = visible.filter((e) => e.is_paid && !e.is_cogs_excluded).reduce((a, b) => a + Number(b.amount), 0)
  const upcomingBills = visible.filter((e) => !e.is_paid).reduce((a, b) => a + Number(b.amount), 0)

  const byCat = Object.entries(
    visible.reduce((acc, e) => {
      if (!e.is_cogs_excluded) acc[e.category] = (acc[e.category] || 0) + Number(e.amount)
      return acc
    }, {}),
  ).map(([category, total]) => ({ category, total: Math.round(total) }))

  return (
    <div className="space-y-6">
      <PageHeader
        badge="EXPENSE MANAGEMENT"
        title="Shop Operating Expenses"
        subtitle="Track rent, utilities, staff salaries, freight, and upcoming bills without double-counting inventory COGS."
        actions={
          <button onClick={openCreate} className="inline-flex items-center gap-1.5 rounded-xl bg-forest px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#194d45]">
            <Plus size={15} /> Add Expense
          </button>
        }
      />

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      <ErrorBanner message={error} onRetry={loadAll} />

      {loading ? (
        <LoadingCards count={3} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard label="This Month's Expenses" value={money(monthlyTotal)} sub="Paid operating costs this month" icon={CreditCard} tone="red" />
          <StatCard label="Total Operating Expenses" value={money(allPaidTotal)} sub="Excludes COGS-linked duplicates" icon={Wallet} tone="navy" />
          <StatCard label="Upcoming Unpaid Bills" value={money(upcomingBills)} sub={`${visible.filter((e) => !e.is_paid).length} scheduled bill(s)`} icon={CreditCard} tone="amber" />
        </div>
      )}

      {byCat.length > 0 && (
        <div className="panel">
          <h2 className="font-display text-base font-bold text-ink">Expenses by Category</h2>
          <div className="mt-4 h-[210px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byCat} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf2ef" />
                <XAxis dataKey="category" tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#6E7E75' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ border: '1px solid #dce6e0', borderRadius: 12, fontSize: 12 }} />
                <Bar dataKey="total" name="Amount (₹)" fill="#0F2438" radius={[6, 6, 0, 0]} maxBarSize={38} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div className="panel space-y-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search expenses…" className="form-control !pl-9" />
          </div>
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="form-control !w-auto min-w-[160px]">
            <option value="All">All Categories</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>

        {visible.length === 0 ? (
          <EmptyState icon={CreditCard} title="No expenses recorded" body="Add shop operating expenses like electricity, rent, or packaging." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-xs">
              <thead className="bg-[#f8faf8] text-[10px] uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-3 py-3">Category</th>
                  <th className="px-3 py-3">Description</th>
                  <th className="px-3 py-3">Method</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Amount</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((exp) => (
                  <tr key={exp.id} className="border-t border-[#edf2ef] hover:bg-[#fbfdfb]">
                    <td className="px-4 py-3 text-muted">{fmtDate(exp.expense_date)}</td>
                    <td className="px-3 py-3 font-semibold text-navy">{exp.category}</td>
                    <td className="px-3 py-3">
                      <p className="font-medium text-ink">{exp.description}</p>
                      {exp.notes && <p className="text-[11px] text-muted">{exp.notes}</p>}
                    </td>
                    <td className="px-3 py-3 text-muted">{exp.payment_method}</td>
                    <td className="px-3 py-3">
                      <StatusBadge tone={exp.is_paid ? 'green' : 'amber'}>
                        {exp.is_paid ? 'Paid' : `Due ${fmtDate(exp.due_date)}`}
                      </StatusBadge>
                    </td>
                    <td className="px-3 py-3 font-bold text-ink">{money(exp.amount)}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1">
                        <button onClick={() => openEdit(exp)} className="rounded-lg p-1.5 text-muted hover:bg-canvas hover:text-ink"><Edit3 size={15} /></button>
                        <button onClick={() => setDeleteTarget(exp)} className="rounded-lg p-1.5 text-muted hover:bg-red-50 hover:text-red-600"><Trash2 size={15} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={modalOpen} title={editing ? 'Edit Expense' : 'Record Expense'} subtitle="Supplier stock purchases recorded in Inventory are already tracked in COGS." onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-ink">Category *</span>
              <select className="form-control" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                <option value="Custom">+ Custom Category</option>
              </select>
            </label>
            {form.category === 'Custom' && (
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-ink">Custom Category Name *</span>
                <input required className="form-control" placeholder="e.g. Internet & Wi-Fi" value={form.customCategory} onChange={(e) => setForm({ ...form, customCategory: e.target.value })} />
              </label>
            )}
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-ink">Amount (₹) *</span>
              <input type="number" step="0.01" min="0.01" required className="form-control" placeholder="2500" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-ink">Date *</span>
              <input type="date" required className="form-control" value={form.expense_date} onChange={(e) => setForm({ ...form, expense_date: e.target.value })} />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-ink">Payment Method *</span>
              <select className="form-control" value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value })}>
                {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </label>
            <div className="sm:col-span-2">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-ink">Description *</span>
                <input required className="form-control" placeholder="e.g. Monthly electricity bill" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </label>
            </div>
            <div className="flex items-center gap-2 sm:col-span-2">
              <input id="is_paid" type="checkbox" checked={form.is_paid} onChange={(e) => setForm({ ...form, is_paid: e.target.checked })} />
              <label htmlFor="is_paid" className="text-xs font-medium text-ink">Already paid (uncheck to track as an upcoming bill)</label>
            </div>
            {!form.is_paid && (
              <label className="block sm:col-span-2">
                <span className="mb-1.5 block text-xs font-semibold text-ink">Due Date *</span>
                <input type="date" required className="form-control" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} />
              </label>
            )}
            <div className="sm:col-span-2">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-ink">Notes (Optional)</span>
                <input className="form-control" placeholder="Optional reference" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              </label>
            </div>
          </div>
          {formError && <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">{formError}</p>}
          <div className="flex justify-end gap-2.5">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-xl border border-[#dce6e0] px-4 py-2 text-xs font-semibold text-ink hover:bg-canvas">Cancel</button>
            <button disabled={saving} className="rounded-xl bg-forest px-5 py-2 text-xs font-semibold text-white hover:bg-[#194d45] disabled:opacity-60">
              {saving ? 'Saving…' : 'Save Expense'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Expense?"
        message={`Remove "${deleteTarget?.description}" (${money(deleteTarget?.amount)}) from expense history?`}
        confirmLabel="Delete"
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </div>
  )
}
