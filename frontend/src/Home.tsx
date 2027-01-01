import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { percent, useData } from './api'
import { openChat } from './Chat'
import { Clouds, Icon, type IconName } from './icons'
import { Bar, Reveal, Tilt } from './parts'
import { useWorld } from './useWorld'

type Pair = { before: string; after: string; first: number; then: number; seen: string; icon: IconName; real: boolean }
type Results = {
  alerts: { before: number; after: number; wrong: number }
  separation: { name: string; value: number }[]
  check: { looked_at: number; gemini: number }
  policies: { name: string; missed: number; false_alarms: number; asked: number }[]
  pairs: Pair[]
}

export function Home({ rest: _ }: { rest: string[] }) {
  const { data: r } = useData<Results>('/api/results')
  const [canvas, world, failed] = useWorld(false)
  const flight = useRef<HTMLDivElement>(null)
  const [stop, setStop] = useState(0)
  useEffect(() => {
    let first = true
    const moved = () => {
      const all = flight.current!, one = all.scrollHeight / 7, here = scrollY - all.offsetTop
      const progress = Math.max(0, Math.min(6, (here - (one - innerHeight) / 2) / one))
      world?.go(progress, first)
      first = false
      setStop(Math.round(progress))
    }
    moved()
    addEventListener('scroll', moved, { passive: true })
    return () => removeEventListener('scroll', moved)
  }, [world])
  const jump = (i: number) => scrollTo({ top: i === 0 ? 0 : flight.current!.offsetTop + (i * flight.current!.scrollHeight) / 7 + (flight.current!.scrollHeight / 7 - innerHeight) / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  return (
    <div className="home">
      <div className={failed ? 'flight flat' : 'flight'} ref={flight}>
        <div className="sky">{failed ? <img src="/world.jpg" alt="" /> : <canvas ref={canvas} aria-hidden="true" />}
          <nav className="stops" aria-label="Story">
            {['Start', 'The problem', 'Look again', 'Choose safely', 'Remember', 'Alert', 'Result'].map((name, i) => <button key={name} aria-current={i === stop ? 'step' : undefined} aria-label={name} title={name} onClick={() => jump(i)} />)}
          </nav>
        </div>

        <Chapter side="left" bare>
          <h1>The drone that looks twice</h1>
          <p className="lead">It checks what it saw before it wakes you up.</p>
          <p className="actions"><a className="main" href="#/live">Watch it live</a><a href="#/dashboard">Dashboard</a><button onClick={() => jump(1)}>See the story</button></p>
        </Chapter>
        <Chapter side="right" icon="eye" tone="blue" title="Can you spot the person?"><Spot alerts={r?.alerts.before ?? 69} /></Chapter>
        <Chapter side="left" icon="zoom" title="So it looks again">{r && <Compare pairs={r.pairs} />}</Chapter>
        <Chapter side="right" icon="shield" tone="green" title="It picks a safe next move"><Choose /></Chapter>
        <Chapter side="left" icon="memory" tone="orange" title="It remembers who came back"><Remember /></Chapter>
        <Chapter side="right" icon="bell" tone="red" title="Fixed rules raise the alarm"><Alarm /></Chapter>
        <Chapter side="middle" icon="check" tone="green" title="Fewer alarms, same watch">{r && <Fewer {...r.alerts} />}</Chapter>
      </div>

      {r && <Proof r={r} />}
      <Layers />
      <Scale />
      <Honest />
      <Doors />
    </div>
  )
}

const Chapter = ({ side, title, icon, tone, bare, children }: { side: 'left' | 'right' | 'middle'; title?: string; icon?: IconName; tone?: string; bare?: boolean; children: ReactNode }) => (
  <section className={`chapter ${side}`}>{bare ? <div className="hero">{children}</div> : <Tilt className="slab"><Bar icon={icon!} title={title!} tone={tone} />{children}</Tilt>}</section>
)

/** The person is drawn to scale: 34 of 2,160 pixels. */
function Spot({ alerts }: { alerts: number }) {
  return (
    <>
      <figure className="spot">
        <svg viewBox="0 0 384 216" role="img" aria-label="A whole 4K picture with one person in it, drawn to scale">
          <rect width="384" height="216" fill="#cfd8c0" /><path d="M0 150 384 60v34L0 190z" fill="#dcd8e6" /><path d="M40 20h110v60H40z" fill="#f4f0ea" /><path d="M40 80h110v9H40z" fill="#9a94bb" />
          <path d="M290 130h16v8h-16zM320 122h16v8h-16z" fill="#1585c0" /><g fill="#4f8f4a"><circle cx="200" cy="30" r="10" /><circle cx="224" cy="24" r="8" /><circle cx="70" cy="196" r="10" /><circle cx="350" cy="190" r="12" /></g>
          <path d="M251 99h1.4v3.4H251z" fill="#d9660a" /><circle className="ping" cx="251.7" cy="100.7" r="9" fill="none" stroke="#c9261e" strokeWidth="1.6" />
        </svg>
        <figcaption><b>34</b> of 2,160 pixels tall</figcaption>
      </figure>
      <div className="equals"><Icon name="bell" size={40} /><p><b className="big">{alerts}</b> alarms in 90 seconds of real video, if it trusts every first look</p></div>
    </>
  )
}

function Compare({ pairs }: { pairs: Pair[] }) {
  const [n, setN] = useState(0)
  const [cut, setCut] = useState(50)
  const p = pairs[n]
  return (
    <>
      <div className="compare" style={{ '--cut': `${cut}%` } as CSSProperties}>
        <img src={p.after} alt={`Zoomed in: ${p.seen}`} /><img className="top-half" src={p.before} alt="First view from the drone" />
        <input type="range" min="0" max="100" value={cut} onChange={(e) => setCut(+e.target.value)} aria-label="Compare the first view with the zoomed view" />
        <span>first view</span><span>zoomed</span>
      </div>
      <div className="dials">
        <Dial value={p.first} label="sure at first" />
        <Icon name="zoom" size={40} />
        <Dial value={p.then} label="sure it is a person" key={n} />
        <p className={p.real ? 'verdict real' : 'verdict'}><Icon name={p.real ? 'bell' : 'check'} size={34} />{p.seen}</p>
      </div>
      <div className="tabs">{pairs.map((x, i) => <button key={x.seen} aria-pressed={i === n} onClick={() => setN(i)}><Icon name={x.icon} size={22} />{x.real ? 'Real' : 'Harmless'}</button>)}</div>
    </>
  )
}

const Dial = ({ value, label }: { value: number; label: string }) => (
  <figure className="dial"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="40" /><circle className="arc" cx="50" cy="50" r="40" pathLength="100" strokeDasharray={`${value * 100} 100`} /></svg><b>{percent(value)}</b><figcaption>{label}</figcaption></figure>
)

const MOVES: [IconName, string, number][] = [['zoom', 'Zoom', 0.1], ['closer', 'Fly closer', 1], ['ask', 'Ask a human', 2], ['check', 'Decide', 0]]
/** The real safety limit: at 30% battery or less the drone may not fly closer. */
function Choose() {
  const [battery, setBattery] = useState(80)
  const low = battery <= 30
  return (
    <>
      <ul className="moves">
        {MOVES.map(([icon, name, cost]) => {
          const shut = low && icon === 'closer'
          return <li key={name} className={shut ? 'shut' : ''}><Icon name={shut ? 'lock' : icon} size={52} /><b>{name}</b><span className="coins" aria-label={`Cost ${cost}`}>{Array.from({ length: Math.ceil(cost) }, (_, i) => <i key={i} className={cost < 1 ? 'part' : ''} />)}</span></li>
        })}
      </ul>
      <label className="charge"><Icon name="battery" size={36} /><span>Battery <b>{battery}%</b></span><input type="range" min="5" max="100" value={battery} onChange={(e) => setBattery(+e.target.value)} /></label>
      <p className="tag">{low ? 'Too low to fly closer. Zoom still works.' : 'Coins are the cost, and a zoom costs a tenth of one. Drag the battery to 30% and see what locks.'}</p>
    </>
  )
}

function Remember() {
  return (
    <div className="day">
      <svg viewBox="0 0 400 120" aria-hidden="true"><path d="M153 62C153 4 200 4 200 62" /></svg>
      <ol>{[0, 6, 12, 18, 24].map((h) => <li key={h} style={{ left: `${(h / 24) * 100}%` }}>{h}:00</li>)}</ol>
      {[['09:10', 9.17], ['12:00', 12]].map(([t, h]) => <p key={t} style={{ left: `${(+h / 24) * 100}%` }}><Icon name="truck" size={46} /><b>{t}</b></p>)}
      <p className="tag">Blue Ford F150. Likely the same truck, 2 visits today.</p>
    </div>
  )
}

const Alarm = () => (
  <>
    <ul className="sum">
      <li><Icon name="person" size={54} /><b>Person</b></li><li className="sign">+</li><li><Icon name="moon" size={54} /><b>Night</b></li><li className="sign">+</li><li><Icon name="clock" size={54} /><b>2 minutes</b></li>
    </ul>
    <p className="siren"><Icon name="bell" size={44} /><span>Person loitering at main gate<b>00:01</b></span></p>
    <p className="tag">AI never decides an alarm. The same event always gives the same alert.</p>
  </>
)

function Fewer({ before, after, wrong }: { before: number; after: number; wrong: number }) {
  return (
    <div className="fewer">
      <p><b className="big">{before}</b><Icon name="zoom" size={44} /><b className="big new">{after}</b></p>
      <ul aria-label={`${before} alerts became ${after}. ${wrong} of them is still wrong.`}>{Array.from({ length: before }, (_, i) => <li key={i} className={i < after - wrong ? 'on' : i < after ? 'on wrong' : ''} style={{ '--i': i } as CSSProperties} />)}</ul>
      <p className="key"><span className="on">real</span><span className="on wrong">still wrong</span><span>gone</span></p>
    </div>
  )
}

const Proof = ({ r }: { r: Results }) => (
  <section className="band cream">
    <i className="ridge" />
    <h2>Does a second look really help?</h2>
    <div className="boards">
      <Tilt className="slab">
        <Bar icon="person" title="People or things?" tone="blue" />
        <ul className="meters">{r.separation.map((s, i) => <li key={s.name}><span>{s.name}</span><i><u style={{ width: `${(s.value - 0.5) * 200}%` }} className={i === r.separation.length - 1 ? 'best' : ''} /></i><b>{s.value.toFixed(2)}</b></li>)}</ul>
        <p className="ends"><span>0.5 guessing</span><span>1.0 perfect</span></p>
      </Tilt>
      <Tilt className="slab">
        <Bar icon="eye" title={`${r.check.gemini} of ${r.check.looked_at} right`} tone="green" />
        <ul className="eighty" aria-hidden="true">{Array.from({ length: r.check.looked_at }, (_, i) => <li key={i} className={i < r.check.gemini ? '' : 'miss'} />)}</ul>
        <p className="ends">Gemini as the second pair of eyes. Checked by another AI, not yet by a person.</p>
      </Tilt>
      <Tilt className="slab">
        <Bar icon="shield" title="Real threats missed" tone="red" />
        <ul className="towers">{r.policies.filter((p) => p.name !== 'Handwritten rule').map((p) => <li key={p.name}><b>{(p.missed * 100).toFixed(1)}%</b><i style={{ height: `${Math.max(2, p.missed * 100)}%` }} /><span>{p.name.replace('Handwritten rule, tuned', 'Tuned rule').replace('Trained policy (RL)', 'Trained (RL)')}</span></li>)}</ul>
        <p className="ends">In a simulator with assumed numbers. Training only just beats a tuned rule.</p>
      </Tilt>
    </div>
  </section>
)

const LAYERS: [IconName, string, string, string][] = [
  ['drone', 'See', 'Detector finds people and vehicles', 'blue'], ['memory', 'Remember', 'Every frame, place and visit', 'paper'], ['zoom', 'Look again', 'Trained policy inside safety limits', 'yellow'],
  ['shield', 'Judge', 'Fixed rules, never AI', 'orange'], ['chart', 'Tell', 'Dashboard, search and answers', 'green'],
]
/** The system as a stack of plates that opens while you scroll. */
function Layers() {
  const [open, setOpen] = useState(2)
  return (
    <section className="band blue">
      <i className="ridge" />
      <Clouds />
      <h2>Inside the machine</h2>
      <div className="machine">
        <div className="stack" aria-hidden="true">{LAYERS.map(([icon, , , tone], i) => <div key={icon} className={`plate ${tone} ${i === open ? 'open' : ''}`} style={{ '--n': i } as CSSProperties} onPointerEnter={() => setOpen(i)}><Icon name={icon} size={88} /></div>)}</div>
        <ol>{LAYERS.map(([icon, name, text], i) => <li key={name}><button aria-pressed={i === open} onClick={() => setOpen(i)} onPointerEnter={() => setOpen(i)}><Icon name={icon} size={38} /><span><b>{name}</b>{text}</span></button></li>)}</ol>
      </div>
    </section>
  )
}

const Scale = () => (
  <section className="band yellow">
    <i className="ridge" />
    <h2>From one site to a thousand</h2>
    <ul className="cubes">
      {[['1 site', '14,400', 'one small server', 1], ['100 sites', '1.4 million', 'queue and GPU workers', 2], ['1,000 sites', '14 million', 'the same agent, split by site', 3]].map(([sites, frames, how, n]) => (
        <li key={sites}><div className={`pile p${n}`} aria-hidden="true">{Array.from({ length: [1, 8, 27][+n - 1] }, (_, i) => { const s = +n; return <i key={i} style={{ '--x': i % s, '--y': Math.floor(i / (s * s)), '--z': Math.floor(i / s) % s } as CSSProperties}><u /><u /><u /></i> })}</div><b>{sites}</b><span className="big">{frames}</span><span>frames a day</span><em>{how}</em></li>
      ))}
    </ul>
    <p className="ends">Assumed: 4 hours of flying a day, 1 frame a second. Today it runs the first step.</p>
  </section>
)

const Honest = () => (
  <section className="band cream">
    <i className="ridge" />
    <h2>What is real, and what is not</h2>
    <div className="truth">
      {([['Real', 'real', [['play', '4K drone video'], ['person', 'What it found'], ['zoom', 'Zoomed pictures'], ['chip', 'Gemini answers']]], ['Simulated', 'fake', [['battery', 'Battery and height'], ['shield', 'Site rules'], ['truck', 'Text scenarios'], ['memory', 'Training of the policy']]], ['Not yet', 'later', [['vent', 'One roof alarm is still wrong'], ['drone', 'Live flying'], ['fire', 'Fire in real pictures'], ['lock', 'Sign-in']]]] as [string, string, [IconName, string][]][]).map(([name, kind, all]) => (
        <div key={name} className={kind}><h3>{name}</h3><ul>{all.map(([icon, text], i) => <Reveal key={text} i={i}><Icon name={icon} size={44} /><span>{text}</span></Reveal>)}</ul></div>
      ))}
    </div>
  </section>
)

const Door = ({ icon, name, text }: { icon: IconName; name: string; text: string }) => <><span className="stand"><Icon name={icon} size={76} /></span><b>{name}</b><span>{text}</span></>

const Doors = () => (
  <section className="band night">
    <i className="ridge" />
    <Clouds tone="#24355c" />
    <h2>Your turn</h2>
    <div className="doors">
      {([['live', 'live', 'Live', 'Follow a night patrol'], ['dashboard', 'chart', 'Dashboard', 'The whole site at a glance'], ['watch', 'play', 'Replay', 'Watch the agent work'], ['', 'mic', 'Ask or talk', 'The assistant does it for you']] as [string, IconName, string, string][]).map(([to, icon, name, text]) => (
        <Tilt key={name}>{to ? <a className="door" href={`#/${to}`}><Door icon={icon} name={name} text={text} /></a> : <button className="door" onClick={() => openChat()}><Door icon={icon} name={name} text={text} /></button>}</Tilt>
      ))}
    </div>
  </section>
)
