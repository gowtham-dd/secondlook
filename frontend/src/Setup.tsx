import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { call, clock } from './api'
import { Icon, type IconName } from './icons'
import type { Actor, LandView } from './land'
import { codes, forServer, fresh, LANDS, load, save, type Allowed, type Area, type Land, type MySite, type Risk } from './mySite'
import { Alerts, Bar } from './parts'
import type { Report } from './types'

const RISKS: [Risk, string, string][] = [['low', 'Low', 'Only written in the log, no alert'], ['medium', 'Medium', 'An alert, when there is time'], ['high', 'High', 'An alert, look at it soon'], ['critical', 'Critical', 'The alert comes at once, the check follows']]
const WHEN: [Allowed, string][] = [['allowed', 'Fine'], ['night', 'Not at night'], ['never', 'Never']]
const STAY: [number, string][] = [[0, 'Fine'], [60, '1 minute'], [120, '2 minutes'], [300, '5 minutes']]
type Test = { id: string; name: string; icon: IconName; actor: Actor; night: boolean; text: string; minutes: number[] }
const TESTS: Test[] = [
  { id: 'day', name: 'A person by day', icon: 'person', actor: 'person', night: false, text: 'A person', minutes: [0] },
  { id: 'night', name: 'A person at night', icon: 'moon', actor: 'person', night: true, text: 'A person', minutes: [0] },
  { id: 'stay', name: 'Stays for 5 minutes', icon: 'clock', actor: 'person', night: true, text: 'A person', minutes: [0, 1, 2, 3, 4, 5] },
  { id: 'truck', name: 'A truck at night', icon: 'truck', actor: 'truck', night: true, text: 'A white truck', minutes: [0] },
  { id: 'smoke', name: 'Smoke', icon: 'fire', actor: 'smoke', night: false, text: 'Smoke', minutes: [0] },
]
const hours = Array.from({ length: 24 }, (_, h) => h), two = (n: number) => `${String(n).padStart(2, '0')}:00`

const touring = () => !!document.querySelector('.tour')

/** The rules of an area in one plain sentence. */
function inWords(a: Area) {
  if (a.risk === 'low') return 'Everything here is only written in the log. Nobody is woken up.'
  const about = (who: string, when: Allowed) => (when === 'never' ? `${who} at any time` : when === 'night' ? `${who} at night` : '')
  const all = [about('a person', a.people), about('a vehicle', a.vehicles), a.linger && a.people === 'allowed' ? `a person who stays ${a.linger / 60} minute${a.linger > 60 ? 's' : ''} at night` : ''].filter(Boolean)
  return all.length ? `You get a ${a.risk} alert for ${all.join(', or ')}.` : 'Everything is allowed here. You only hear about real dangers.'
}

/** One hour in the middle of the night, or of the day, as the visitor set it. */
function hourOf(s: MySite, night: boolean) {
  const long = (s.night_to - s.night_from + 24) % 24
  return night ? (s.night_from + Math.floor(long / 2)) % 24 : (s.night_to + Math.floor((24 - long) / 2)) % 24
}

