export type Obj = { type: string; name: string; zone: string; score: number; belief: number; box: [number, number, number, number] | null }
export type Frame = {
  id: string; site: string; drone: string; time: string; zone: string; x: number; y: number; altitude: number; battery: number
  description: string; second: number | null; image: string | null; objects: Obj[]
}
export type Alert = { id: number; time: string; zone: string; rule: string; level: 'critical' | 'high' | 'medium'; status: string; text: string; advice: string; frame: string; last_time: string; drone: string }
export type LogEvent = { id: number; time: string; zone: string; text: string; frame: string }
export type Look = {
  id: number; frame: string; step: number; action: 'zoom' | 'fly_closer' | 'compare' | 'decide' | 'ask_human'; reason: string; before: number; after: number
  seen: string | null; zone: string; image_before: string | null; image_after: string | null; drone: string; seconds: number; options: string | null
}
export type Option = { drone: string; metres: number; seconds: number; battery: number; blocked: string }
export type Report = { frames: Frame[]; events: LogEvent[]; alerts: Alert[]; looks: Look[]; read_by?: string }
export type SourceCard = { id: string; kind: 'text' | 'video'; title: string; about: string; alerts: number; image: string | null }
export type Source = Report & SourceCard & {
  video: string | null; restricted: string[]; summary: { text: string; by: string }; captions: Record<string, { text: string; concern: string; by: string }>
}
export type Found = Frame & { source: string; title: string }
export type Rec = { id: string; kind: 'alert' | 'log' | 'check' | 'frame'; site: string; time: string; zone: string; text: string; frame: string }
export type FoundAll = { frames: Found[]; total: number; words: string[]; when: [string, string] | null; near: boolean }
export type Action = { name: string; to: string }
export type Program = { code: string; worked: boolean; result: string }
export type Chatted = { answer: string; records: Rec[]; actions: Action[]; programs: Program[]; by: string }
