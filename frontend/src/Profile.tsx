import { useState, type ReactNode } from 'react'
import { clock, useData } from './api'
import { Icon, type IconName } from './icons'
import { Bar, State } from './parts'

type Count = {
  calls: number; read: number; written: number; unanswered: number; ms: number
  what: { what: string; calls: number; tokens: number }[]; services: { service: string; calls: number }[]
  hours: number[]; days: { day: string; calls: number; tokens: number }[]; recent: { time: string; what: string; service: string; tokens: number; ms: number }[]
}
type Report = { limit: number; used: number; left: number; now: string; resets_in: number; mine: Count; everyone: Count }
const WHAT: Record<string, [string, IconName]> = { chat: ['Chatbot', 'note'], voice: ['Voice', 'mic'], search: ['Search', 'zoom'], notes: ['Reading notes in Try it', 'eye'], summary: ['Summaries and captions', 'play'], other: ['Other', 'chip'] }
const name = (what: string) => (WHAT[what] ?? WHAT.other)[0]
const n = (x: number) => x.toLocaleString('en-GB')
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`

/** How much AI this visitor and everybody used, and how much is left today. */
export function Profile({ rest: _ }: { rest: string[] }) {
  const { data: d, error } = useData<Report>('/api/usage')
  const [who, setWho] = useState<'mine' | 'everyone'>('everyone')
  if (!d) return <div className="page"><State error={error} /></div>
  const c = d[who], left = Math.round((100 * d.left) / Math.max(1, d.limit)), hours = Math.floor(d.resets_in / 60)
  return (
    <div className="page board usage">
      <header className="title"><h1>AI usage</h1><p>What the AI did for you, and how much is left today.</p></header>
      <div className="wide">
        <section className="card balance">
          <Bar icon="battery" title="Left today" tone={left > 30 ? 'green' : left > 10 ? 'orange' : 'red'} />
          <p className="amount"><b>{n(d.left)}</b><span>of {n(d.limit)} AI calls left</span></p>
          <div className="tank" role="img" aria-label={`${left}% left`}>{Array.from({ length: 20 }, (_, i) => <i key={i} className={i < Math.ceil(left / 5) ? 'full' : ''} />)}</div>
          <dl><div><dt>Used today</dt><dd>{n(d.used)}</dd></div><div><dt>By you</dt><dd>{n(d.mine.calls)}</dd></div><div><dt>By other visitors</dt><dd>{n(d.used - d.mine.calls)}</dd></div><div><dt>New calls in</dt><dd>{hours ? `${hours} h ` : ''}{d.resets_in % 60} min</dd></div></dl>
        </section>
        <section className="card me">
          <Bar icon="person" title="You" tone="blue" />
          <div className="guest"><span className="well"><Icon name="person" size={58} /></span><p><b>Guest</b><span>This browser. There is no sign-in.</span></p></div>
          <p className="empty">Only numbers are kept, never your questions. The limit is shared by all visitors. So the number left can go down when somebody else uses the site.</p>
        </section>
      </div>
      <div className="tabs" role="group" aria-label="Whose usage">
        <button aria-pressed={who === 'everyone'} onClick={() => setWho('everyone')}><Icon name="guard" size={22} />Everyone</button>
        <button aria-pressed={who === 'mine'} onClick={() => setWho('mine')}><Icon name="person" size={22} />Only you</button>
      </div>
      <ul className="kpis">
        <Kpi icon="chip" value={n(c.calls)} name={who === 'mine' ? 'AI calls by you today' : 'AI calls today'} tone="yellow" />
        <Kpi icon="note" value={short(c.read + c.written)} name="tokens today" tone="blue"><small>{n(c.read)} read, {n(c.written)} written</small></Kpi>
        <Kpi icon="clock" value={c.ms ? seconds(c.ms) : '–'} name="for one answer" tone="green"><small>On average, without voice</small></Kpi>
        <Kpi icon="ask" value={n(c.unanswered)} name="without an answer" tone="red"><small>Plain code took over</small></Kpi>
      </ul>
      <Calls c={c} now={d.now} />
      <div className="pairs">
        <section className="card">
          <Bar icon="chart" title="What it was for" />
          {c.what.length === 0 ? <p className="empty">{who === 'mine' && d.used ? 'You have not used AI today. Others have.' : 'No AI used today.'} Ask the chatbot or search for somebody.</p> : (
            <ul className="uses">{c.what.map((w) => (
              <li key={w.what}><Icon name={(WHAT[w.what] ?? WHAT.other)[1]} size={34} /><span>{name(w.what)}</span><b>{n(w.calls)}</b><i aria-hidden="true"><u style={{ width: `${(100 * w.calls) / c.what[0].calls}%` }} /></i><small>{n(w.tokens)} tokens</small></li>
            ))}</ul>
          )}
          {c.services.length > 0 && <p className="lead2">Answered by {c.services.map((s) => `${s.service} (${n(s.calls)})`).join(' and ')}.</p>}
        </section>
        <section className="card never">
          <Bar icon="shield" title="No AI needed" tone="green" />
          <ul>
            {([['bell', 'Alerts', 'Fixed rules decide'], ['drone', 'Which drone flies', 'A sum that can be checked'], ['zoom', 'Whether to look again', 'A trained table on this server'], ['memory', 'Filters by time, place and object', 'The database']] as const).map(([icon, what, by]) => <li key={what}><Icon name={icon} size={34} /><span><b>{what}</b><small>{by}</small></span></li>)}
          </ul>
        </section>
      </div>
      <section className="card">
        <Bar icon="clock" title="Latest calls" />
        {c.recent.length === 0 ? <p className="empty">Nothing yet.</p> : (
          <div className="scroll"><table><thead><tr><th>Time</th><th>For</th><th>Answered by</th><th>Tokens</th><th>Took</th></tr></thead>
            <tbody>{c.recent.map((r, i) => <tr key={i}><th>{r.time.slice(0, 10) === c.days[6].day ? '' : `${weekday(r.time)} `}{clock(r.time)}</th><td>{name(r.what)}</td><td>{r.service || 'Nobody'}</td><td>{n(r.tokens)}</td><td>{seconds(r.ms)}</td></tr>)}</tbody></table></div>
        )}
      </section>
    </div>
  )
}

const short = (x: number) => (x < 10_000 ? n(x) : x < 1e6 ? `${Math.round(x / 1000)}k` : `${(x / 1e6).toFixed(1)}M`)
const weekday = (day: string) => new Date(day.slice(0, 10) + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short' })
const Kpi = ({ icon, value, name, tone, children }: { icon: IconName; value: string; name: string; tone: string; children?: ReactNode }) => (
  <li className={`kpi ${tone}`}><span className="well"><Icon name={icon} size={50} /></span><b>{value}</b><span>{name}</span><div className="foot">{children}</div></li>
)

/** Calls as bars: each hour of today, or each of the last seven days. */
function Calls({ c, now }: { c: Count; now: string }) {
  const [by, setBy] = useState<'hours' | 'days'>('hours')
  const bars = by === 'hours' ? c.hours.map((calls, h) => ({ name: `${h}:00`, short: h % 6 === 0 ? `${h}:00` : '', calls, later: h > Number(now.slice(0, 2)) })) : c.days.map((d, i) => ({ name: weekday(d.day), short: i === 6 ? 'Today' : weekday(d.day), calls: d.calls, later: false }))
  const top = Math.max(4, ...bars.map((b) => b.calls)), most = bars.findIndex((b) => b.calls === top)
  return (
    <section className="card">
      <Bar icon="chart" title={by === 'hours' ? 'Calls by hour, today' : 'Calls by day'} tone="blue" />
      <div className="tabs"><button aria-pressed={by === 'hours'} onClick={() => setBy('hours')}>Today</button><button aria-pressed={by === 'days'} onClick={() => setBy('days')}>7 days</button></div>
      <div className={`callbars by-${by}`} role="img" aria-label={bars.filter((b) => b.calls).map((b) => `${b.name}: ${b.calls}`).join(', ') || 'No calls'}>
        {bars.map((b, i) => <div key={b.name + i} className={b.later ? 'later' : ''} data-tip={`${b.name}: ${b.calls} call${b.calls === 1 ? '' : 's'}`}><i style={{ height: `${(100 * b.calls) / top}%` }}>{(by === 'days' ? b.calls > 0 : i === most) && <b>{b.calls}</b>}</i><span>{b.short}</span></div>)}
      </div>
      <details><summary>Show as a table</summary><div className="scroll"><table><thead><tr><th>{by === 'hours' ? 'Hour' : 'Day'}</th><th>Calls</th></tr></thead><tbody>{bars.filter((b) => !b.later).map((b, i) => <tr key={i}><th>{b.name}</th><td>{b.calls}</td></tr>)}</tbody></table></div></details>
    </section>
  )
}
