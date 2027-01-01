/** The site in 3D: a clay model with a drone. The home page flies through it, the dashboard shows it as a map. */
import {
  AmbientLight, BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, Group, HemisphereLight, EdgesGeometry, IcosahedronGeometry, InstancedMesh, LineBasicMaterial, LineSegments, MathUtils, Matrix4, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, PCFShadowMap, PerspectiveCamera, PointLight, RingGeometry, Scene, Vector3, WebGLRenderer,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { COLOURS, MARK } from './icons'

export type V3 = [number, number, number]
/** One stop of the flight: where the camera and the drone are, what colour the sky has, and on which side the words stand. */
export type Stop = { eye: V3; at: V3; drone: V3; sky: string; side: -1 | 0 | 1; beam?: number; night?: number }

export const STOPS: Stop[] = [
  { eye: [50, 38, 60], at: [1, 1, 1], drone: [13, 15, 13], sky: '#8cc8de', side: -1, beam: 0.25 },
  { eye: [20, 58, 26], at: [14, 0, 2], drone: [17, 24, 8], sky: '#8cc8de', side: 1, beam: 0.35 },
  { eye: [35, 9, 19], at: [24, 3.3, 4], drone: [22, 6.4, 6], sky: '#f2c202', side: -1, beam: 0.9 },
  { eye: [-16, 14, 28], at: [-2, 8.5, 8], drone: [-2, 9.5, 8], sky: '#e9e3d2', side: 1, beam: 0.3 },
  { eye: [30, 12, 12], at: [15, 2, -5], drone: [9, 11, -2], sky: '#f08a3c', side: -1, beam: 0.3 },
  { eye: [-3, 8, 38], at: [7, 2.5, 19], drone: [3, 9, 17], sky: '#101c38', side: 1, beam: 0.9, night: 1 },
  { eye: [-40, 44, 54], at: [0, 0, 2], drone: [-2, 3, 8], sky: '#8cc8de', side: 0, beam: 0 },
]
export const PLACES: Record<string, V3> = { main_gate: [7, 5, 18], garage: [15, 7.5, -8], fence: [26, 4.5, 4], storage: [-19, 10.5, 9] }

export const CLAY = '#f4f0ea', STONE = '#dcd8e6', YELLOW = '#f2c202', BLUE = '#1585c0', BROWN = '#43241a', ORANGE = '#d9660a', GREEN = '#4f8f4a'
/** Where the drone hovers to look at a place. */
const HOVER: Record<string, V3> = { main_gate: [9, 8.5, 17], garage: [12.5, 11, 0], fence: [22.5, 8.5, 7.5], storage: [-13, 12.5, 11] }
export const box = new BoxGeometry(1, 1, 1)
const paints = new Map<string, MeshLambertMaterial>()
export const paint = (c: string) => paints.get(c) ?? (paints.set(c, new MeshLambertMaterial({ color: c, flatShading: true })), paints.get(c)!)

export function add(to: Group, geometry: BufferGeometry, color: string, at: V3, size: V3 = [1, 1, 1], turn: V3 = [0, 0, 0]) {
  const m = new Mesh(geometry, paint(color))
  m.position.set(...at)
  m.scale.set(...size)
  m.rotation.set(...turn)
  m.castShadow = m.receiveShadow = true
  to.add(m)
  return m
}
/** A block that stands on the ground. */
export const block = (to: Group, color: string, x: number, z: number, w: number, h: number, d: number, y = 0) => add(to, box, color, [x, y + h / 2, z], [w, h, d])

export function many(to: Group, geometry: BufferGeometry, color: string, places: { at: V3; size?: V3; turn?: number }[]) {
  const all = new InstancedMesh(geometry, paint(color), places.length), m = new Matrix4(), s = new Matrix4()
  places.forEach(({ at, size = [1, 1, 1], turn = 0 }, i) => all.setMatrixAt(i, m.makeRotationY(turn).setPosition(...at).multiply(s.makeScale(...size))))
  all.castShadow = all.receiveShadow = true
  to.add(all)
}

export function person(shirt: string, trousers = BROWN) {
  const g = new Group()
  block(g, trousers, -0.17, 0, 0.26, 0.8, 0.3)
  block(g, trousers, 0.17, 0, 0.26, 0.8, 0.3)
  block(g, shirt, 0, 0, 0.72, 0.85, 0.4, 0.8)
  block(g, shirt, -0.47, 0, 0.2, 0.75, 0.26, 0.85)
  block(g, shirt, 0.47, 0, 0.2, 0.75, 0.26, 0.85)
  block(g, '#e8b48c', 0, 0, 0.5, 0.5, 0.46, 1.68)
  block(g, BROWN, 0, -0.02, 0.56, 0.2, 0.52, 2.1)
  return g
}

export function car(color: string, truck = false) {
  const g = new Group(), long = truck ? 5 : 3.8
  block(g, color, 0, 0, long, 0.8, 1.8, 0.45)
  block(g, color, truck ? 0.35 : -0.2, 0, truck ? 1.7 : 2, 0.8, 1.6, 1.25)
  block(g, '#2c3b55', truck ? 0.35 : -0.2, 0, truck ? 1.74 : 2.04, 0.45, 1.64, 1.4)
  if (truck) block(g, '#243049', -1.55, 0, 1.7, 0.1, 1.5, 1.22)
  for (const x of [-long / 3.2, long / 3.2]) for (const z of [-0.85, 0.85]) add(g, new CylinderGeometry(0.42, 0.42, 0.3, 10), BROWN, [x, 0.42, z], [1, 1, 1], [Math.PI / 2, 0, 0])
  return g
}

export function makeDrone() {
  const g = new Group(), blades: Mesh[] = []
  block(g, BROWN, 0, 0, 1.7, 0.5, 1.1, -0.25)
  block(g, YELLOW, 0, 0, 1.3, 0.24, 1.14, 0.1)
  block(g, CLAY, 0, 0, 0.8, 0.18, 0.7, 0.32)
  const eye = new Group()
  block(eye, BLUE, 0, 0, 0.5, 0.44, 0.5, -0.66)
  block(eye, '#ffffff', 0, 0.24, 0.2, 0.2, 0.06, -0.54)
  g.add(eye)
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    add(g, box, BROWN, [x * 0.85, 0.08, z * 0.75], [1.2, 0.13, 0.16], [0, -x * z * 0.72, 0])
    block(g, BROWN, x * 1.35, z * 1.15, 0.22, 0.42, 0.22, 0)
    const blade = add(g, box, '#fffaf0', [x * 1.35, 0.5, z * 1.15], [1.7, 0.05, 0.16])
    blade.castShadow = false
    blades.push(blade)
  }
  return { g, blades }
}

