import { AlertTriangle, CheckCircle2, Package, X } from 'lucide-react'
import { motion } from 'framer-motion'

export function PageHeader({ badge, dataLabel, title, subtitle, actions }) {
  return (
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div>
        {(badge || dataLabel) && (
          <div className="mb-2 flex flex-wrap items-center gap-2">
            {badge && (
              <span className="rounded-full bg-[#e8f4ec] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-leaf">
                {badge}
              </span>
            )}
            {dataLabel && (
              <span className="rounded-full border border-[#dce6e0] bg-white px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-navy">
                {dataLabel}
              </span>
            )}
          </div>
        )}
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-[32px]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  )
}

export function StatCard({ label, value, sub, icon: Icon, tone = 'green' }) {
  const tones = {
    green: 'bg-[#eaf5ed] text-leaf',
    navy: 'bg-[#e8eff7] text-navy',
    blue: 'bg-[#edf4fa] text-[#3b6e9c]',
    purple: 'bg-[#f2effa] text-[#735da8]',
    amber: 'bg-[#fff5e5] text-[#c58a27]',
    red: 'bg-red-50 text-red-600',
  }
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="panel transition hover:border-[#d3e2d8]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted">{label}</p>
          <p className="mt-2.5 truncate font-display text-2xl font-bold tracking-tight text-ink sm:text-[26px]">{value}</p>
        </div>
        {Icon && (
          <span className={`shrink-0 rounded-xl p-2.5 ${tones[tone] || tones.green}`}>
            <Icon size={19} />
          </span>
        )}
      </div>
      {sub && <p className="mt-2.5 text-[11px] text-muted">{sub}</p>}
    </motion.div>
  )
}

export function EmptyState({ icon: Icon = Package, title, body, action }) {
  return (
    <div className="px-6 py-12 text-center">
      <div className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-full bg-canvas text-muted">
        <Icon size={20} />
      </div>
      <p className="text-sm font-semibold text-ink">{title}</p>
      {body && <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function LoadingCards({ count = 4 }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="h-[132px] animate-pulse rounded-2xl border border-[#e8eeea] bg-white" />
      ))}
    </div>
  )
}

export function ErrorBanner({ message, onRetry }) {
  if (!message) return null
  return (
    <div role="alert" className="flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-2.5">
        <AlertTriangle size={18} className="shrink-0 text-red-600" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button onClick={onRetry} className="self-start rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-red-700 shadow-sm hover:bg-red-100 sm:self-auto">
          Try again
        </button>
      )}
    </div>
  )
}

export function ToastBanner({ toast, onDismiss }) {
  if (!toast) return null
  const isErr = toast.type === 'error'
  return (
    <div
      role="status"
      className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-medium shadow-sm ${
        isErr ? 'border-red-200 bg-red-50 text-red-800' : 'border-[#cfe7d7] bg-[#eef8f1] text-forest'
      }`}
    >
      <div className="flex items-center gap-2">
        {isErr ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} className="text-leaf" />}
        <span>{toast.message}</span>
      </div>
      {onDismiss && (
        <button onClick={onDismiss} className="rounded p-1 hover:bg-black/5" aria-label="Dismiss message">
          <X size={14} />
        </button>
      )}
    </div>
  )
}

export function StatusBadge({ tone = 'neutral', children }) {
  const styles = {
    green: 'bg-[#eaf5ed] text-leaf',
    navy: 'bg-[#e8eff7] text-navy',
    amber: 'bg-amber-50 text-amber-700',
    red: 'bg-red-50 text-red-700',
    neutral: 'bg-slate-100 text-slate-700',
  }
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${styles[tone] || styles.neutral}`}>{children}</span>
}

export function Modal({ open, title, subtitle, onClose, children, maxWidth = 'max-w-xl' }) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy/45 p-4 backdrop-blur-[2px]">
      <div className={`max-h-[90vh] w-full ${maxWidth} overflow-y-auto rounded-2xl border border-[#e3ebe6] bg-white p-6 shadow-2xl`}>
        <div className="mb-5 flex items-start justify-between gap-3 border-b border-[#edf2ef] pb-4">
          <div>
            <h2 className="font-display text-lg font-bold text-ink">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-muted hover:bg-canvas hover:text-ink" aria-label="Close modal">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function ConfirmDialog({ open, title, message, confirmLabel = 'Confirm', danger = true, busy = false, onCancel, onConfirm }) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy/45 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-md rounded-2xl border border-[#e3ebe6] bg-white p-6 shadow-2xl">
        <h3 className="font-display text-base font-bold text-ink">{title}</h3>
        <p className="mt-2 text-xs leading-relaxed text-muted">{message}</p>
        <div className="mt-6 flex justify-end gap-2.5">
          <button type="button" onClick={onCancel} className="rounded-lg border border-[#dce6e0] px-4 py-2 text-xs font-semibold text-ink hover:bg-canvas">
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 ${
              danger ? 'bg-red-600 hover:bg-red-700' : 'bg-forest hover:bg-[#194d45]'
            }`}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
