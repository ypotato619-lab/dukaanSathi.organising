import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity,
  BarChart3,
  Bell,
  Bot,
  Check,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ReceiptText,
  Scale,
  Search,
  Settings,
  ShoppingBag,
  Store,
  Wallet,
  X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import api from '../services/api'
import ProductAssistantWidget from '../components/ProductAssistantWidget'

const navItems = [
  { label: 'Overview', to: '/', icon: LayoutDashboard },
  { label: 'Inventory', to: '/inventory', icon: Package },
  { label: 'Sales', to: '/sales', icon: ShoppingBag },
  { label: 'Expenses', to: '/expenses', icon: CreditCard },
  { label: 'Cash Flow', to: '/cash-flow', icon: Wallet },
  { label: 'Invoices & Payments', to: '/invoices', icon: ReceiptText },
  { label: 'Price Comparison', to: '/price-comparison', icon: Scale },
  { label: 'Expiry Monitor', to: '/expiry-monitor', icon: Activity },
  { label: 'Product Assistant', to: '/product-assistant', icon: Bot },
  { label: 'Reports', to: '/reports', icon: BarChart3 },
  { label: 'Settings', to: '/settings', icon: Settings },
]

export default function DashboardLayout() {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [searchOpen, setSearchOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const [invAlerts, setInvAlerts] = useState([])
  const [expiryUpcoming, setExpiryUpcoming] = useState([])
  const [invoiceReminders, setInvoiceReminders] = useState([])
  const searchRef = useRef(null)

  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const activeNav = navItems.find((item) => (item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to))) || navItems[0]
  const initials = (user?.owner_name || 'Shop Owner')
    .split(' ')
    .map((x) => x[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const loadNotifications = () => {
    Promise.all([api.get('/api/inventory/alerts'), api.get('/api/expiry/upcoming'), api.get('/api/invoices/payment-reminders')])
      .then(([iRes, eRes, rRes]) => {
        setInvAlerts(iRes.data.notifications || [])
        setExpiryUpcoming(eRes.data.upcoming || [])
        setInvoiceReminders(rRes.data.reminders || [])
      })
      .catch(() => {})
  }

  useEffect(() => {
    loadNotifications()
  }, [location.pathname])

  useEffect(() => {
    const q = searchQuery.trim()
    if (!q) {
      setSearchResults([])
      return
    }
    const timer = setTimeout(() => {
      api
        .get('/api/products', { params: { search: q } })
        .then(({ data }) => setSearchResults(data.slice(0, 6)))
        .catch(() => setSearchResults([]))
    }, 200)
    return () => clearTimeout(timer)
  }, [searchQuery])

  const unreadInvCount = invAlerts.filter((a) => !a.is_read).length
  const totalAlertBadges = unreadInvCount + expiryUpcoming.length + invoiceReminders.length

  const matchingModules = searchQuery.trim()
    ? navItems.filter((n) => n.label.toLowerCase().includes(searchQuery.trim().toLowerCase()))
    : []

  const sidebar = (
    <aside className={`sidebar ${collapsed ? 'sidebar-collapsed' : ''} ${mobileOpen ? 'sidebar-mobile-open' : ''}`}>
      <div className="flex h-[72px] items-center gap-3 border-b border-white/10 px-4">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-lime text-forest shadow-sm">
          <Store size={20} />
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <p className="font-display text-[15px] font-bold tracking-tight text-white">
              DukaanSathi <span className="text-lime">AI</span>
            </p>
            <p className="truncate text-[10px] uppercase tracking-[0.16em] text-white/50">Smart Business Suite</p>
          </div>
        )}
        <button className="ml-auto text-white/60 md:hidden" onClick={() => setMobileOpen(false)} aria-label="Close menu">
          <X size={19} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4">
        <p className={`mb-2.5 px-3 text-[10px] font-bold uppercase tracking-[0.17em] text-white/40 ${collapsed ? 'text-center' : ''}`}>
          {collapsed ? '•••' : 'Workspace'}
        </p>
        <nav className="space-y-1">
          {navItems.map(({ label, to, icon: Icon }) => (
            <div key={label} className="relative">
              <NavLink
                to={to}
                end={to === '/'}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) => `nav-link ${isActive ? 'nav-link-active' : ''}`}
                title={collapsed ? label : undefined}
              >
                <Icon size={17} className="shrink-0" />
                {!collapsed && <span className="truncate">{label}</span>}
              </NavLink>
            </div>
          ))}
        </nav>
      </div>

      <div className="border-t border-white/10 p-3">
        {!collapsed ? (
          <div className="mb-2.5 rounded-xl border border-white/10 bg-white/[0.06] p-3">
            <div className="mb-1 flex items-center gap-2 text-lime">
              <Bot size={15} />
              <span className="text-xs font-semibold text-white">Product Assistant</span>
            </div>
            <p className="mb-2 text-[11px] leading-relaxed text-white/60">Check stock, demand, and restocking from your live data.</p>
            <button onClick={() => navigate('/product-assistant')} className="text-[11px] font-bold text-lime hover:underline">
              Open Assistant →
            </button>
          </div>
        ) : null}
        <button
          onClick={() => setCollapsed(!collapsed)}
          aria-label="Collapse sidebar"
          className="hidden w-full items-center justify-center gap-2 rounded-lg py-2 text-xs text-white/60 hover:bg-white/10 hover:text-white md:flex"
        >
          {collapsed ? <ChevronRight size={16} /> : <><ChevronLeft size={16} /> Collapse sidebar</>}
        </button>
      </div>
    </aside>
  )

  return (
    <div className="min-h-screen bg-canvas">
      <div className="fixed inset-y-0 left-0 z-40 hidden md:block">
        <div className={`h-full transition-all duration-200 ${collapsed ? 'w-[74px]' : 'w-[254px]'}`}>{sidebar}</div>
      </div>

      {mobileOpen && (
        <>
          <button className="fixed inset-0 z-30 bg-navy/50 md:hidden" onClick={() => setMobileOpen(false)} aria-label="Close navigation" />
          <div className="fixed inset-y-0 left-0 z-40 w-[270px] md:hidden">{sidebar}</div>
        </>
      )}

      <div className={`min-h-screen transition-[padding] duration-200 ${collapsed ? 'md:pl-[74px]' : 'md:pl-[254px]'}`}>
        <header className="sticky top-0 z-20 flex h-[72px] items-center justify-between gap-2 border-b border-[#e5ede8] bg-white/95 px-3 backdrop-blur-xl sm:gap-3 sm:px-7">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
            <button onClick={() => setMobileOpen(true)} className="shrink-0 rounded-lg p-2 text-ink hover:bg-canvas md:hidden" aria-label="Open menu">
              <Menu size={20} />
            </button>
            <div className="hidden min-w-0 items-center gap-2 text-xs text-muted sm:flex">
              <span className="truncate font-medium text-navy">{user?.shop?.name || 'My Shop'}</span>
              <span className="shrink-0 text-[#c4cec8]">/</span>
              <span className="shrink-0 font-semibold text-ink">{activeNav.label}</span>
            </div>
            <div className="flex min-w-0 items-center gap-1.5 rounded-lg bg-canvas px-2.5 py-1.5 text-xs font-medium text-navy sm:hidden">
              <Store size={14} className="shrink-0 text-leaf" />
              <span className="max-w-[110px] truncate">{user?.shop?.name}</span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            <div className="relative hidden lg:block">
              <div className="flex items-center gap-2 rounded-xl border border-[#dce6e0] bg-[#f9fbf9] px-3 py-1.5 text-xs focus-within:border-leaf focus-within:bg-white">
                <Search size={14} className="text-muted" />
                <input
                  ref={searchRef}
                  type="search"
                  value={searchQuery}
                  onFocus={() => setSearchOpen(true)}
                  onBlur={() => setTimeout(() => setSearchOpen(false), 180)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value)
                    setSearchOpen(true)
                  }}
                  placeholder="Search products or pages…"
                  className="w-44 bg-transparent text-xs text-ink outline-none placeholder:text-muted lg:w-60"
                />
                <kbd className="rounded border border-[#dce6e0] bg-white px-1.5 py-0.5 text-[10px] text-muted">⌘K</kbd>
              </div>
              {searchOpen && (searchResults.length > 0 || matchingModules.length > 0) && (
                <div className="absolute right-0 top-11 z-40 w-80 rounded-xl border border-[#dce6e0] bg-white p-2 shadow-xl">
                  {matchingModules.length > 0 && (
                    <div className="mb-1">
                      <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-muted">Pages</p>
                      {matchingModules.map((m) => (
                        <button
                          key={m.to}
                          onMouseDown={() => {
                            navigate(m.to)
                            setSearchQuery('')
                            setSearchOpen(false)
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-ink hover:bg-canvas"
                        >
                          <m.icon size={14} className="text-leaf" />
                          <span>{m.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {searchResults.length > 0 && (
                    <div>
                      <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-muted">Products</p>
                      {searchResults.map((p) => (
                        <button
                          key={p.id}
                          onMouseDown={() => {
                            navigate(`/inventory?search=${encodeURIComponent(p.name)}`)
                            setSearchQuery('')
                            setSearchOpen(false)
                          }}
                          className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-canvas"
                        >
                          <span className="font-medium text-ink">{p.name}</span>
                          <span className="text-[11px] text-muted">{p.quantity} {p.unit}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Interactive Notifications Popover */}
            <div className="relative">
              <button
                onClick={() => setNotifOpen(!notifOpen)}
                className="relative rounded-lg p-2 text-muted transition hover:bg-canvas hover:text-ink"
                aria-label="Notifications"
              >
                <Bell size={19} />
                {totalAlertBadges > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-[16px] place-items-center rounded-full bg-red-600 px-1 text-[9px] font-bold text-white">
                    {totalAlertBadges > 9 ? '9+' : totalAlertBadges}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 top-11 z-40 max-h-[75vh] w-80 overflow-y-auto rounded-2xl border border-[#dce6e0] bg-white p-4 shadow-xl sm:w-96">
                  <div className="mb-3 flex items-center justify-between border-b border-[#edf2ef] pb-2">
                    <span className="font-display text-xs font-bold text-ink">Inventory & Expiry Alerts</span>
                    <button onClick={() => setNotifOpen(false)} className="text-muted hover:text-ink"><X size={14} /></button>
                  </div>
                  <div className="space-y-2.5 text-xs">
                    {invAlerts.slice(0, 5).map((a) => (
                      <div key={a.id} className={`rounded-xl border p-2.5 ${a.alert_type === 'high_demand_low_stock' || a.alert_type === 'out_of_stock' ? 'border-red-200 bg-red-50 text-red-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
                        <p className="font-semibold">{a.product_name} ({a.current_quantity} {a.unit} left · Min {a.min_stock})</p>
                        <p className="mt-0.5 text-[11px] opacity-85">Demand: {a.demand_level} · Suggested restock: +{a.suggested_restock_qty} {a.unit}</p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button
                            onClick={() => {
                              setNotifOpen(false)
                              navigate(`/inventory?search=${encodeURIComponent(a.product_name)}`)
                            }}
                            className="font-semibold underline"
                          >
                            Open Product
                          </button>
                          {!a.is_read && (
                            <button
                              onClick={() => {
                                api.post(`/api/inventory/alerts/${a.id}/read`).then(loadNotifications)
                              }}
                              className="inline-flex items-center gap-0.5 font-semibold text-forest underline"
                            >
                              <Check size={11} /> Mark read
                            </button>
                          )}
                          <button
                            onClick={() => {
                              api.delete(`/api/inventory/alerts/${a.id}`).then(loadNotifications)
                            }}
                            className="text-muted underline"
                          >
                            Dismiss
                          </button>
                        </div>
                      </div>
                    ))}
                    {expiryUpcoming.slice(0, 4).map((b) => (
                      <button
                        key={b.id}
                        onClick={() => {
                          setNotifOpen(false)
                          navigate('/expiry-monitor')
                        }}
                        className="block w-full rounded-xl border border-orange-200 bg-orange-50 p-2.5 text-left text-orange-900 hover:bg-orange-100/70"
                      >
                        <p className="font-semibold">Expiry: {b.product_name} (Batch {b.batch_number})</p>
                        <p className="text-[11px] opacity-85">{b.days_remaining < 0 ? 'Expired' : `${b.days_remaining}d left`} · {b.quantity} {b.product_unit}</p>
                      </button>
                    ))}
                    {invoiceReminders.slice(0, 3).map((r) => (
                      <button
                        key={r.invoice_id}
                        onClick={() => {
                          setNotifOpen(false)
                          navigate('/invoices')
                        }}
                        className="block w-full rounded-xl border border-[#dce6e0] bg-[#f8faf8] p-2.5 text-left text-ink hover:bg-canvas"
                      >
                        <p className="font-semibold">
                          Invoice {r.invoice_number} ({r.status === 'overdue' ? 'Overdue' : 'Payment Due'})
                        </p>
                        <p className="text-[11px] text-muted">
                          {r.customer_name} · ₹{r.remaining_balance} pending · {r.follow_up_status}
                        </p>
                      </button>
                    ))}
                    {invAlerts.length === 0 && expiryUpcoming.length === 0 && invoiceReminders.length === 0 && (
                      <p className="py-4 text-center text-muted">No active alerts right now.</p>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="h-7 w-px bg-[#e5ede8]" />

            <div className="flex items-center gap-2">
              <button
                onClick={() => navigate('/settings')}
                className="flex items-center gap-2 rounded-xl px-1.5 py-1 text-left hover:bg-canvas"
                title="Shop & Profile Settings"
              >
                <div className="grid h-9 w-9 place-items-center rounded-full bg-navy text-xs font-bold text-lime">
                  {initials}
                </div>
                <div className="hidden sm:block">
                  <p className="max-w-[140px] truncate text-xs font-semibold text-ink">{user?.owner_name}</p>
                  <p className="max-w-[140px] truncate text-[10px] text-muted">{user?.shop?.name}</p>
                </div>
              </button>
              <button
                onClick={() => {
                  logout()
                  navigate('/login')
                }}
                title="Sign out"
                aria-label="Sign out"
                className="rounded-lg p-2 text-muted transition hover:bg-red-50 hover:text-red-600"
              >
                <LogOut size={16} />
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1500px] p-4 sm:p-7 lg:p-8">
          <Outlet />
        </main>

        <footer className="px-7 pb-6 text-center text-[11px] text-muted">
          © 2026 DukaanSathi AI · Smart Business Management & Price Intelligence Platform
        </footer>
      </div>

      <ProductAssistantWidget />
    </div>
  )
}