export function site() {
  const g = new Group()
  // The slab the model stands on
  block(g, '#e9e4dc', 0, 0, 62, 1.6, 48, -1.6)
  block(g, '#bdb4cf', 0, 0, 60, 1.2, 46, -2.8)
  block(g, '#cfd8c0', 0, 0, 58, 0.06, 44)
  // Roads
  for (const [x, z, w, d] of [[7, 10, 7, 27], [13, -1, 22, 6], [-6, 13, 24, 5]]) block(g, STONE, x, z, w, 0.1, d)
  many(g, box, '#fffdf8', Array.from({ length: 9 }, (_, i) => ({ at: [7, 0.12, 22 - i * 2.6] as V3, size: [0.28, 0.06, 1.3] as V3 })))
  // Warehouse
  block(g, CLAY, -9, -9, 24, 7, 13)
  block(g, YELLOW, -9, -2.46, 24.1, 1, 0.14, 4.6)
  block(g, '#e6e1ee', -9, -9, 24.6, 0.5, 13.6, 7)
  many(g, box, '#7e8bb3', Array.from({ length: 10 }, (_, i) => ({ at: [-19.6 + i * 2.35, 3, -2.45] as V3, size: [1.3, 1.5, 0.12] as V3 })))
  many(g, box, '#8fb5cf', Array.from({ length: 6 }, (_, i) => ({ at: [-17 + i * 3.2, 7.65, -11] as V3, size: [1.9, 0.3, 3.6] as V3 })))
  for (const x of [-16, -12, -3]) {
    block(g, STONE, x, -6, 1.7, 1.2, 1.5, 7.5)
    add(g, new CylinderGeometry(0.5, 0.5, 0.3, 8), BROWN, [x, 8.85, -6])
  }
  // Garage, open to the road
  block(g, CLAY, 15, -11.6, 11, 5, 5)
  block(g, CLAY, 10, -7.5, 1, 5, 4)
  block(g, CLAY, 20, -7.5, 1, 5, 4)
  block(g, CLAY, 15, -7.5, 0.8, 5, 4)
  block(g, BLUE, 15, -9.3, 11.8, 0.6, 9, 5)
  block(g, YELLOW, 15, -5.4, 11.1, 0.8, 0.2, 4.2)
  // Storage tanks in a frame
  const tank = new CylinderGeometry(2.1, 2.1, 8, 20), dome = new CylinderGeometry(0.7, 2.1, 1, 20)
  for (const z of [4, 9.4, 14.8]) {
    add(g, tank, YELLOW, [-19, 4, z])
    add(g, dome, CLAY, [-19, 8.5, z])
    add(g, new CylinderGeometry(2.18, 2.18, 0.3, 20), CLAY, [-19, 5.6, z])
  }
  for (const x of [-22.2, -15.8]) for (const z of [1.3, 6.7, 12.1, 17.5]) block(g, CLAY, x, z, 0.3, 6, 0.3)
  for (const x of [-22.2, -15.8]) block(g, CLAY, x, 9.4, 0.3, 0.3, 16.5, 6)
  for (const z of [1.3, 6.7, 12.1, 17.5]) block(g, CLAY, -19, z, 6.7, 0.3, 0.3, 6)
  // Fence, with a gap for the gate
  const posts: { at: V3; size: V3 }[] = [], rails: { at: V3; size: V3 }[] = []
  for (let x = -28; x <= 28; x += 2) for (const z of [-21, 21]) if (!(z > 0 && x > 2 && x < 12)) posts.push({ at: [x, 1.2, z], size: [0.18, 2.4, 0.18] })
  for (let z = -21; z <= 21; z += 2) for (const x of [-28, 28]) posts.push({ at: [x, 1.2, z], size: [0.18, 2.4, 0.18] })
  for (const y of [0.8, 1.5, 2.2]) rails.push({ at: [0, y, -21], size: [56, 0.07, 0.07] }, { at: [-13, y, 21], size: [30, 0.07, 0.07] }, { at: [20, y, 21], size: [16, 0.07, 0.07] }, { at: [-28, y, 0], size: [0.07, 0.07, 42] }, { at: [28, y, 0], size: [0.07, 0.07, 42] })
  many(g, box, '#8c86a6', posts)
  many(g, box, '#a7a1bd', rails)
  // Gate
  for (const x of [2.4, 11.6]) { block(g, CLAY, x, 21, 1, 3.6, 1); block(g, YELLOW, x, 21, 1.2, 0.5, 1.2, 3.6) }
  block(g, CLAY, 14.4, 18.4, 3, 2.8, 3)
  block(g, '#7e8bb3', 12.86, 18.4, 0.1, 1, 1.8, 1.2)
  block(g, ORANGE, 14.4, 18.4, 3.6, 0.5, 3.6, 2.8)
  add(g, box, ORANGE, [5.9, 1.6, 21], [6.4, 0.22, 0.22])
  many(g, box, '#ffffff', [0, 1, 2].map((i) => ({ at: [3.9 + i * 2, 1.6, 21] as V3, size: [0.9, 0.24, 0.24] as V3 })))
  // Dock
  block(g, CLAY, -2, 8, 3.6, 1.1, 3.6)
  block(g, BROWN, -2, 8, 2.7, 0.14, 2.7, 1.1)
  block(g, YELLOW, -2, 8, 1.1, 0.06, 1.1, 1.24)
  // Parked cars
  ;[[-10, CLAY], [-7.4, ORANGE], [-4.8, '#8e9cc4'], [0.4, CLAY]].forEach(([x, c]) => {
    const one = car(c as string)
    one.position.set(x as number, 0.05, 1.6)
    one.rotation.y = Math.PI / 2
    g.add(one)
  })
  // Trees
  const trees = [[-25, -17], [-25, -11], [24, -17], [26, -12], [25, 14], [22, 10.5], [18.5, 7], [-8, 18.6], [-12, 18.4], [-25, 19], [1, -18.5], [6, -18.7], [25.4, -4], [-2, 18.4]]
  many(g, new CylinderGeometry(0.2, 0.28, 1.6, 6), '#8a5a3c', trees.map(([x, z]) => ({ at: [x, 0.8, z] as V3 })))
  many(g, new IcosahedronGeometry(1.5, 0), GREEN, trees.map(([x, z], i) => ({ at: [x, 2.6 + (i % 3) * 0.2, z] as V3, turn: i, size: [1, 1.15 + (i % 3) * 0.14, 1] as V3 })))
  many(g, new IcosahedronGeometry(0.95, 0), '#6aa85c', trees.map(([x, z], i) => ({ at: [x + 0.5, 3.8 + (i % 3) * 0.3, z + 0.2] as V3, turn: i * 2 })))
  furnish(g)
  // A bin beside the person at the fence: the kind of thing that fools a detector
  add(g, new CylinderGeometry(0.5, 0.42, 1.3, 10), '#8c9098', [24.6, 0.65, 7.4])
  add(g, new CylinderGeometry(0.56, 0.56, 0.16, 10), CLAY, [24.6, 1.36, 7.4])
  return ink(g)
}

