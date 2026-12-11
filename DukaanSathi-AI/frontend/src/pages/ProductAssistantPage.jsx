import { useState } from 'react'
import { Bot, Send, ShieldCheck } from 'lucide-react'
import api, { getErrorMessage } from '../services/api'
import { ErrorBanner, PageHeader, StatusBadge } from '../components/UI'

const SAMPLE_QUESTIONS = [
  'Which product is currently in highest demand?',
  'Which products have low inventory?',
  'Which products should I restock?',
  'Which product sells the most?',
  'Which products have low demand?',
  'How many units of Basmati Rice were sold this month?',
  'Which products are running out of stock?',
  'What is the current stock of Sugar?',
  'Which products are suitable for restocking?',
]

export default function ProductAssistantPage() {
  const [question, setQuestion] = useState('')
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      intent: 'welcome',
      answer: 'Hello! I am your restricted Product Assistant. I answer questions strictly about your shop’s products, inventory, stock levels, sales, and demand.',
      calculation: 'All figures are fetched live from your authenticated shop database.',
      data_label: 'ACTUAL DATABASE',
      is_estimate: false,
      supporting_records: [],
    },
  ])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const askQuestion = async (qText) => {
    const q = (qText ?? question).trim()
    if (q.length < 2 || busy) return
    setError('')
    setMessages((prev) => [...prev, { role: 'user', answer: q }])
    if (!qText) setQuestion('')
    setBusy(true)
    try {
      const { data } = await api.post('/api/product-assistant/query', { question: q })
      setMessages((prev) => [...prev, { role: 'assistant', ...data }])
    } catch (e) {
      setError(getErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        badge="PRODUCT ASSISTANT"
        title="Personal Product & Inventory Chatbot"
        subtitle="Fast, database-backed answers strictly scoped to your shop's products, stock, sales, and demand."
      />

      <ErrorBanner message={error} />

      <div className="panel space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-[#dce6e0] bg-[#f7faf8] p-3 text-xs text-forest">
          <ShieldCheck size={16} className="mt-0.5 shrink-0 text-leaf" />
          <p>
            <b>Restricted Scope:</b> This assistant only discusses your shop’s products, inventory, sales, and demand. Off-topic or general chat requests are politely declined.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {SAMPLE_QUESTIONS.map((q) => (
            <button
              key={q}
              onClick={() => askQuestion(q)}
              disabled={busy}
              className="rounded-full border border-[#dce6e0] bg-white px-3 py-1.5 text-[11px] font-medium text-ink transition hover:border-leaf hover:bg-[#eaf5ed]"
            >
              {q}
            </button>
          ))}
        </div>

        <div className="max-h-[450px] space-y-3 overflow-y-auto rounded-xl border border-[#edf2ef] bg-[#fafcfa] p-4">
          {messages.map((m, idx) => (
            <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[90%] rounded-2xl p-3.5 text-xs ${
                  m.role === 'user' ? 'bg-navy text-white' : 'border border-[#e3ebe6] bg-white text-ink shadow-sm'
                }`}
              >
                {m.role === 'assistant' && (
                  <div className="mb-1.5 flex items-center gap-2">
                    <Bot size={14} className="text-leaf" />
                    <span className="font-bold text-forest">Product Assistant</span>
                    <StatusBadge tone={m.intent === 'restricted_refusal' ? 'amber' : 'green'}>
                      {m.data_label || 'ACTUAL DATABASE'}
                    </StatusBadge>
                  </div>
                )}
                <p className="leading-relaxed">{m.answer}</p>
                {m.calculation && <p className="mt-2 rounded-lg bg-[#f6faf7] px-2.5 py-1.5 text-[11px] text-muted">{m.calculation}</p>}
                {m.supporting_records?.length > 0 && (
                  <div className="mt-2.5 overflow-x-auto rounded-lg border border-[#edf2ef]">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-[#f8faf8] text-muted">
                        <tr>
                          {Object.keys(m.supporting_records[0]).map((col) => (
                            <th key={col} className="px-2.5 py-1.5 capitalize">{col.replace(/_/g, ' ')}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {m.supporting_records.slice(0, 8).map((row, rIdx) => (
                          <tr key={rIdx} className="border-t border-[#edf2ef]">
                            {Object.keys(m.supporting_records[0]).map((col) => (
                              <td key={col} className="px-2.5 py-1.5">{String(row[col])}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          ))}
          {busy && <p className="text-xs text-muted">Querying shop database…</p>}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            askQuestion()
          }}
          className="flex gap-2"
        >
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about product stock, monthly sales, high demand, or restocking…"
            className="form-control flex-1"
          />
          <button disabled={busy} className="inline-flex items-center gap-1.5 rounded-xl bg-forest px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#194d45] disabled:opacity-60">
            <Send size={14} /> Ask
          </button>
        </form>
      </div>
    </div>
  )
}