export function Setup() {
  const [site, setSite] = useState<MySite>(() => (touring() ? null : load()) ?? fresh('warehouse'))
  const [chosen, setChosen] = useState<string | null>(() => site.areas[0]?.id ?? null)
  const [adding, setAdding] = useState(false)
  const [test, setTest] = useState<{ what: Test; where: string; report?: Report; error?: string }>()
  const view = useRef<LandView>(undefined), turn = useRef(0)
  const area = site.areas.find((a) => a.id === chosen)
  const change = (next: MySite) => { setSite(next); if (!touring()) save(next) }
  useEffect(() => { // the tour only plays here. After it, the visitor gets the own site back
    const back = () => { const mine = load(); if (mine) { clear(); setSite(mine); setChosen(mine.areas[0]?.id ?? null) } }
    addEventListener('tour-over', back)
    return () => removeEventListener('tour-over', back)
  }, [])
  const edit = (more: Partial<Area>) => { clear(); change({ ...site, areas: site.areas.map((a) => (a.id === chosen ? { ...a, ...more } : a)) }) }
  const clear = () => { turn.current++; setTest(undefined); view.current?.send(null, null, false) }
  const choose = (id: string | null) => { if (id !== chosen) clear(); setChosen(id) }

  function start(land: Land) {
    const next = fresh(land)
    clear()
    change(next)
    setChosen(next.areas[0]?.id ?? null)
    setAdding(land === 'empty')
  }
  function put(x: number, z: number) {
    let n = site.areas.length + 1
    while (site.areas.some((a) => a.name === `Area ${n}`)) n++
    const made: Area = { id: `own-${Date.now()}`, name: `Area ${n}`, x, z, size: 5, people: 'night', vehicles: 'night', linger: 0, risk: 'medium' }
    clear()
    change({ ...site, areas: [...site.areas, made] })
    setChosen(made.id)
    setAdding(false)
  }
  async function run(what: Test) {
    if (!area) return
    const me = ++turn.current, hour = hourOf(site, what.night)
    setTest({ what, where: area.id })
    view.current?.send(area, what.actor, what.night)
    const frames = what.minutes.map((m) => ({ time: `${String(hour).padStart(2, '0')}:${String(m).padStart(2, '0')}`, zone: codes(site.areas).get(area.id)!, description: what.text }))
    const flown = new Promise((r) => setTimeout(r, 900)) // the drone arrives first
    const [answer] = await Promise.all([call<Report>('/api/try', { quick: true, site: forServer(site), frames }).then((report) => ({ report }), (e: Error) => ({ error: e.message })), flown])
    if (turn.current === me) setTest({ what, where: area.id, ...answer })
  }

  return (
    <div className="page board setup">
      <header className="title"><h1>My site</h1><p>Every property is different. Pick your land, click an area, and say what is allowed there.</p></header>
      <div className="landplan">
      <div className="lands" role="group" aria-label="Kind of land">
        {(Object.keys(LANDS) as Land[]).map((l) => <button key={l} aria-pressed={site.land === l} onClick={() => start(l)}><Icon name={LANDS[l].icon} size={34} />{LANDS[l].name}</button>)}
        <p className="nighttime"><Icon name="moon" size={24} />Night is from <select aria-label="Night starts" value={site.night_from} onChange={(e) => { clear(); change({ ...site, night_from: +e.target.value }) }}>{hours.map((h) => <option key={h} value={h}>{two(h)}</option>)}</select> to <select aria-label="Night ends" value={site.night_to} onChange={(e) => { clear(); change({ ...site, night_to: +e.target.value }) }}>{hours.map((h) => <option key={h} value={h}>{two(h)}</option>)}</select></p>
      </div>
      <div className="wide">
        <div className="landside">
          <Model site={site} chosen={chosen} choose={choose} adding={adding} setAdding={setAdding} put={put} move={(id, x, z) => change({ ...site, areas: site.areas.map((a) => (a.id === id ? { ...a, x, z } : a)) })} view={view} />
          {area && (
            <section className="card testing">
              <Bar icon="drone" title={`Test it: ${area.name}`} tone="blue" />
              <div className="outcome" aria-live="polite">
                {!test ? <p className="empty">Click one. The drone flies there, and the real agent decides with your rules.</p>
                  : test.error ? <p className="note bad">{test.error}</p>
                    : !test.report ? <p className="dots" role="status"><i /><i /><i /> The drone is on its way</p>
                      : test.report.alerts.length ? <Alerts alerts={test.report.alerts} />
                        : <p className="calmly"><Icon name="check" size={44} /><span><b>No alert</b>{test.report.events[0] ? `Only written in the log: ${test.report.events[0].text}` : 'Nothing happened.'} ({clock(test.report.frames[0].time)})</span></p>}
              </div>
              <div className="tests">{TESTS.map((t) => <button key={t.id} aria-pressed={test?.what.id === t.id} onClick={() => run(t)}><Icon name={t.icon} size={38} />{t.name}</button>)}</div>
            </section>
          )}
        </div>
        <section className="card arearules" aria-live="polite">
          {area ? (
            <>
              <Bar icon="shield" title="Rules of this area" />
              <label className="called">Name<input key={area.id} maxLength={24} defaultValue={area.name} onChange={(e) => edit({ name: e.target.value.trim() || 'Area' })} /></label>
              <Pick title="How risky is it?" all={RISKS.map(([v, name]) => [v, name])} now={area.risk} set={(risk) => edit({ risk })} kind="risk" hint={RISKS.find(([v]) => v === area.risk)![2]} />
              <Pick title="People" all={WHEN} now={area.people} set={(people) => edit({ people })} />
              <Pick title="Vehicles" all={WHEN} now={area.vehicles} set={(vehicles) => edit({ vehicles })} />
              {area.people === 'allowed' && <Pick title="How long may a person stay at night?" all={STAY} now={area.linger} set={(linger) => edit({ linger })} />}
              <p className="inwords"><Icon name="bell" size={28} /><span>{inWords(area)}</span></p>
              <p className="sizing"><span>Size <input type="range" min={2.5} max={13} step={0.5} value={area.size} aria-label="Size of the area" onChange={(e) => edit({ size: +e.target.value })} /></span><button className="link" onClick={() => { clear(); change({ ...site, areas: site.areas.filter((a) => a.id !== area.id) }); setChosen(site.areas.find((a) => a.id !== area.id)?.id ?? null) }}>Remove this area</button></p>
            </>
          ) : <div className="nothing"><Icon name="land" size={72} /><p><b>{site.areas.length ? 'No area is chosen' : 'There is no area yet'}</b>{site.areas.length ? 'Click an area on the model to see its rules.' : 'Click "Add an area", then click the spot on your land.'}</p></div>}
        </section>
      </div>
      </div>
      <p className="always"><Icon name="lock" size={26} /><span><b>Always on:</b> fire, weapons, break-ins and injuries give an alert everywhere. Nobody can switch that off.</span><span>Your site is saved in this browser only. You can also use it in <a href="#/try">Try it</a>.</span></p>
    </div>
  )
}

