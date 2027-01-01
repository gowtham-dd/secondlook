import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { clock, percent, place } from './api'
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

export const Head = ({ title, lead, children }: { title: string; lead: string; children?: ReactNode }) => (
  <div className="head"><div><h1>{title}</h1><p className="lead">{lead}</p></div>{children}</div>
)

/** The idea in one picture: the drone patrols, stops over something unclear, and looks again. */
export const Scene = () => (
  <svg className="scene" viewBox="0 0 260 120" aria-hidden="true">
    <path d="M0 104h260" stroke="#d9d1bc" strokeWidth="2" />
    <path d="M14 104V86h26v18M206 104V78h34v26M206 78l17-10 17 10" fill="none" stroke="#cfc6ae" strokeWidth="2" />
    <g className="drone"><g className="body">
      <path className="beam" d="M30 38 8 104h44z" fill="#f2c202" opacity=".35" />
      <path d="M16 20h28v10H16zM12 14h3v8h-3zM45 14h3v8h-3z" fill="#3c1c11" /><path d="M19 23h22v4H19z" fill="#f2c202" /><path d="M25 30h10v7H25z" fill="#007ebd" />
      <path className="blade" d="M4 11h19v3H4z" fill="#3c1c11" /><path className="blade" d="M37 11h19v3H37z" fill="#3c1c11" />
    </g></g>
    <path d="M145 88h6v6h-6zM144 95h8v9h-8z" fill="#8a7d6c" />
    <path className="who" d="M137 82v-3h4M155 79h4v3M159 105v3h-4M141 108h-4v-3" fill="none" stroke="#b3261e" strokeWidth="2" />
  </svg>
)

export function Alerts({ alerts, go }: { alerts: Alert[]; go?: Go }) {
  if (!alerts.length) return <p className="empty">No alerts. Nothing here needed attention.</p>
  return (
    <ul className="alerts">
      {alerts.map((a) => (
        <li key={a.id} className={`alert ${a.level}`}>
          <p className="tags"><b>{a.level}</b>{a.status !== 'open' && <span>{a.status}</span>}</p>
          <p className="what">{a.text}</p>
          <p className="advice"><b>What to do:</b> {a.advice}</p>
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

const ACTION = { zoom: 'Zoom in', fly_closer: 'Fly closer', decide: 'Decide', ask_human: 'Ask a human' }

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
                  <b>{ACTION[s.action]}</b>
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

export const Panel = ({ title, hint, children, className = '' }: { title: string; hint?: string; children: ReactNode; className?: string }) => (
  <section className={`panel ${className}`}><h2>{title}</h2>{hint && <p className="hint">{hint}</p>}{children}</section>
)
