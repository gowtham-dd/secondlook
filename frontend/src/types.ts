export type Obj = { type: string; name: string; zone: string; score: number; belief: number; box: [number, number, number, number] | null }
export type Frame = {
  id: string; site: string; time: string; zone: string; x: number; y: number; altitude: number; battery: number
  description: string; second: number | null; image: string | null; objects: Obj[]
}
export type Alert = { id: number; time: string; zone: string; rule: string; level: 'critical' | 'high' | 'medium'; status: string; text: string; advice: string; frame: string; last_time: string }
export type LogEvent = { id: number; time: string; zone: string; text: string; frame: string }
export type Look = {
  id: number; frame: string; step: number; action: 'zoom' | 'fly_closer' | 'decide' | 'ask_human'; reason: string; before: number; after: number
  seen: string | null; zone: string; image_before: string | null; image_after: string | null
}
export type Report = { frames: Frame[]; events: LogEvent[]; alerts: Alert[]; looks: Look[] }
export type SourceCard = { id: string; kind: 'text' | 'video'; title: string; about: string; alerts: number; image: string | null }
export type Source = Report & SourceCard & {
  video: string | null; restricted: string[]; summary: { text: string; by: string }; captions: Record<string, { text: string; concern: string; by: string }>
}
export type Found = Frame & { source: string; title: string }
export type Rec = { id: string; kind: 'alert' | 'log' | 'check'; site: string; time: string; zone: string; text: string; frame: string }
export type Reply = { answer: string; records: Rec[]; by: string }
