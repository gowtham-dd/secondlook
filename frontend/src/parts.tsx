import type React from 'react'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { clock, percent, place } from './api'
import { Clouds, Icon, type IconName } from './icons'
import type { Alert, LogEvent, Look } from './types'

export function State({ error }: { error?: string }) {
  return error ? <p className="note bad" role="alert">{error}</p> : <p className="note" role="status">Loading...</p>
}

export const WHO: Record<string, string> = { log: 'Made from the log', search: 'Found directly in the records, without AI', detector: 'Counted by the detector' }
export const By = ({ by }: { by: string }) => <span className="by">{WHO[by] ?? `Written by ${by}`}</span>

type Go = (frame: string) => void

/** A list item that rises in when it is scrolled into view. */
export function Reveal({ i = 0, className = '', children }: { i?: number; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLLIElement>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const watcher = new IntersectionObserver((seen) => { if (seen.some((e) => e.isIntersecting)) { setSeen(true); watcher.disconnect() } }, { rootMargin: '100000px 0px 60px' }) // also what was scrolled past quickly
    watcher.observe(ref.current!)
    return () => watcher.disconnect()
  }, [])
  return <li ref={ref} className={`reveal ${seen ? 'seen' : ''} ${className}`} style={{ '--i': i % 4 } as CSSProperties}>{children}</li>
}

export const ALERT_ICONS: Record<string, IconName> = { fire: 'fire', hazard: 'drop', restricted: 'person', loitering: 'clock', crowd: 'person', vehicle_night: 'truck', unclear: 'ask', unread: 'note', lying: 'person', weapon: 'shield', break_in: 'lock', violence: 'person', injury: 'person', prowling: 'person', damage: 'lock', suspicious: 'eye', open: 'lock' }

/** The title bar of a card, like the window of an old computer. */
export const Bar = ({ icon, title, tone = '', children }: { icon: IconName; title: string; tone?: string; children?: ReactNode }) => (
  <header className={`bar ${tone}`}><Icon name={icon} size={30} /><h2>{title}</h2>{children}<span className="lights" aria-hidden="true"><i /><i /><i /></span></header>
)

/** A block that leans towards the pointer, like an object on a table. */
export function Tilt({ className = '', children }: { className?: string; children: ReactNode }) {
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return
    const r = e.currentTarget.getBoundingClientRect()
    e.currentTarget.style.setProperty('--ry', `${(((e.clientX - r.left) / r.width) * 2 - 1) * 5}deg`)
    e.currentTarget.style.setProperty('--rx', `${(1 - ((e.clientY - r.top) / r.height) * 2) * 4}deg`)
  }
  const rest = (e: React.PointerEvent<HTMLDivElement>) => { e.currentTarget.style.removeProperty('--rx'); e.currentTarget.style.removeProperty('--ry') }
  return <div className={`tilt ${className}`} onPointerMove={move} onPointerLeave={rest}>{children}</div>
}

/** The top of a page: a sky with slow clouds and one big pixel picture. */
export const Head = ({ title, lead, icon }: { title: string; lead: string; icon: IconName }) => (
  <div className="head"><Clouds /><div><h1>{title}</h1><p className="lead">{lead}</p></div><Icon name={icon} size={132} /></div>
)

export function Alerts({ alerts, go }: { alerts: Alert[]; go?: Go }) {
  if (!alerts.length) return <p className="empty">No alerts. Nothing here needed attention.</p>
  return (
    <ul className="alerts">
      {alerts.map((a) => (
        <li key={a.id} className={`alert ${a.level}`}>
          <Icon name={ALERT_ICONS[a.rule] ?? 'bell'} size={46} />
          <p className="tags"><b>{a.level}</b>{a.status !== 'open' && <span>{a.status}</span>}</p>
          <p className="what">{a.text}</p>
          <p className="advice"><b>What to do:</b> {a.advice}</p>
          {clock(a.last_time) !== clock(a.time) && <p className="advice">Still there at {clock(a.last_time)}.</p>}
          {go && <button className="link" onClick={() => go(a.frame)}>Show the moment</button>}
        </li>
      ))}
    </ul>
  )
}

