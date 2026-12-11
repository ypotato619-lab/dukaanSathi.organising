import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { KeyRound, LogOut, Save, Sliders, Store, UserCheck } from 'lucide-react'
import api, { getErrorMessage } from '../services/api'
import { useAuth } from '../context/AuthContext'
import { PageHeader, ToastBanner } from '../components/UI'

export default function SettingsPage() {
  const { user, updateUserSession, logout } = useAuth()
  const navigate = useNavigate()
  const [toast, setToast] = useState(null)

  const [profile, setProfile] = useState({
    owner_name: user?.owner_name || '',
    email: user?.email || '',
    phone: user?.phone || '',
  })
  const [shop, setShop] = useState({
    name: user?.shop?.name || '',
    category: user?.shop?.category || 'Grocery & Kirana',
    address: user?.shop?.address || '',
    city: user?.shop?.city || '',
    phone: user?.shop?.phone || '',
    description: user?.shop?.description || '',
    logo_url: user?.shop?.logo_url || '',
  })
  const [prefs, setPrefs] = useState({
    currency: user?.shop?.currency || 'INR',
    default_min_stock: String(user?.shop?.default_min_stock ?? 5),
    desired_margin_pct: String(user?.shop?.desired_margin_pct ?? 20),
    min_margin_pct: String(user?.shop?.min_margin_pct ?? 8),
    default_safety_stock: String(user?.shop?.default_safety_stock ?? 5),
    default_lead_time_days: String(user?.shop?.default_lead_time_days ?? 3),
    expiry_alert_days: String(user?.shop?.expiry_alert_days ?? 7),
  })
  const [pwd, setPwd] = useState({ current_password: '', new_password: '' })
  const [busy, setBusy] = useState('')

  const saveProfile = async (e) => {
    e.preventDefault()
    setBusy('profile')
    try {
      const { data } = await api.put('/api/settings/profile', profile)
      updateUserSession(data)
      setToast({ type: 'success', message: 'Owner profile saved.' })
    } catch (err) {
      setToast({ type: 'error', message: getErrorMessage(err) })
    } finally {
      setBusy('')
    }
  }

  const saveShop = async (e) => {
    e.preventDefault()
    setBusy('shop')
    try {
      const { data } = await api.put('/api/settings/shop', shop)
      updateUserSession(data)
      setToast({ type: 'success', message: 'Shop profile updated.' })
    } catch (err) {
      setToast({ type: 'error', message: getErrorMessage(err) })
    } finally {
      setBusy('')
    }
  }

  const savePrefs = async (e) => {
    e.preventDefault()
    setBusy('prefs')
    try {
      const { data } = await api.put('/api/settings/preferences', {
        currency: prefs.currency,
        default_min_stock: Number(prefs.default_min_stock),
        desired_margin_pct: Number(prefs.desired_margin_pct),
        min_margin_pct: Number(prefs.min_margin_pct),
        default_safety_stock: Number(prefs.default_safety_stock),
        default_lead_time_days: Number(prefs.default_lead_time_days),
        expiry_alert_days: Number(prefs.expiry_alert_days),
      })
      updateUserSession(data)
      setToast({ type: 'success', message: 'Business preferences saved.' })
    } catch (err) {
      setToast({ type: 'error', message: getErrorMessage(err) })
    } finally {
      setBusy('')
    }
  }

  const changePassword = async (e) => {
    e.preventDefault()
    setBusy('pwd')
    try {
      await api.put('/api/settings/password', pwd)
      setPwd({ current_password: '', new_password: '' })
      setToast({ type: 'success', message: 'Password updated successfully.' })
    } catch (err) {
      setToast({ type: 'error', message: getErrorMessage(err) })
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        badge="SETTINGS & SHOP PROFILE"
        title="Shop Configuration & Account"
        subtitle="Manage owner details, shop profile, stock/margin thresholds, and account security."
        actions={
          <button
            onClick={() => {
              logout()
              navigate('/login')
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
          >
            <LogOut size={14} /> Sign Out
          </button>
        }
      />

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />

      <div className="grid gap-5 lg:grid-cols-2">
        <form onSubmit={saveProfile} className="panel space-y-4">
          <div className="flex items-center gap-2 border-b border-[#edf2ef] pb-3">
            <UserCheck size={17} className="text-leaf" />
            <h2 className="font-display text-base font-bold text-ink">Owner Profile</h2>
          </div>
          <div className="space-y-3">
            <label className="block"><span className="mb-1 block text-xs font-semibold">Owner Name *</span><input required className="form-control" value={profile.owner_name} onChange={(e) => setProfile({ ...profile, owner_name: e.target.value })} /></label>
            <label className="block"><span className="mb-1 block text-xs font-semibold">Email Address *</span><input type="email" required className="form-control" value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} /></label>
            <label className="block"><span className="mb-1 block text-xs font-semibold">Phone Number (Optional)</span><input className="form-control" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} /></label>
          </div>
          <button disabled={busy === 'profile'} className="inline-flex items-center gap-1.5 rounded-xl bg-forest px-4 py-2 text-xs font-semibold text-white">
            <Save size={14} /> {busy === 'profile' ? 'Saving…' : 'Save Owner Profile'}
          </button>
        </form>

        <form onSubmit={saveShop} className="panel space-y-4">
          <div className="flex items-center gap-2 border-b border-[#edf2ef] pb-3">
            <Store size={17} className="text-navy" />
            <h2 className="font-display text-base font-bold text-ink">Shop Profile</h2>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block"><span className="mb-1 block text-xs font-semibold">Shop Name *</span><input required className="form-control" value={shop.name} onChange={(e) => setShop({ ...shop, name: e.target.value })} /></label>
            <label className="block"><span className="mb-1 block text-xs font-semibold">Category *</span><input required className="form-control" value={shop.category} onChange={(e) => setShop({ ...shop, category: e.target.value })} /></label>
            <label className="block"><span className="mb-1 block text-xs font-semibold">City</span><input className="form-control" value={shop.city} onChange={(e) => setShop({ ...shop, city: e.target.value })} /></label>
            <label className="block"><span className="mb-1 block text-xs font-semibold">Contact Number</span><input className="form-control" value={shop.phone} onChange={(e) => setShop({ ...shop, phone: e.target.value })} /></label>
            <label className="block sm:col-span-2"><span className="mb-1 block text-xs font-semibold">Address</span><input className="form-control" value={shop.address} onChange={(e) => setShop({ ...shop, address: e.target.value })} /></label>
            <label className="block sm:col-span-2"><span className="mb-1 block text-xs font-semibold">Business Description (Optional)</span><input className="form-control" value={shop.description} onChange={(e) => setShop({ ...shop, description: e.target.value })} /></label>
          </div>
          <button disabled={busy === 'shop'} className="inline-flex items-center gap-1.5 rounded-xl bg-forest px-4 py-2 text-xs font-semibold text-white">
            <Save size={14} /> {busy === 'shop' ? 'Saving…' : 'Save Shop Profile'}
          </button>
        </form>

        <form onSubmit={savePrefs} className="panel space-y-4">
          <div className="flex items-center gap-2 border-b border-[#edf2ef] pb-3">
            <Sliders size={17} className="text-leaf" />
            <h2 className="font-display text-base font-bold text-ink">Business & Alert Preferences</h2>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block"><span className="mb-1 block text-xs font-semibold">Currency</span><select className="form-control" value={prefs.currency} onChange={(e) => setPrefs({ ...prefs, currency: e.target.value })}><option value="INR">INR (₹)</option><option value="USD">USD ($)</option></select></label>
            <label className="block"><span className="mb-1 block text-xs font-semibold">Default Min Stock</span><input type="number" min="0" className="form-control" value={prefs.default_min_stock} onChange={(e) => setPrefs({ ...prefs, default_min_stock: e.target.value })} /></label>
            <label className="block"><span className="mb-1 block text-xs font-semibold">Desired Profit Margin (%)</span><input type="number" step="0.5" min="0" className="form-control" value={prefs.desired_margin_pct} onChange={(e) => setPrefs({ ...prefs, desired_margin_pct: e.target.value })} /></label>
            <label className="block"><span className="mb-1 block text-xs font-semibold">Minimum Acceptable Margin (%)</span><input type="number" step="0.5" min="0" className="form-control" value={prefs.min_margin_pct} onChange={(e) => setPrefs({ ...prefs, min_margin_pct: e.target.value })} /></label>
            <label className="block"><span className="mb-1 block text-xs font-semibold">Default Safety Stock</span><input type="number" min="0" className="form-control" value={prefs.default_safety_stock} onChange={(e) => setPrefs({ ...prefs, default_safety_stock: e.target.value })} /></label>
            <label className="block"><span className="mb-1 block text-xs font-semibold">Supplier Lead Time (Days)</span><input type="number" min="0" className="form-control" value={prefs.default_lead_time_days} onChange={(e) => setPrefs({ ...prefs, default_lead_time_days: e.target.value })} /></label>
            <label className="block sm:col-span-2"><span className="mb-1 block text-xs font-semibold">Expiry Alert Window (Days)</span><input type="number" min="1" className="form-control" value={prefs.expiry_alert_days} onChange={(e) => setPrefs({ ...prefs, expiry_alert_days: e.target.value })} /></label>
          </div>
          <button disabled={busy === 'prefs'} className="inline-flex items-center gap-1.5 rounded-xl bg-forest px-4 py-2 text-xs font-semibold text-white">
            <Save size={14} /> {busy === 'prefs' ? 'Saving…' : 'Save Preferences'}
          </button>
        </form>

        <form onSubmit={changePassword} className="panel space-y-4">
          <div className="flex items-center gap-2 border-b border-[#edf2ef] pb-3">
            <KeyRound size={17} className="text-navy" />
            <h2 className="font-display text-base font-bold text-ink">Change Password</h2>
          </div>
          <div className="space-y-3">
            <label className="block"><span className="mb-1 block text-xs font-semibold">Current Password *</span><input type="password" required className="form-control" value={pwd.current_password} onChange={(e) => setPwd({ ...pwd, current_password: e.target.value })} /></label>
            <label className="block"><span className="mb-1 block text-xs font-semibold">New Password (8+ characters) *</span><input type="password" required minLength={8} className="form-control" value={pwd.new_password} onChange={(e) => setPwd({ ...pwd, new_password: e.target.value })} /></label>
          </div>
          <button disabled={busy === 'pwd'} className="inline-flex items-center gap-1.5 rounded-xl bg-navy px-4 py-2 text-xs font-semibold text-white">
            <KeyRound size={14} /> {busy === 'pwd' ? 'Updating…' : 'Update Password'}
          </button>
        </form>
      </div>
    </div>
  )
}
