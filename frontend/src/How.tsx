import { percent, useData } from './api'
import { Head, Panel, Reveal, Scene, State } from './parts'

type Results = {
  zoom: { clip: string; frames: number; people_whole: number; people_parts: number; vehicles_whole: number; vehicles_parts: number }[]
  check: { looked_at: number; right: number; note: string }
  alerts: { before: number; after: number; wrong: number }
  policies: { name: string; missed: number; false_alarms: number; asked: number }[]
}
const STEPS = [
  ['1', 'Watch', 'One frame a second. A detector finds people and vehicles, and each frame gets its time and place.'],
  ['2', 'Remember', 'Every frame, object and visit is stored, so a returning truck is noticed.'],
  ['3', 'Look again', 'If a sighting is unclear and would matter, a trained policy picks: zoom in, fly closer, decide, or ask a human.'],
  ['4', 'Stay safe', 'Fixed limits for battery, height and number of looks come first. The policy only sees what is allowed.'],
  ['5', 'Alert', 'Fixed rules decide, never the AI. Smoke, weapons and break-ins alert before any second look.'],
  ['6', 'Explain', 'AI says what a zoomed picture shows, and answers questions using only what was recorded.'],
]

export function How({ rest: _ }: { rest: string[] }) {
  const { data: r, error } = useData<Results>('/api/results')
  return (
    <>
      <Head title="How it works" lead="Most systems analyse what the drone saw. SecondLook also decides where it should look next."><Scene /></Head>
      <ol className="steps">{STEPS.map(([n, name, text], i) => <Reveal key={n} i={i}><span aria-hidden="true">{n}</span><h2>{name}</h2><p>{text}</p></Reveal>)}</ol>
      {!r ? <State error={error} /> : (
        <div className="two">
          <Panel title="Does zooming help?" hint="Real drone video. Average number found in a frame, looking at the whole picture or part by part.">
            <div className="scroll"><table>
              <thead><tr><th>Video</th><th>People, whole</th><th>People, zoomed</th><th>Vehicles, whole</th><th>Vehicles, zoomed</th></tr></thead>
              <tbody>{r.zoom.map((z) => <tr key={z.clip}><th>{z.clip}</th><td>{z.people_whole}</td><td><b>{z.people_parts}</b></td><td>{z.vehicles_whole}</td><td><b>{z.vehicles_parts}</b></td></tr>)}</tbody>
            </table></div>
            <p>{r.check.note}</p>
          </Panel>
          <Panel title="Does looking again help?" hint="In a simulator with assumed numbers, not on a real drone.">
            <div className="scroll"><table>
              <thead><tr><th>How it decides</th><th>Real threats missed</th><th>False alarms</th><th>Asks a human</th></tr></thead>
              <tbody>{r.policies.map((p) => <tr key={p.name}><th>{p.name}</th><td>{percent(p.missed)}</td><td>{percent(p.false_alarms)}</td><td>{percent(p.asked)}</td></tr>)}</tbody>
            </table></div>
            <p>Looking again is the big win. Training adds only a little over a well-tuned handwritten rule, and both raise more false alarms than the careful one.</p>
            <p>On the real videos, watching first, zooming and grouping took the alerts from {r.alerts.before} to <b>{r.alerts.after}</b>. One of them is still wrong: roof equipment reported as a person.</p>
          </Panel>
          <Panel title="What is real here?">
            <ul className="plain"><li><b>Real:</b> the drone video, the detections, the zoomed pictures and every alert decision.</li><li><b>Simulated:</b> telemetry, site rules, text scenarios and the training of the policy.</li><li><b>Prepared earlier:</b> the videos were analysed on a laptop. This website runs the memory, rules, search and questions.</li></ul>
          </Panel>
          <Panel title="Limits">
            <ul className="plain"><li>People can be missed, above all when they are small, in a crowd or in shade.</li><li>A returning vehicle is called "likely the same", because looks alone cannot prove it.</li><li>No faces are recognised and nobody is named.</li><li>A recorded video cannot fly closer, so there the agent can only zoom.</li></ul>
          </Panel>
        </div>
      )}
    </>
  )
}
