import { useState } from 'react'
import { Bot, MessageCircle, Send, X } from 'lucide-react'
import api, { getErrorMessage } from '../services/api'

const QUICK_PROMPTS = [
  'Which product is currently in highest demand?',
  'Which products have low inventory?',
  'Which products should I restock?',
  'Which product sells the most?',
  'Which products have low demand?',
]

export default function ProductAssistantWidget() {
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      answer: 'Hi! Ask me about your shop’s products, stock levels, sales, demand, or restocking.',
      calculation: '',
      supporting_records: [],
    },
  ])

  const sendQuery = async (text) => {
    const q = (text ?? input).trim()
    if (q.length < 2 || busy) return
    setMessages((prev) => [...prev, { role: 'user', answer: q }])
    if (!text) setInput('')
    setBusy(true)
    try {
      const { data } = await api.post('/api/product-assistant/query', { question: q })
      setMessages((prev) => [...prev, { role: 'assistant', ...data }])
    } catch (e) {
      setMessages((prev) => [...prev, { role: 'assistant', answer: getErrorMessage(e) }])
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed bottom-5 right-5 z-40">
      {open ? (
        <div className="flex h-[460px] w-[340px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-[#d6e3db] bg-white shadow-2xl">
          <div className="flex items-center justify-between bg-gradient-to-r from-navy to-forest px-4 py-3 text-white">
            <div className="flex items-center gap-2">
              <Bot size={18} className="text-lime" />
              <div>
                <p className="font-display text-xs font-bold">Product Assistant</p>
                <p className="text-[10px] text-white/70">Shop products, stock & demand only</p>
              </div>
            </div>
            <button onClick={() => setOpen(false)} className="rounded-lg p-1 text-white/80 hover:bg-white/10" aria-label="Close product assistant">
              <X size={16} />
            </button>
          </div>

          <div className="flex gap-1.5 overflow-x-auto border-b border-[#edf2ef] bg-[#f8faf8] px-3 py-2">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                onClick={() => sendQuery(q)}
                className="shrink-0 rounded-full border border-[#dce6e0] bg-white px-2.5 py-1 text-[10px] font-medium text-ink hover:border-leaf hover:bg-[#eaf5ed]"
              >
                {q}
              </button>
            ))}
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto p-3 text-xs">
            {messages.map((m, idx) => (
              <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[88%] rounded-xl px-3 py-2 ${m.role === 'user' ? 'bg-navy text-white' : 'border border-[#e5ede8] bg-[#fafcfa] text-ink'}`}>
                  <p className="leading-relaxed">{m.answer}</p>
                  {m.calculation && <p className="mt-1 text-[10px] text-muted">{m.calculation}</p>}
                </div>
              </div>
            ))}
            {busy && <p className="text-[11px] text-muted">Checking shop records…</p>}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              sendQuery()
            }}
            className="flex gap-2 border-t border-[#edf2ef] p-2.5"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about stock or sales…"
              className="form-control !py-2 text-xs"
            />
            <button disabled={busy} className="rounded-xl bg-forest px-3 py-2 text-white hover:bg-[#194d45] disabled:opacity-60" aria-label="Send">
              <Send size={14} />
            </button>
          </form>
        </div>
      ) : (
        <button
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-navy to-forest px-4 py-3 text-xs font-bold text-white shadow-xl transition hover:scale-[1.02]"
          aria-label="Open Product Assistant"
        >
          <MessageCircle size={17} className="text-lime" />
          <span>Product Assistant</span>
        </button>
      )}
    </div>
  )
}