/** The small things that make the site feel used. */
function furnish(g: Group) {
  const rod = (r: number, h: number, sides = 8) => new CylinderGeometry(r, r, h, sides)
  // Warehouse: loading doors with steps, an entrance, window sills, a parapet and the pixel sign
  for (const z of [-12.6, -8.2]) {
    block(g, '#7e8bb3', 3.06, z, 0.16, 3.4, 3.1)
    many(g, box, '#5d6a98', Array.from({ length: 6 }, (_, i) => ({ at: [3.17, 0.4 + i * 0.55, z] as V3, size: [0.08, 0.08, 3] as V3 })))
    block(g, YELLOW, 3.3, z, 0.9, 0.3, 3.8, 3.5)
    block(g, '#c9c2da', 3.9, z, 1.7, 0.9, 3.2)
    for (const e of [-1.5, 1.5]) block(g, BROWN, 4.72, z + e, 0.14, 0.9, 0.3)
  }
  many(g, box, '#fffdf8', Array.from({ length: 10 }, (_, i) => ({ at: [-19.6 + i * 2.35, 2.15, -2.36] as V3, size: [1.55, 0.16, 0.4] as V3 })))
  many(g, box, '#c3d3ee', Array.from({ length: 10 }, (_, i) => ({ at: [-19.9 + i * 2.35, 3.3, -2.37] as V3, size: [0.34, 0.6, 0.06] as V3 })))
  block(g, BLUE, 1.6, -2.4, 1.5, 2.7, 0.14)
  block(g, ORANGE, 1.6, -1.9, 2.3, 0.22, 1.2, 2.95)
  many(g, box, CLAY, [[-9, -2.5, 24.6, 0.3], [-9, -15.6, 24.6, 0.3], [-21.2, -9, 0.3, 13.4], [3.2, -9, 0.3, 13.4]].map(([x, z, w, d]) => ({ at: [x, 7.8, z] as V3, size: [w, 0.7, d] as V3 })))
  many(g, box, '#5f86a6', Array.from({ length: 12 }, (_, i) => ({ at: [-17 + Math.floor(i / 2) * 3.2, 7.82, i % 2 ? -10.4 : -11.6] as V3, size: [1.92, 0.06, 0.08] as V3 })))
  block(g, '#24355c', -9, -3.2, 5.6, 5.6, 0.3, 8)
  block(g, YELLOW, -9, -3.34, 6.1, 6.1, 0.2, 7.75)
  for (const x of [-11, -7]) block(g, BROWN, x, -3.9, 0.25, 4, 0.25, 7.4)
  const pixels = new Map<string, V3[]>()
  MARK.forEach((row, y) => [...row].forEach((c, x) => c !== '.' && pixels.set(c, [...(pixels.get(c) ?? []), [-11.3 + x * 0.27, 12.3 - y * 0.27, -3]])))
  for (const [c, all] of pixels) many(g, box, c === 'k' ? '#0d1730' : COLOURS[c], all.map((at) => ({ at, size: [0.27, 0.27, 0.2] as V3 })))
  // Dish and aerial on the roof
  add(g, new ConeGeometry(1, 0.6, 14, 1), '#fffdf8', [0.6, 8.9, -12.6], [1, 1, 1], [-2.2, 0, 0.4])
  block(g, STONE, 0.6, -12.6, 0.2, 1.2, 0.2, 7.5)
  add(g, rod(0.06, 4.4), BROWN, [-19.8, 9.7, -14])
  many(g, box, BROWN, [10.4, 11, 11.6].map((y, i) => ({ at: [-19.8, y, -14] as V3, size: [1.5 - i * 0.35, 0.08, 0.08] as V3 })))
  // Yard between warehouse and garage
  block(g, STONE, 6.4, -10, 6, 0.08, 11)
  many(g, box, '#c98f52', [[7.6, 0.5, -14], [7.6, 1.5, -14], [6.5, 0.5, -14.1], [8.2, 0.4, -12.8]].map(([x, y, z], i) => ({ at: [x, y, z] as V3, size: [0.95, 0.95, 0.95] as V3, turn: i * 0.12 })))
  many(g, box, '#8a5a3c', [[7.6, 0.98, -13.5], [7.6, 1.98, -13.5], [6.5, 0.98, -13.6]].map(([x, y, z]) => ({ at: [x, y, z] as V3, size: [0.96, 0.1, 0.06] as V3 })))
  // Shipping containers
  for (const [x, y, z, c] of [[-25.3, 0, -4.6, ORANGE], [-25.3, 0, 1.8, BLUE], [-25.3, 2.5, -4.2, CLAY]] as [number, number, number, string][]) {
    block(g, c, x, z, 2.4, 2.4, 5.8, y + 0.05)
    many(g, box, c, Array.from({ length: 9 }, (_, i) => ({ at: [x + 1.24, y + 1.25, z - 2.5 + i * 0.62] as V3, size: [0.1, 2, 0.24] as V3 })))
    many(g, box, BROWN, [-0.5, 0.5].map((e) => ({ at: [x + e, y + 1.2, z + 2.94] as V3, size: [0.08, 2, 0.06] as V3 })))
  }
  // Garage: shutter boxes, bollards, a unit on the roof
  for (const x of [12.3, 17.6]) block(g, '#7e8bb3', x, -5.6, 4, 0.5, 0.4, 4.2)
  many(g, rod(0.16, 1, 8), YELLOW, [9.4, 15, 20.6].map((x) => ({ at: [x, 0.5, -4.6] as V3 })))
  block(g, CLAY, 18, -11, 2, 1, 1.6, 5.6)
  many(g, box, '#0f6a9c', [-4.2, -2.1, 0, 2.1, 4.2].map((x) => ({ at: [15 + x, 5.64, -9.3] as V3, size: [0.12, 0.1, 8.8] as V3 })))
  // Tanks: ladder, pipes with valves, warning stripes
  for (const z of [4, 9.4, 14.8]) {
    many(g, box, BROWN, [-0.3, 0.3].map((e) => ({ at: [-16.78, 4, z + e] as V3, size: [0.08, 8, 0.08] as V3 })))
    many(g, box, BROWN, Array.from({ length: 13 }, (_, i) => ({ at: [-16.78, 0.5 + i * 0.6, z] as V3, size: [0.07, 0.07, 0.6] as V3 })))
    add(g, rod(2.45, 0.4, 20), STONE, [-19, 0.2, z])
    add(g, rod(0.24, 3.2), '#8e9cc4', [-15.4, 0.9, z], [1, 1, 1], [0, 0, Math.PI / 2])
    add(g, rod(0.42, 0.12, 10), '#c9261e', [-14.6, 1.35, z])
  }
  add(g, rod(0.24, 17), '#8e9cc4', [-13.9, 0.9, 6.6], [1, 1, 1], [Math.PI / 2, 0, 0])
  many(g, box, YELLOW, Array.from({ length: 6 }, (_, i) => ({ at: [-22.2, 1.2, 2.6 + i * 2.7] as V3, size: [0.14, 0.5, 1.5] as V3 })))
  // Road paint: parking bays, zebra crossing, arrows, kerbs
  many(g, box, '#fffdf8', [-11.4, -8.7, -6.1, -3.5, -0.9, 1.8].map((x) => ({ at: [x, 0.08, 1.7] as V3, size: [0.14, 0.05, 4.6] as V3 })))
  many(g, box, '#fffdf8', Array.from({ length: 6 }, (_, i) => ({ at: [4.5 + i, 0.14, 17.2] as V3, size: [0.55, 0.05, 2] as V3 })))
  many(g, box, '#c3bcd6', [[3.4, 7.6, 0.2, 6.4], [10.6, 11, 0.2, 18], [3.4, 19.4, 0.2, 8], [17.6, 2.1, 14, 0.2], [-7.2, 15.6, 21.4, 0.2], [-7.2, 10.4, 7, 0.2]].map(([x, z, w, d]) => ({ at: [x, 0.14, z] as V3, size: [w, 0.18, d] as V3 })))
  many(g, new ConeGeometry(0.28, 0.8, 8), ORANGE, [[3.9, 3.6], [4.8, 4.1], [20.6, -3.4], [1.2, 12.2]].map(([x, z]) => ({ at: [x, 0.5, z] as V3 })))
  // Dock: marked pad, open lids, weather mast
  many(g, box, YELLOW, [[-4.2, 5.8], [0.2, 5.8], [-4.2, 10.2], [0.2, 10.2]].flatMap(([x, z]) => [{ at: [x, 0.08, z] as V3, size: [1.1, 0.06, 0.2] as V3 }, { at: [x + (x < -2 ? -0.45 : 0.45), 0.08, z + (z < 8 ? 0.45 : -0.45)] as V3, size: [0.2, 0.06, 1.1] as V3 }]))
  for (const e of [-1, 1]) add(g, box, '#fffdf8', [-2 + e * 2.5, 1.15, 8], [1.5, 0.12, 3.5], [0, 0, e * 0.5])
  add(g, rod(0.07, 3.4), BROWN, [-4.6, 1.7, 10.6])
  // Street lights
  for (const [x, z, way] of [[2.6, 14.9, 1], [11.5, 8.4, -1], [-13, 16.4, 1], [16.4, 2.8, -1], [2.7, 4.2, 1]]) {
    add(g, rod(0.1, 4.6, 6), BROWN, [x, 2.3, z])
    block(g, BROWN, x + way * 0.5, z, 1.2, 0.12, 0.14, 4.5)
    block(g, '#fff3b8', x + way * 1, z, 0.7, 0.2, 0.4, 4.3)
  }
  // Gate: cameras on the posts, flagpole, hedges, a bench
  for (const x of [2.4, 11.6]) { block(g, '#fffdf8', x, 21.9, 0.4, 0.4, 0.9, 4.1); block(g, BLUE, x, 22.38, 0.24, 0.24, 0.1, 4.18) }
  add(g, rod(0.09, 7), '#fffdf8', [0, 3.5, 19.4])
  many(g, box, '#5f9a58', [[18.2, 19.6, 3.4], [22.4, 19.6, 3.4], [26, 19.6, 2], [-16, 19.8, 3.4], [-20.5, 19.8, 3.4]].map(([x, z, w]) => ({ at: [x, 0.55, z] as V3, size: [w, 1.1, 1] as V3 })))
  many(g, box, '#c98f52', [[16.6, 0.62, 13.6, 2.4, 0.14, 0.8], [16.6, 1.15, 13.95, 2.4, 0.7, 0.12]].map(([x, y, z, w, h, d]) => ({ at: [x, y, z] as V3, size: [w, h, d] as V3 })))
  many(g, box, BROWN, [15.7, 17.5].map((x) => ({ at: [x, 0.3, 13.7] as V3, size: [0.14, 0.6, 0.6] as V3 })))
  // Flowers, bushes and stones
  const near = (i: number, k: number) => ((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1 + 1) % 1
  for (const [c, k] of [[YELLOW, 1], ['#e88a8a', 2], ['#fffdf8', 3]] as [string, number][]) many(g, box, c, Array.from({ length: 16 }, (_, i) => ({ at: [13 + near(i, k) * 14, 0.2, 8 + near(i, k + 5) * 9] as V3, size: [0.24, 0.3, 0.24] as V3 })))
  many(g, new IcosahedronGeometry(0.7, 0), '#6aa85c', [[20, 12.2], [13.2, 9], [26.6, 9], [-26.4, 10], [-26.2, 13.5], [-22, -18.5], [-14, -18.8], [12, -18.6], [18, -18.8], [27, -8]].map(([x, z], i) => ({ at: [x, 0.5, z] as V3, turn: i })))
  many(g, new IcosahedronGeometry(0.42, 0), '#bdb4cf', [[19.2, 16], [20, 16.4], [-26.8, 6], [-10, 17.6], [27, 1.5], [-18, -19.5]].map(([x, z], i) => ({ at: [x, 0.25, z] as V3, turn: i })))
  // The island hangs in the sky: earth and rocks below the slab
  block(g, '#a06a48', 0, 0, 56, 2, 42, -4.8)
  many(g, new IcosahedronGeometry(1, 0), '#8a5a3c', Array.from({ length: 34 }, (_, i) => ({ at: [-25 + near(i, 7) * 50, -5.4 - near(i, 8) * 3, -18 + near(i, 9) * 36] as V3, size: [3 + near(i, 10) * 3, 1.6 + near(i, 11) * 4, 3 + near(i, 12) * 3] as V3, turn: i })))
}

/** One mesh for each colour, so the many small parts stay quick to draw, and a thin ink line on the edges like in a comic. */
export function ink(g: Group) {
  const same = new Map<MeshLambertMaterial, BufferGeometry[]>(), lines: BufferGeometry[] = [], out = new Group()
  for (const part of [...g.children]) {
    if (!(part instanceof Mesh) || part instanceof InstancedMesh) { out.add(part); continue }
    part.updateMatrix()
    const shape = (part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone()).applyMatrix4(part.matrix)
    same.set(part.material as MeshLambertMaterial, [...(same.get(part.material as MeshLambertMaterial) ?? []), shape])
    lines.push(new EdgesGeometry(part.geometry, 40).applyMatrix4(part.matrix))
  }
  for (const [paint, shapes] of same) {
    const all = new Mesh(mergeGeometries(shapes), paint)
    all.castShadow = all.receiveShadow = true
    out.add(all)
  }
  out.add(new LineSegments(mergeGeometries(lines), new LineBasicMaterial({ color: '#3c1c11', transparent: true, opacity: 0.42 })))
  return out
}

/** Things that move a little all the time. */
export function makeLife() {
  const g = new Group(), worker = person('#f2c202', '#31456f'), lift = new Group(), flag: Mesh[] = [], birds: Group[] = [], cups = new Group()
  block(worker, '#fffdf8', 0, 0, 0.6, 0.16, 0.56, 2.25)
  block(lift, YELLOW, 0, 0, 1.5, 0.8, 1, 0.3)
  block(lift, BROWN, -0.3, 0, 0.9, 0.1, 1, 2)
  for (const x of [-0.65, 0.1]) for (const z of [-0.42, 0.42]) block(lift, BROWN, x, z, 0.08, 1, 0.08, 1.1)
  block(lift, '#8e9cc4', 0.86, 0, 0.12, 2.3, 0.8, 0.2)
  block(lift, '#8e9cc4', 1.35, 0, 0.9, 0.08, 0.7, 0.35)
  block(lift, '#c98f52', 1.4, 0, 0.85, 0.8, 0.85, 0.45)
  for (const x of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) add(lift, new CylinderGeometry(0.28, 0.28, 0.2, 10), BROWN, [x, 0.28, z], [1, 1, 1], [Math.PI / 2, 0, 0])
  for (let i = 0; i < 6; i++) flag.push(add(g, box, i % 2 ? '#ffd93b' : YELLOW, [0.35 + i * 0.42, 6.2, 19.4], [0.43, 1.4, 0.08]))
  for (let i = 0; i < 5; i++) {
    const bird = new Group()
    for (const e of [-1, 1]) add(bird, box, '#fffdf8', [e * 0.35, 0, 0], [0.75, 0.07, 0.26]).castShadow = false
    birds.push(bird)
    g.add(bird)
  }
  for (const a of [0, 2.1, 4.2]) block(cups, ORANGE, Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0.2, 0.2, 0.2)
  cups.position.set(-4.6, 3.4, 10.6)
  g.add(worker, lift, cups)
  return {
    g,
    move(t: number) {
      const walk = (t * 0.09) % 2, back = walk > 1
      worker.position.set(back ? 2 - walk : walk, 0.06, 12.9).setX(-12 + worker.position.x * 12)
      worker.position.y += Math.abs(Math.sin(t * 6)) * 0.08
      worker.rotation.y = back ? -Math.PI / 2 : Math.PI / 2
      const go = Math.sin(t * 0.35)
      lift.position.set(6.6, 0.08, -9.5 + go * 2.4)
      lift.rotation.y = Math.PI / 2 - 0.15
      flag.forEach((f, i) => { f.position.y = 6.2 + Math.sin(t * 4 - i * 0.9) * 0.05 * i; f.position.z = 19.4 + Math.sin(t * 4 - i * 0.9) * 0.07 * i })
      birds.forEach((b, i) => {
        const a = t * 0.16 + i * 0.16
        b.position.set(Math.cos(a) * (34 + i), 19 + i * 0.7 + Math.sin(t + i), Math.sin(a) * 24)
        b.rotation.y = -a
        b.children.forEach((w, n) => (w.rotation.z = (n ? 1 : -1) * Math.sin(t * 7 + i) * 0.5))
      })
      cups.rotation.y = t * 3
    },
  }
}

/** Smoke and small flames beside the tanks. */
export function makeSmoke() {
  const g = new Group(), puffs = Array.from({ length: 9 }, (_, i) => {
    const m = new Mesh(new IcosahedronGeometry(0.8, 0), new MeshLambertMaterial({ color: i % 2 ? '#8c8798' : '#b9b4c6', flatShading: true, transparent: true }))
    g.add(m)
    return m
  })
  for (const [x, z, h, c] of [[0, 0, 1.5, '#c9261e'], [0.5, 0.3, 1, ORANGE], [-0.4, 0.3, 1.1, YELLOW]] as [number, number, number, string][]) add(g, new ConeGeometry(0.42, h, 5), c, [x, h / 2, z]).castShadow = false
  block(g, '#8a5a3c', 0, 0, 2.2, 0.25, 1.6)
  g.position.set(-12, 0.1, 9.2)
  g.visible = false
  return { g, move(t: number) { puffs.forEach((m, i) => { const k = (t * 0.22 + i / 9) % 1; m.position.set(Math.sin(i * 2 + t) * 0.5 + k * 2, 1 + k * 8, Math.cos(i * 3) * 0.5); m.scale.setScalar(0.5 + k * 1.5); m.material.opacity = 1 - k }) } }
}

export function cloud(x: number, y: number, z: number, size: number) {
  const g = new Group()
  for (const [cx, cy, w, h] of [[0, 0, 7, 1.4], [-0.8, 1.2, 4.4, 1.5], [1.6, 0.9, 2.4, 1.2], [-0.4, 2.3, 2.2, 1]]) {
    const m = block(g, '#fff8e6', cx, 0, w, h, 2.2, cy)
    m.castShadow = false
  }
  g.position.set(x, y, z)
  g.scale.setScalar(size)
  return g
}

/** What the live page shows: where the drone is, how dark it is, and who is there. */
export type Flight = { drones: { id: string; zone: string }[]; active: number; night: boolean; there: Record<'truck' | 'visitor' | 'intruder' | 'guard' | 'smoke', boolean>; alarm: string | null }
export type World = { go: (progress: number, jump?: boolean) => void; look: (x: number, y: number) => void; place: (at: V3) => { x: number; y: number; seen: boolean }; onDraw: (f: () => void) => void; fly: (f: Flight | null) => void; drones: () => V3[]; stop: () => void }

/** Throws if the browser cannot show 3D. The pages then keep a still picture. */
export function makeWorld(canvas: HTMLCanvasElement, map = false): World {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  const scene = new Scene(), camera = new PerspectiveCamera(32, 1, 1, 300)
  const sky = new Color(map ? '#8cc8de' : STOPS[0].sky)
  scene.background = sky

  const hemi = new HemisphereLight('#e6f0ff', '#8f8ad0', 1.9), fill = new AmbientLight('#7f8fe0', 0.35), sun = new DirectionalLight('#ffe9c4', 2.6)
  sun.position.set(-34, 42, 26)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.05
  Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 36, bottom: -36, near: 5, far: 130 })
  scene.add(hemi, fill, sun, site())

  const clouds = [cloud(-34, 9, -24, 1.5), cloud(30, 17, -32, 1.9), cloud(-40, 20, 10, 1.1), cloud(40, 6, -14, 1.2), cloud(4, 24, -44, 2.2), cloud(-20, -9, 34, 1.5), cloud(38, -8, 24, 1.3)]
  scene.add(...clouds)

  const { g: drone, blades } = makeDrone()
  const light = new MeshBasicMaterial({ color: '#ffe45c', transparent: true, opacity: 0.3, side: DoubleSide, depthWrite: false })
  const beam = new Mesh(new ConeGeometry(1, 1, 32, 1, true), light)
  const lamp = new PointLight('#ffe9a0', 0, 30, 1.2)
  scene.add(drone, beam, lamp)
  // The other drones of a fleet. They only appear in the live patrol
  const units = [{ g: drone, blades, beam, light, post: new Vector3(-2, 9, 8) }, ...[[-18, 9, 16], [18, 9, -12]].map(([x, y, z]) => {
    const made = makeDrone(), shine = light.clone(), cone = new Mesh(beam.geometry, shine)
    made.g.visible = cone.visible = false
    scene.add(made.g, cone)
    return { ...made, beam: cone, light: shine, post: new Vector3(x, y, z) }
  })]

  const intruder = person(ORANGE), visitor = person('#31456f'), truck = car(BLUE, true)
  intruder.position.set(24.4, 0.05, 4)
  intruder.rotation.y = 0.9
  visitor.position.set(8.4, 0.05, 23.2)
  visitor.rotation.y = Math.PI
  scene.add(intruder, visitor, truck)
  const rings = [intruder, visitor].map((who) => {
    const ring = new Mesh(new RingGeometry(1.25, 1.55, 32), new MeshBasicMaterial({ color: '#e0261b', transparent: true, side: DoubleSide, depthWrite: false }))
    ring.rotation.x = -Math.PI / 2
    ring.position.copy(who.position).setY(0.2)
    scene.add(ring)
    return ring
  })
  const life = makeLife(), smoke = makeSmoke(), guard = person('#1585c0', '#24355c')
  block(guard, '#24355c', 0, 0.1, 0.62, 0.18, 0.7, 2.25)
  guard.position.set(24.6, 0.05, 9.4)
  guard.rotation.y = 0.9
  guard.visible = false
  scene.add(life.g, smoke.g, guard)
  const alarmAt: Record<string, V3> = { main_gate: [8.4, 0.25, 23.2], fence: [24.4, 0.25, 4], garage: [13, 0.25, -3.6], storage: [-12, 0.25, 9.2] }
  let flight: Flight | null = null, dusk = 0
  const gateLamps = [2.4, 11.6].map((x) => { const l = new PointLight('#ffc04a', 0, 16, 1.3); l.position.set(x, 5, 21.6); scene.add(l); return l })

  let goal = 0, now = 0, width = 1, height = 1, mouseX = 0, mouseY = 0, easeX = 0, easeY = 0, frame = 0, last = performance.now(), seen = true
  const after: (() => void)[] = []
  const eye = new Vector3(), at = new Vector3(), spot = new Vector3(), focus = new Vector3(), a = new Color(), b = new Color(), v = new Vector3()
  const mix = (x: V3, y: V3, t: number, out: Vector3) => out.set(MathUtils.lerp(x[0], y[0], t), MathUtils.lerp(x[1], y[1], t), MathUtils.lerp(x[2], y[2], t))

  function resize() {
    const r = canvas.parentElement!.getBoundingClientRect()
    width = Math.max(1, r.width)
    height = Math.max(1, r.height)
    renderer.setPixelRatio(Math.min(devicePixelRatio, width < 700 ? 1.5 : 1.75))
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    draw(performance.now())
  }

  function draw(time: number) {
    const dt = MathUtils.clamp((time - last) / 1000, 0, 0.05), t = calm ? 0 : time / 1000
    last = time
    now = calm ? goal : MathUtils.damp(now, goal, 5, dt)
    easeX = MathUtils.damp(easeX, mouseX, 4, dt)
    easeY = MathUtils.damp(easeY, mouseY, 4, dt)
    const i = Math.min(STOPS.length - 2, Math.floor(now)), one = STOPS[i], two = STOPS[i + 1]
    const k = map ? 0 : MathUtils.smootherstep(now - i, 0.12, 0.88)
    dusk = calm ? +!!flight?.night : MathUtils.damp(dusk, flight?.night ? 1 : 0, 1.6, dt)
    const night = map ? dusk : MathUtils.lerp(one.night ?? 0, two.night ?? 0, k), shine = MathUtils.lerp(one.beam ?? 0, two.beam ?? 0, k), narrow = camera.aspect < 0.9

    mix(one.eye, two.eye, k, eye)
    mix(one.at, two.at, k, at)
    mix(one.drone, two.drone, k, spot)
    if (map) {
      const turn = 0.72 + easeX * 0.2 // no drifting of its own: the pins must hold still to be clicked
      eye.set(Math.sin(turn) * 62, 44 - easeY * 6, Math.cos(turn) * 62)
      at.set(0, 1, 0)
      const lap = t * 0.25
      spot.set(Math.sin(lap) * 20, 11, Math.cos(lap) * 13)
    }
    if (flight) {
      flight.drones.forEach(({ zone }, n) => {
        const unit = units[n], beside = flight!.drones.findIndex((d) => d.zone === zone) < n ? 4.5 : 0 // two at one place keep a distance
        const to = HOVER[zone] ?? HOVER.main_gate, goals = [to[0] - beside, to[1] + beside * 0.6, to[2] + beside * 0.5]
        if (calm) unit.post.set(goals[0], goals[1], goals[2])
        else (['x', 'y', 'z'] as const).forEach((axis, k) => { unit.post[axis] = MathUtils.damp(unit.post[axis], goals[k], 1.9, dt) })
      })
      spot.copy(units[0].post)
      const lead = units[flight.active]?.post ?? units[0].post
      focus.set(MathUtils.damp(focus.x, lead.x * 0.35, calm ? 1e3 : 2, dt || 1), 1.5, MathUtils.damp(focus.z, lead.z * 0.35, calm ? 1e3 : 2, dt || 1))
      at.copy(focus)
      eye.set(at.x + Math.sin(0.72 + easeX * 0.2) * 52, 34 - easeY * 5, at.z + Math.cos(0.72 + easeX * 0.2) * 52)
    }
    eye.sub(at).multiplyScalar(map ? Math.max(1, 1.7 / camera.aspect) : narrow ? 1.55 : Math.max(1, 1.25 / camera.aspect)).add(at)
    camera.position.copy(eye)
    if (!map) camera.position.add(v.set(easeX * 2.2, -easeY * 1.4, -easeX * 1.2).multiplyScalar(eye.distanceTo(at) / 60))
    camera.lookAt(at)
    const side = map ? 0 : MathUtils.lerp(one.side, two.side, k)
    // The model moves aside for the words: sideways on wide screens, up on narrow ones
    if (narrow && !map) camera.setViewOffset(width, height, 0, height * (now < 1 ? -0.22 + now * 0.42 : 0.2 * Math.min(1, Math.abs(side) + 0.2)), width, height)
    else camera.setViewOffset(width, height, side * width * (now < 1 ? 0.24 - now * 0.04 : 0.2), 0, width, height)
    camera.updateProjectionMatrix()

    if (map) sky.set('#8cc8de').lerp(b.set('#14213f'), night)
    else sky.copy(a.set(one.sky)).lerp(b.set(two.sky), k)
    life.move(t + 3)
    if (smoke.g.visible) smoke.move(t)
    hemi.intensity = MathUtils.lerp(1.9, 0.5, night)
    fill.intensity = MathUtils.lerp(0.35, 0.75, night)
    sun.intensity = MathUtils.lerp(2.6, 0.35, night)
    sun.color.set('#ffe9c4').lerp(a.set('#8fa8ff'), night)
    gateLamps.forEach((l) => (l.intensity = night * 22))

    drone.position.copy(spot)
    drone.position.y += Math.sin(t * 2.1) * 0.22
    drone.rotation.set(Math.sin(t * 1.3) * 0.04, map ? t * 0.25 + Math.PI / 2 : 0.5 + Math.sin(t * 0.4) * 0.2, Math.cos(t * 1.1) * 0.05)
    drone.scale.setScalar(map ? 1.7 : 1.25)
    blades.forEach((m, n) => (m.rotation.y = t * 34 + n))
    const tall = Math.max(0.1, drone.position.y - 1), wide = tall * 0.38
    beam.position.set(drone.position.x, tall / 2, drone.position.z)
    beam.scale.set(wide, tall, wide)
    units.forEach((u, n) => {
      if (!n || !u.g.visible) return
      u.g.position.copy(u.post).setY(u.post.y + Math.sin(t * 2.1 + n * 2) * 0.22)
      u.g.rotation.set(Math.sin(t * 1.3 + n) * 0.04, 0.5 + n * 2 + Math.sin(t * 0.4 + n) * 0.2, 0)
      u.g.scale.setScalar(1.7)
      u.blades.forEach((m, k) => (m.rotation.y = t * 34 + k))
      const high = Math.max(0.1, u.g.position.y - 1), broad = high * 0.38
      u.beam.position.set(u.g.position.x, high / 2, u.g.position.z)
      u.beam.scale.set(broad, high, broad)
      u.light.opacity = flight?.active === n ? 0.45 : 0.14
    })
    if (flight) lamp.position.copy(units[flight.active]?.g.position ?? drone.position).setY(6)
    light.opacity = (flight ? (flight.active ? 0.28 : 0.9) : map ? 0.4 : shine) * 0.5
    if (!flight) lamp.position.copy(drone.position).setY(Math.max(2, drone.position.y - 2))
    lamp.intensity = night * 30

    const drive = map ? 1 : MathUtils.smoothstep(now, 3.2, 4.1) // the truck comes in while you scroll to the fourth stop
    truck.position.set(MathUtils.lerp(7, 12.6, MathUtils.smoothstep(drive, 0.45, 0.8)), 0.1, drive < 0.6 ? MathUtils.lerp(20, -1, drive / 0.6) : MathUtils.lerp(-1, -6.3, (drive - 0.6) / 0.4))
    truck.rotation.y = drive > 0.5 && drive < 0.72 ? MathUtils.lerp(Math.PI / 2, 0.5, Math.sin(((drive - 0.5) / 0.22) * Math.PI)) : Math.PI / 2
    const pulse = calm ? 0.4 : (time / 1400) % 1
    rings.forEach((ring, n) => {
      const on = flight ? +!!flight.alarm : map ? 1 : n === 0 ? 1 - Math.min(1, Math.abs(now - 2) * 1.6) : night
      ring.scale.setScalar(0.8 + pulse * 1.5)
      ;(ring.material as MeshBasicMaterial).opacity = Math.max(0, on) * (1 - pulse)
    })
    visitor.position.x = 8.4 + Math.sin(t * 0.7) * 0.35
    if (flight?.alarm) rings.forEach((ring) => ring.position.set(...alarmAt[flight!.alarm!]))
    clouds.forEach((c, n) => (c.position.x += calm ? 0 : Math.sin(t * 0.1 + n) * 0.004))
    renderer.render(scene, camera)
    after.forEach((f) => f())
  }

  smoke.g.visible = map
  const tick = (time: number) => { draw(time); frame = requestAnimationFrame(tick) }
  const play = () => { cancelAnimationFrame(frame); if (seen && !document.hidden && !calm) { last = performance.now(); frame = requestAnimationFrame(tick) } }
  const watcher = new IntersectionObserver((all) => { seen = all[all.length - 1].isIntersecting; play() }), sizes = new ResizeObserver(resize)
  watcher.observe(canvas)
  sizes.observe(canvas.parentElement!)
  document.addEventListener('visibilitychange', play)
  return {
    go(progress, jump) { goal = MathUtils.clamp(progress, 0, STOPS.length - 1); if (jump) now = goal; if (calm) draw(performance.now()) },
    look(x, y) { mouseX = x; mouseY = y },
    place(where) { v.set(...where).project(camera); return { x: (v.x + 1) / 2, y: (1 - v.y) / 2, seen: v.z < 1 } },
    fly(f) {
      flight = f
      units.forEach((u, n) => { if (n) u.g.visible = u.beam.visible = !!f && n < f.drones.length })
      truck.visible = f?.there.truck ?? true
      visitor.visible = f?.there.visitor ?? true
      intruder.visible = f?.there.intruder ?? true
      guard.visible = !!f?.there.guard
      smoke.g.visible = f ? f.there.smoke : map
      if (calm) draw(performance.now())
    },
    drones() { return units.filter((u) => u.g.visible).map((u) => [u.g.position.x, u.g.position.y + 1.6, u.g.position.z]) },
    onDraw(f) { after.push(f); f() },
    stop() { cancelAnimationFrame(frame); watcher.disconnect(); sizes.disconnect(); document.removeEventListener('visibilitychange', play); scene.traverse((o) => { if (o instanceof Mesh) o.geometry !== box && o.geometry.dispose() }); renderer.dispose() },
  }
}
