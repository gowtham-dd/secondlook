import { clock, place, watch } from './api'
import { Icon, type IconName } from './icons'
import { Bar, Reveal } from './parts'

export type Match = {
  id: number; site: string; title: string; kind: 'person' | 'vehicle' | 'danger' | 'alert' | 'harmless'; text: string; zones: string[]; first: string; last: string
  image: string | null; frame: string; frames: number; why: string; found_by: ('facts' | 'words' | 'meaning')[]
}
export type Hybrid = {
  matches: Match[]; closest: Match[]; total: number; by: string
  steps: { entries: number; kept: number; facts: number | null; words: number; meaning: number | null; checked: number | null; fit: number }
}
const ICONS: Record<Match['kind'], IconName> = { person: 'person', vehicle: 'truck', danger: 'fire', alert: 'bell', harmless: 'check' }
const WAYS = { facts: 'Clothes and colour', words: 'Words', meaning: 'Meaning' }

/** People, vehicles and alerts that fit, and how they were found. */
export function Matches({ asked, found, error }: { asked: string; found?: Hybrid; error?: string }) {
  if (error) return <p className="note bad" role="alert">{error}</p>
  if (!found) return <section className="card hybrid" role="status"><Bar icon="zoom" title="Looking closely" tone="blue" /><div className="seeking" aria-hidden="true"><i /><i /><i /></div><p className="empty">Comparing clothes, words and meaning...</p></section>
  const { matches, closest, steps: s } = found
  return (
    <section className="card hybrid" aria-live="polite">
      <Bar icon="zoom" title={matches.length ? `${found.total} fit${found.total === 1 ? 's' : ''}` : 'No fit'} tone={matches.length ? 'green' : 'red'} />
      <Steps s={s} by={found.by} />
      {matches.length > 0 ? <ul className="who">{matches.map((m, i) => <Card key={m.id} m={m} i={i} />)}</ul>
        : <p className="empty">Nothing that was recorded fits <b>{asked}</b>.</p>}
      {found.total > matches.length && <p className="lead2">The first {matches.length} are shown.</p>}
      {closest.length > 0 && <><h3>Closest, but not the same</h3><ul className="who near">{closest.map((m, i) => <Card key={m.id} m={m} i={i} />)}</ul></>}
    </section>
  )
}

function Card({ m, i }: { m: Match; i: number }) {
  return (
    <Reveal i={i}><a href={watch(m.site, m.frame)}>
      <span className="face">{m.image ? <img src={m.image} alt="" loading="lazy" /> : <Icon name={ICONS[m.kind]} size={58} />}</span>
      <b>{m.text}</b>
      <span>{m.zones.map(place).join(', ')}, {clock(m.first, !!m.image)}{clock(m.last, true) !== clock(m.first, true) && ` to ${clock(m.last, !!m.image)}`}</span>
      <small>{m.title}, {m.frames} frame{m.frames === 1 ? '' : 's'}</small>
      {m.why && <em><Icon name="check" size={16} />{m.why}</em>}
      {m.found_by.length > 0 && <span className="ways">{m.found_by.map((w) => <i key={w} className={w}>{WAYS[w]}</i>)}</span>}
    </a></Reveal>
  )
}

/** The way from all entries to those that fit. */
function Steps({ s, by }: { s: Hybrid['steps']; by: string }) {
  const ways = ([['facts', s.facts], ['words', s.words], ['meaning', s.meaning]] as const).filter(([, n]) => n !== null)
  return (
    <ol className="funnel">
      <li><b>{s.entries}</b><span>people, vehicles and alerts</span></li>
      <li><b>{s.kept}</b><span>after type, place and time</span></li>
      <li className="split3"><span>{ways.map(([w, n]) => <i key={w} className={w}><b>{n}</b>{WAYS[w]}</i>)}</span></li>
      {s.checked !== null ? <li><b>{s.checked}</b><span>checked one by one by {by}</span></li> : <li className="off"><b>0</b><span>checked by AI. Facts and words decide</span></li>}
      <li className="end"><b>{s.fit}</b><span>fit</span></li>
    </ol>
  )
}