function Pick<T extends string | number>({ title, all, now, set, hint, kind = '' }: { title: string; all: [T, string][]; now: T; set: (v: T) => void; hint?: string; kind?: string }) {
  return (
    <fieldset className={`pick ${kind}`}>
      <legend>{title}</legend>
      <div>{all.map(([v, name]) => <button type="button" key={v} className={kind ? String(v) : ''} aria-pressed={v === now} onClick={() => set(v)}>{name}</button>)}</div>
      {hint && <small>{hint}</small>}
    </fieldset>
  )
}

type ModelProps = { site: MySite; chosen: string | null; choose: (id: string | null) => void; adding: boolean; setAdding: (on: boolean) => void; put: (x: number, z: number) => void; move: (id: string, x: number, z: number) => void; view: React.RefObject<LandView | undefined> }
/** The land in 3D. Click an area to choose it, drag the chosen one to move it, drag anywhere else to turn the model. */
function Model({ site, chosen, choose, adding, setAdding, put, move, view }: ModelProps) {
  const canvas = useRef<HTMLCanvasElement>(null), pins = useRef<HTMLDivElement>(null), drag = useRef<{ x: number; y: number; id: string | null; far: number }>(undefined), now = useRef(site)
  const [ready, setReady] = useState(false), [failed, setFailed] = useState(false)
  now.current = site
  useEffect(() => {
    let gone = false
    import('./land').then(({ makeLand }) => {
      if (gone) return
      const made = (view.current = makeLand(canvas.current!))
      made.onDraw(() => {
        for (const pin of (pins.current?.children ?? []) as HTMLCollectionOf<HTMLElement>) {
          const a = now.current.areas.find((x) => x.id === pin.dataset.id)
          if (!a) continue
          const p = made.at(a.x, 5.2, a.z)
          pin.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`
        }
      })
      setReady(true)
    }).catch(() => setFailed(true))
    return () => { gone = true; view.current?.stop(); view.current = undefined }
  }, [view])
  useEffect(() => { if (ready) view.current?.show(site.land) }, [ready, site.land, view])
  useEffect(() => { if (ready) view.current?.areas(site.areas, chosen) }, [ready, site.areas, chosen, view])

  const spot = (e: PointerEvent) => { const r = canvas.current!.getBoundingClientRect(); return view.current?.pick((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height) }
  const down = (e: PointerEvent) => { const p = spot(e); drag.current = { x: e.clientX, y: e.clientY, id: p?.id === chosen ? chosen : null, far: 0 }; canvas.current!.setPointerCapture(e.pointerId) }
  const moved = (e: PointerEvent) => {
    const d = drag.current
    if (!d) return
    d.far += Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y)
    if (d.far > 6) {
      const p = d.id ? spot(e) : null
      if (d.id && p?.ground) move(d.id, Math.round(p.ground[0] * 2) / 2, Math.round(p.ground[1] * 2) / 2)
      else if (!d.id) view.current?.turn((d.x - e.clientX) * 0.006)
    }
    d.x = e.clientX
    d.y = e.clientY
  }
  const up = (e: PointerEvent) => {
    const d = drag.current
    drag.current = undefined
    if (!d || d.far > 6) return
    const p = spot(e)
    if (adding && p?.ground) put(...p.ground)
    else if (p?.id) choose(p.id)
  }
  return (
    <section className="card map myland">
      <div className={`ground ${adding ? 'adding' : ''}`}>
        {failed ? <p className="note bad">This browser cannot show 3D. You can still choose the areas by their names.</p> : <canvas ref={canvas} onPointerDown={down} onPointerMove={moved} onPointerUp={up} onPointerCancel={() => { drag.current = undefined }} role="img" aria-label="Your land in 3D with its areas" />}
        <div className={failed ? 'pins still' : 'pins'} ref={pins}>{site.areas.map((a) => <button key={a.id} data-id={a.id} className={`tier ${a.risk}`} aria-pressed={a.id === chosen} onClick={() => choose(a.id)}>{a.name}</button>)}</div>
        <p>{adding ? 'Now click the spot on your land.' : 'Click an area. Drag it to move it. Drag the land to turn it.'}</p>
        {site.areas.length < 12 && <button className={adding ? 'addarea on' : 'main addarea'} onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : '+ Add an area'}</button>}
      </div>
    </section>
  )
}
