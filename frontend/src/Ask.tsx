import { useEffect, useRef, useState } from 'react'
import { call, clock, useData, watch } from './api'
import { Bar, By, Head } from './parts'
import type { Reply, SourceCard } from './types'

const IDEAS = ['What objects were in the video?', 'Show all truck events', 'What happened at the gate after midnight?', 'Were there any alerts?', 'Did anyone climb the roof?']
type Turn = { question: string; reply?: Reply; error?: string }

export function Ask({ rest: _ }: { rest: string[] }) {
  const [turns, setTurns] = useState<Turn[]>([])
  const [text, setText] = useState('')
  const [source, setSource] = useState('')
  const list = useData<SourceCard[]>('/api/sources').data
  const end = useRef<HTMLDivElement>(null)
  const busy = turns.length > 0 && !turns[turns.length - 1].reply && !turns[turns.length - 1].error
  useEffect(() => { if (turns.length) end.current?.scrollIntoView({ block: 'nearest' }) }, [turns])

  async function ask(question: string) {
    question = question.trim()
    if (question.length < 2 || busy) return
    const history = turns.filter((t) => t.reply).slice(-4).map((t) => ({ question: t.question, answer: t.reply!.answer.slice(0, 1000) }))
    setTurns([...turns, { question }])
    setText('')
    const done = await call<Reply>('/api/ask', { question, source: source || null, history }).then((reply) => ({ question, reply }), (e: Error) => ({ question, error: e.message }))
    setTurns((all) => [...all.slice(0, -1), done])
  }

  return (
    <>
      <Head title="Ask about the property" lead="Answers come only from what was recorded, and show the proof." icon="ask" />
      <div className="chat">
        <Bar icon="memory" title="Records of the property" />
        <div aria-live="polite">
          {turns.length === 0 && <div className="chips">{IDEAS.map((i) => <button key={i} onClick={() => ask(i)}>{i}</button>)}</div>}
          {turns.map((t, i) => (
            <div key={i} className="turn">
              <p className="question">{t.question}</p>
              {t.error ? <p className="note bad">{t.error}</p> : !t.reply ? <p className="dots" role="status"><i /><i /><i /> Looking through the records</p> : (
                <div className="reply">
                  <p>{t.reply.answer}</p><By by={t.reply.by} />
                  {t.reply.records.length > 0 && <details open={t.reply.records.length <= 4}><summary>{t.reply.records.length} {t.reply.records.length === 1 ? 'record proves' : 'records prove'} this</summary><ul>{t.reply.records.map((r) => <li key={r.id}><a href={watch(r.site, r.frame)}><b>{clock(r.time)}</b> {r.text}</a></li>)}</ul></details>}
                </div>
              )}
            </div>
          ))}
          <div ref={end} />
        </div>
        <form onSubmit={(e) => { e.preventDefault(); ask(text) }}>
          <label>About<select value={source} onChange={(e) => setSource(e.target.value)}><option value="">All recordings</option>{list?.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</select></label>
          <label className="grow">Your question<input value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder="Who was near the fence?" /></label>
          <button className="main" disabled={busy || text.trim().length < 2}>Ask</button>
        </form>
      </div>
    </>
  )
}