export function Log({ events, go }: { events: LogEvent[]; go?: Go }) {
  if (!events.length) return <p className="empty">Nothing was logged.</p>
  return (
    <ul className="log">
      {events.map((e) => <li key={e.id}><button disabled={!go} onClick={() => go?.(e.frame)}><time>{clock(e.time, true)}</time><span>{e.text}</span></button></li>)}
    </ul>
  )
}

const ACTION = { zoom: 'Zoom in', fly_closer: 'Fly closer', compare: 'Compare moments', decide: 'Decide', ask_human: 'Ask a human' }

/** Each second look as a small story: what was unclear, what the agent did, and why. */
export function Looks({ looks, go, wide }: { looks: Look[]; go?: Go; wide?: boolean }) {
  const [all, setAll] = useState(false)
  if (!looks.length) return <p className="empty">Everything was clear at first sight, so no second look was needed.</p>
  const cases: Look[][] = []
  for (const l of looks) l.step === 1 ? cases.push([l]) : cases[cases.length - 1].push(l)
  return (
    <>
    <ul className={wide ? 'looks wide' : 'looks'}>
      {(all ? cases : cases.slice(0, 6)).map((steps, i) => {
        const pictures = steps.find((s) => s.image_before && s.image_after)
        const last = steps[steps.length - 1]
        return (
          <Reveal key={steps[0].id} i={i}>
            <p className="what">Unclear sighting at {place(steps[0].zone)}</p>
            {pictures && (
              <div className="pair">
                <figure><div><img src={pictures.image_before!} alt="First view" loading="lazy" /></div><figcaption>First view, {percent(pictures.before)} sure</figcaption></figure>
                <figure><div><img src={pictures.image_after!} alt="After zooming in" loading="lazy" /></div><figcaption>Zoomed in, {percent(pictures.after)} sure</figcaption></figure>
              </div>
            )}
            <ol>
              {steps.filter((s) => s.action !== 'decide' && s.action !== 'ask_human').map((s) => (
                <li key={s.id}>
                  <b>{ACTION[s.action]}{s.options && s.action === 'fly_closer' ? `, ${s.drone}` : ''}</b>
                  {s.seen && <span>{s.seen}</span>}
                  {s.seen && <Sure before={s.before} after={s.after} />}
                </li>
              ))}
            </ol>
            <p className={`result ${last.action === 'ask_human' ? 'ask' : last.after >= 0.6 ? 'real' : ''}`}>{last.action === 'ask_human' ? 'Still unclear, so a human is asked.' : last.after >= 0.6 ? 'Real, so the alert rules apply.' : 'Harmless, so no alert.'}</p>
            <details><summary>Why did it do this?</summary>{steps.map((s) => <p key={s.id}>{s.reason}</p>)}</details>
            {go && <button className="link" onClick={() => go(steps[0].frame)}>Show the moment</button>}
          </Reveal>
        )
      })}
    </ul>
    {!all && cases.length > 6 && <button className="more" onClick={() => setAll(true)}>Show all {cases.length}</button>}
    </>
  )
}

const Sure = ({ before, after }: { before: number; after: number }) => (
  <span className="sure" aria-label={`From ${percent(before)} to ${percent(after)} sure`}>
    {percent(before)}<i><u style={{ width: percent(after), '--from': percent(before) } as CSSProperties} /></i>{percent(after)}
  </span>
)

export const Panel = ({ title, icon, hint, children, className = '' }: { title: string; icon: IconName; hint?: string; children: ReactNode; className?: string }) => (
  <section className={`panel ${className}`}><Bar icon={icon} title={title} />{hint && <p className="hint">{hint}</p>}{children}</section>
)
