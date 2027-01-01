import type { IconName } from './icons'

/** The visitor's own property: which land, which areas, and what is allowed there. It stays in this browser, because there is no sign-in. */
export type Land = 'warehouse' | 'farm' | 'solar' | 'building' | 'empty'
export type Risk = 'low' | 'medium' | 'high' | 'critical'
export type Allowed = 'allowed' | 'night' | 'never'
export type Area = { id: string; name: string; x: number; z: number; size: number; people: Allowed; vehicles: Allowed; linger: number; risk: Risk }
export type MySite = { land: Land; areas: Area[]; night_from: number; night_to: number }

const area = (name: string, x: number, z: number, size: number, people: Allowed, vehicles: Allowed, linger: number, risk: Risk): Area => ({ id: name, name, x, z, size, people, vehicles, linger, risk })
/** A good start for each kind of land. Everything can be changed. */
export const LANDS: Record<Land, { name: string; icon: IconName; areas: Area[] }> = {
  warehouse: { name: 'Warehouse', icon: 'house', areas: [area('Main gate', 7, 19, 4.5, 'allowed', 'night', 120, 'high'), area('Garage', 15, -4, 4.5, 'night', 'night', 0, 'medium'), area('Fence', 24, 4, 4, 'never', 'never', 0, 'high'), area('Storage', -18, 9, 6.5, 'never', 'allowed', 0, 'critical')] },
  farm: { name: 'Farm', icon: 'field', areas: [area('Corn field', -15, -10, 8, 'night', 'night', 0, 'low'), area('Barn', 18, -11, 7, 'night', 'night', 0, 'high'), area('Animals', 19, 13, 6.5, 'night', 'never', 0, 'high'), area('Farm road', 3, 14, 4, 'allowed', 'night', 300, 'medium')] },
  solar: { name: 'Solar park', icon: 'sun', areas: [area('Solar panels', -8, -6, 12, 'never', 'never', 0, 'high'), area('Battery house', 22, -11, 6, 'never', 'night', 0, 'critical'), area('Service road', -10, 16, 4, 'night', 'night', 300, 'medium')] },
  building: { name: 'Building site', icon: 'crane', areas: [area('New house', -11, -8, 9.5, 'night', 'never', 0, 'high'), area('Open pit', 18, -8, 7.5, 'never', 'never', 0, 'critical'), area('Material', -18, 9, 6, 'night', 'night', 120, 'medium'), area('Site office', 20, 8, 5, 'night', 'allowed', 0, 'low')] },
  empty: { name: 'Empty land', icon: 'land', areas: [] },
}
export const fresh = (land: Land): MySite => ({ land, areas: LANDS[land].areas.map((a) => ({ ...a })), night_from: 22, night_to: 6 })

const KEY = 'my-site'
export function load(): MySite | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as MySite | null
    return s && s.land in LANDS && Array.isArray(s.areas) && s.areas.every((a) => a.id && a.name && Number.isFinite(a.x) && Number.isFinite(a.z)) ? s : null
  } catch { return null }
}
export function save(site: MySite) { try { localStorage.setItem(KEY, JSON.stringify(site)) } catch { /* it still works until the page is closed */ } }

/** The names as the server wants them: small letters, no spaces, each only once. */
export function codes(areas: Area[]): Map<string, string> {
  const out = new Map<string, string>(), used = new Set<string>()
  for (const a of areas) {
    const base = a.name.normalize('NFD').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^[^a-z]+|_+$/g, '').slice(0, 26) || 'area'
    let code = base
    for (let n = 2; used.has(code); n++) code = `${base}_${n}`
    used.add(code)
    out.set(a.id, code)
  }
  return out
}
export function forServer(s: MySite) {
  const code = codes(s.areas)
  return { night_from: s.night_from, night_to: s.night_to, areas: s.areas.map((a) => ({ id: code.get(a.id)!, people: a.people, vehicles: a.vehicles, linger: a.linger, risk: a.risk, x: a.x * 3, y: a.z * 3 })) }
}
