import type { ReactNode } from 'react'
import { clock, percent, place } from './api'
import type { Alert, LogEvent, Look } from './types'

export function State({ error }: { error?: string }) {
  return error ? <p className="note bad" role="alert">{error}</p> : <p className="note" role="status">Loading...</p>
}

export const WHO: Record<string, string> = { log: 'Made from the log', search: 'Found by search, without AI', detector: 'Counted by the detector' }
export const By = ({ by }: { by: string }) => <span className="by">{WHO[by] ?? `Written by ${by}`}</span>

type Go = (frame: string) => void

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
export function Looks({ looks, go }: { looks: Look[]; go?: Go }) {
  if (!looks.length) return <p className="empty">Everything was clear at first sight, so no second look was needed.</p>
  const cases: Look[][] = []
  for (const l of looks) l.step === 1 ? cases.push([l]) : cases[cases.length - 1].push(l)
  return (
    <ul className="looks">
      {cases.map((steps) => {
        const pictures = steps.find((s) => s.image_before && s.image_after)
        const last = steps[steps.length - 1]
        return (
          <li key={steps[0].id}>
            <p className="what">Unclear sighting at {place(steps[0].zone)}</p>
            {pictures && (
              <div className="pair">
                <figure><img src={pictures.image_before!} alt="First view" loading="lazy" /><figcaption>First view, {percent(pictures.before)} sure</figcaption></figure>
                <figure><img src={pictures.image_after!} alt="After zooming in" loading="lazy" /><figcaption>Zoomed in, {percent(pictures.after)} sure</figcaption></figure>
              </div>
            )}
            <ol>
              {steps.map((s) => (
                <li key={s.id}>
                  <b>{ACTION[s.action]}</b>
                  {s.seen && <span>{s.seen}</span>}
                  {s.seen && <Sure before={s.before} after={s.after} />}
                </li>
              ))}
            </ol>
            <p className="result">{last.action === 'ask_human' ? 'Still unclear, so a person is asked.' : last.after >= 0.6 ? 'Real. The rules decide about an alert.' : 'Harmless. No alert.'}</p>
            <details><summary>Why did it do this?</summary>{steps.map((s) => <p key={s.id}>{s.reason}</p>)}</details>
            {go && <button className="link" onClick={() => go(steps[0].frame)}>Show the moment</button>}
          </li>
        )
      })}
    </ul>
  )
}

const Sure = ({ before, after }: { before: number; after: number }) => (
  <span className="sure" aria-label={`From ${percent(before)} to ${percent(after)} sure`}>
    <i><u style={{ width: percent(before) }} /></i>{percent(before)} → {percent(after)}<i><u className="new" style={{ width: percent(after) }} /></i>
  </span>
)

export const Panel = ({ title, hint, children, className = '' }: { title: string; hint?: string; children: ReactNode; className?: string }) => (
  <section className={`panel ${className}`}><h2>{title}</h2>{hint && <p className="hint">{hint}</p>}{children}</section>
)
