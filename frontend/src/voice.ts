import { visitor } from './api'
import type { Action, Program, Rec } from './types'

export type Heard = { type: 'you' | 'agent'; text: string } | { type: 'ran'; program: Program; actions: Action[]; records: Rec[] } | { type: 'turn' } | { type: 'interrupted' }
type On = { message: (m: Heard) => void; ready: () => void; end: (why: string) => void }
export type Line = { stop: () => void; level: () => { mic: number; voice: number } }

/** Talks with the assistant: the microphone goes to our server, and its voice comes back and is played without gaps. */
export async function talk(at: string, on: On): Promise<Line> {
  const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } })
  const sound = new AudioContext()
  let over = false, ready = false, next = 0
  const early: ArrayBuffer[] = [] // the last 4 seconds, said while the line was still opening
  const playing = new Set<AudioBufferSourceNode>()
  const line = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/voice?at=${encodeURIComponent(at.slice(0, 200))}&me=${visitor}`)
  line.binaryType = 'arraybuffer'
  const end = (why: string) => {
    if (over) return
    over = true
    mic.getTracks().forEach((t) => t.stop())
    sound.close()
    line.close()
    on.end(why)
  }
  const meter = () => { const m = sound.createAnalyser(); m.fftSize = 256; return m }
  const heard = meter(), said = meter()
  said.connect(sound.destination)
  const loud = (m: AnalyserNode) => { const a = new Uint8Array(m.fftSize); m.getByteTimeDomainData(a); return Math.min(1, Math.max(...a.map((x) => Math.abs(x - 128))) / 70) }
  const quiet = () => { playing.forEach((p) => p.stop()); playing.clear(); next = 0 }

  line.onmessage = (e) => {
    if (e.data instanceof ArrayBuffer) {
      const samples = new Int16Array(e.data), piece = sound.createBuffer(1, samples.length, 24000), to = piece.getChannelData(0)
      samples.forEach((x, i) => { to[i] = x / 32768 })
      const player = sound.createBufferSource()
      player.buffer = piece
      player.connect(said)
      next = Math.max(next, sound.currentTime + 0.05)
      player.start(next)
      next += piece.duration
      playing.add(player)
      player.onended = () => playing.delete(player)
      return
    }
    const m = JSON.parse(e.data)
    if (m.type === 'ready') { ready = true; on.ready() }
    else if (m.type === 'end') end(m.why)
    else { if (m.type === 'interrupted') quiet(); on.message(m) }
  }
  line.onclose = () => end(ready ? 'The voice connection was lost. You can still type.' : 'Voice could not be started. You can still type.')
  try {
    await sound.audioWorklet.addModule('/mic.js')
    if (over) throw new Error()
    const pieces = new AudioWorkletNode(sound, 'mic', { numberOfOutputs: 0 }), source = sound.createMediaStreamSource(mic)
    source.connect(heard)
    source.connect(pieces)
    pieces.port.onmessage = (e) => {
      early.push(e.data)
      if (ready && line.readyState === line.OPEN) early.splice(0).forEach((piece) => line.send(piece))
      else if (early.length > 50) early.shift()
    }
  } catch { end('This browser cannot use the microphone here. You can still type.') }
  return { stop: () => end(''), level: () => (over ? { mic: 0, voice: 0 } : { mic: loud(heard), voice: loud(said) }) }
}
