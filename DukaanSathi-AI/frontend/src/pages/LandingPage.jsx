import { Link } from 'react-router-dom'
import { Activity, ArrowRight, BarChart3, Package, ReceiptText, Scale, ShieldCheck, Sparkles, Store } from 'lucide-react'

const features = [
  { icon: Package, title: 'Smart Inventory & Restocking', desc: 'Track stock levels, purchase movements, and velocity-based reorder recommendations.' },
  { icon: Scale, title: 'Competitor Price Intelligence', desc: 'Compare normalized unit prices against nearby stores with margin guardrails.' },
  { icon: Activity, title: 'Food Expiry & FEFO Monitor', desc: 'Flag expired or soon-to-expire batches early and rotate stock safely.' },
  { icon: ReceiptText, title: 'Sales, Expenses & PDF Invoices', desc: 'Record daily sales, track operating costs, collect payments, and download PDF bills.' },
  { icon: Sparkles, title: 'AI Business Assistant', desc: 'Query your actual shop database in plain English with explainable calculations.' },
  { icon: BarChart3, title: 'Cash Flow & Forecasting', desc: 'Monitor gross profit vs expenses and view transparent demand & cash-flow estimates.' },
]

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="border-b border-[#e5ede8] bg-white">
        <div className="mx-auto flex h-18 max-w-6xl items-center justify-between px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-forest text-lime">
              <Store size={20} />
            </div>
            <div>
              <p className="font-display text-base font-bold text-navy">DukaanSathi <span className="text-leaf">AI</span></p>
              <p className="text-[10px] uppercase tracking-widest text-muted">Retail & Kirana Platform</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Link to="/login" className="rounded-xl px-4 py-2 text-xs font-semibold text-navy hover:bg-canvas">Sign in</Link>
            <Link to="/register" className="inline-flex items-center gap-1.5 rounded-xl bg-forest px-4 py-2 text-xs font-semibold text-white hover:bg-[#194d45]">
              Get Started <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-5 py-16">
        <div className="rounded-3xl bg-gradient-to-br from-navy via-forest to-[#164a41] p-8 text-white shadow-soft sm:p-14">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-lime">
            <ShieldCheck size={14} /> Built for Local Retailers & Kirana Stores
          </span>
          <h1 className="mt-5 max-w-3xl font-display text-4xl font-bold leading-tight sm:text-5xl">
            Run your entire shop from one <span className="text-lime">intelligent workspace.</span>
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-white/75 sm:text-base">
            Manage inventory, sales, expenses, cash flow, customer invoices, expiry alerts, and local competitor prices — backed by real calculations and zero paid external APIs.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/login" className="inline-flex items-center gap-2 rounded-xl bg-lime px-5 py-3 text-sm font-bold text-forest hover:bg-[#ccf484]">
              Try Demo Workspace <ArrowRight size={16} />
            </Link>
            <Link to="/register" className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-5 py-3 text-sm font-semibold text-white hover:bg-white/20">
              Create Your Shop
            </Link>
          </div>
        </div>

        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <div key={f.title} className="panel">
              <div className="mb-3 inline-flex rounded-xl bg-[#eaf5ed] p-2.5 text-leaf">
                <f.icon size={20} />
              </div>
              <h2 className="font-display text-base font-bold text-navy">{f.title}</h2>
              <p className="mt-1.5 text-xs leading-relaxed text-muted">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
