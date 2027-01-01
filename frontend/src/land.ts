/** The visitor's own property in 3D: five kinds of land, areas that can be picked, drawn and moved, and a drone that flies to them. */
import {
  CircleGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, Group, HemisphereLight, IcosahedronGeometry, MathUtils, Mesh, MeshBasicMaterial, PCFShadowMap, PerspectiveCamera, Plane, Raycaster, RingGeometry, Scene, Vector2, Vector3, WebGLRenderer,
} from 'three'
import type { Area, Land, Risk } from './mySite'
import { add, block, BLUE, box, BROWN, car, CLAY, cloud, GREEN, ink, makeDrone, makeSmoke, many, ORANGE, person, site, STONE, YELLOW, type V3 } from './world'

const GLOW: Record<Risk, string> = { low: '#3f9a4a', medium: '#f2c202', high: '#ee7a12', critical: '#d4281f' }
export type Actor = 'person' | 'truck' | 'smoke' | null
export type LandView = {
  show: (land: Land) => void; areas: (all: Area[], chosen: string | null) => void; send: (to: Area | null, actor: Actor, night: boolean) => void
  /** What is under the pointer: an area, and the spot on the ground. */
  pick: (x: number, y: number) => { id: string | null; ground: [number, number] | null }
  turn: (by: number) => void; at: (x: number, y: number, z: number) => { x: number; y: number }; onDraw: (f: () => void) => void; stop: () => void
}

const near = (i: number, k: number) => ((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1 + 1) % 1

function slab(grass: string) {
  const g = new Group()
  block(g, '#e9e4dc', 0, 0, 62, 1.6, 48, -1.6)
  block(g, '#a06a48', 0, 0, 58, 2.4, 44, -4)
  block(g, grass, 0, 0, 60, 0.08, 46)
  many(g, new IcosahedronGeometry(1, 0), '#8a5a3c', Array.from({ length: 30 }, (_, i) => ({ at: [-25 + near(i, 7) * 50, -4.6 - near(i, 8) * 3, -18 + near(i, 9) * 36] as V3, size: [3 + near(i, 10) * 3, 1.6 + near(i, 11) * 2, 3] as V3 })))
  return g
}

function trees(g: Group, spots: number[][]) {
  many(g, new CylinderGeometry(0.2, 0.28, 1.6, 6), '#8a5a3c', spots.map(([x, z]) => ({ at: [x, 0.8, z] as V3 })))
  many(g, new IcosahedronGeometry(1.5, 0), GREEN, spots.map(([x, z], i) => ({ at: [x, 2.7, z] as V3, turn: i, size: [1, 1.2 + (i % 3) * 0.16, 1] as V3 })))
  many(g, new IcosahedronGeometry(0.95, 0), '#6aa85c', spots.map(([x, z], i) => ({ at: [x + 0.5, 4, z + 0.2] as V3, turn: i * 2 })))
}

function fence(g: Group, x: number, z: number, w: number, d: number, color = '#8a5a3c', high = 1.3) {
  const posts: { at: V3; size: V3 }[] = [], rails: { at: V3; size: V3 }[] = []
  for (let i = 0; i <= w; i += 2) for (const s of [-d / 2, d / 2]) posts.push({ at: [x - w / 2 + i, high / 2, z + s], size: [0.2, high, 0.2] })
  for (let i = 2; i < d; i += 2) for (const s of [-w / 2, w / 2]) posts.push({ at: [x + s, high / 2, z - d / 2 + i], size: [0.2, high, 0.2] })
  for (const y of [0.45, 0.85]) for (const s of [-1, 1]) rails.push({ at: [x, y * high, z + (s * d) / 2], size: [w, 0.1, 0.1] }, { at: [x + (s * w) / 2, y * high, z], size: [0.1, 0.1, d] })
  many(g, box, color, posts)
  many(g, box, color, rails)
}

function parked(g: Group, color: string, x: number, z: number, turn = 0, truck = false) {
  const one = car(color, truck)
  one.position.set(x, 0.08, z)
  one.rotation.y = turn
  g.add(one)
}

function farm() {
  const g = slab('#bcd39a')
  block(g, '#dccfae', 3, 2, 5, 0.1, 42)
  block(g, '#dccfae', 15, 4, 24, 0.1, 4)
  // Fields
  for (const [x, z, w, d, c, n] of [[-15, -10, 24, 18, '#7fae4e', 9], [-15, 11, 24, 16, '#e0bf55', 8]] as [number, number, number, number, string, number][]) {
    block(g, '#9c7448', x, z, w, 0.14, d)
    many(g, box, c, Array.from({ length: n }, (_, i) => ({ at: [x, 0.55, z - d / 2 + 1 + i * ((d - 2) / (n - 1))] as V3, size: [w - 1.6, 0.9, 0.9] as V3 })))
  }
  // Barn with a pitched roof, and a silo
  block(g, '#b8402f', 18, -12, 12, 6, 9)
  add(g, new CylinderGeometry(0.01, 6.9, 3.6, 4), '#7a2c22', [18, 7.8, -12], [1.25, 1, 0.98], [0, Math.PI / 4, 0])
  block(g, CLAY, 18, -7.45, 4, 4, 0.16)
  for (const s of [-0.7, 0.7]) add(g, box, '#b8402f', [18, 2, -7.34], [0.3, 4.6, 0.08], [0, 0, s])
  add(g, new CylinderGeometry(2, 2, 9, 18), '#c8cfdd', [9.4, 4.5, -13])
  add(g, new CylinderGeometry(0.3, 2, 1.4, 18), '#8e9cc4', [9.4, 9.7, -13])
  // Animals
  fence(g, 19, 13, 16, 12)
  for (const [x, z, c] of [[14, 11, CLAY], [17.5, 15, '#5b4334'], [21, 11.5, CLAY], [23.6, 15.6, CLAY]] as [number, number, string][]) { block(g, c, x, z, 1.9, 1, 0.9, 0.7); block(g, c, x + 1.1, z, 0.7, 0.7, 0.6, 1.2); for (const e of [-0.65, 0.65]) block(g, BROWN, x + e, z, 0.2, 0.7, 0.6) }
  parked(g, '#3c7f3a', 9, 4, 0, true)
  trees(g, [[-27, -20], [27, -20], [26, -3], [-27, 20], [7.5, 19.5], [12, -20], [-1.5, -20]])
  return ink(g)
}

function solar() {
  const g = slab('#d9d2a8')
  block(g, '#e6dcc0', 0, 16, 56, 0.1, 5)
  const tables: { at: V3 }[] = []
  for (const z of [-17, -11.5, -6, -0.5, 5]) for (let x = -24; x <= 12; x += 6) tables.push({ at: [x, 1.6, z] })
  for (const { at: [x, , z] } of tables) {
    add(g, box, '#1d3f78', [x, 1.7, z], [5.2, 0.16, 3.2], [0.45, 0, 0])
    block(g, STONE, x, z, 0.3, 1.6, 0.3)
    for (const e of [-1.3, 0, 1.3]) add(g, box, '#7fb2e0', [x + e, 1.8, z], [0.08, 0.06, 3.1], [0.45, 0, 0])
  }
  // Battery house and transformers
  for (const z of [-14, -8]) { block(g, CLAY, 22.5, z, 7, 3.4, 4); block(g, GREEN, 22.5, z, 7.3, 0.4, 4.3, 3.4); block(g, '#7e8bb3', 22.5, z + 2.05, 1.4, 2.3, 0.1) }
  for (const x of [20, 23.4]) { block(g, '#8e9cc4', x, 2, 2, 2.2, 2); for (const e of [-0.5, 0.5]) add(g, new CylinderGeometry(0.14, 0.2, 1, 8), ORANGE, [x + e, 2.7, 2]) }
  fence(g, 0, 0, 56, 42, '#9a94b2', 2.2)
  parked(g, CLAY, -18, 16)
  trees(g, [[-28.6, 22], [28.6, -22], [28.6, 21.5]])
  return ink(g)
}

function building() {
  const g = slab('#d8c6a2')
  block(g, '#c7b28b', 3, 15, 54, 0.1, 6)
  // A house that is half done: floors and pillars
  for (const [y, w] of [[0, 20], [4, 20], [8, 13]]) block(g, STONE, -11 - (20 - w) / 2, -8, w, 0.7, 15, y)
  for (const y of [0.7, 4.7]) for (const x of [-20, -14, -8, -2]) for (const z of [-14.5, -8, -1.5]) block(g, '#c9c4d8', x, z, 0.8, 3.4, 0.8, y)
  many(g, box, ORANGE, Array.from({ length: 10 }, (_, i) => ({ at: [-20 + i * 2, 9.6, -0.9] as V3, size: [0.12, 1.4, 0.12] as V3 })))
  // Crane
  block(g, CLAY, 6, -14, 4, 1, 4)
  block(g, YELLOW, 6, -14, 1.3, 20, 1.3, 1)
  block(g, YELLOW, 1, -14, 24, 1, 1, 20)
  block(g, BROWN, 12, -14, 2.4, 2, 1.6, 18.4)
  block(g, BROWN, -6, -14, 0.08, 7, 0.08, 13)
  block(g, '#c98f52', -6, -14, 3, 0.5, 1.2, 12.4)
  // Pit
  block(g, '#8a6a44', 18, -8, 13, 0.14, 13)
  block(g, '#6e5233', 18, -8, 9.5, 0.16, 9.5)
  many(g, new ConeGeometry(0.35, 1, 8), ORANGE, [[11, -14.6], [11, -8], [11, -1.4], [18, -1.2], [25, -1.4], [25, -8]].map(([x, z]) => ({ at: [x, 0.55, z] as V3 })))
  // Material, sand, offices
  for (const [x, z, c] of [[-22, 8, '#c98f52'], [-18, 8, '#c98f52'], [-22, 11.5, '#b8402f']] as [number, number, string][]) block(g, c, x, z, 3, 1.5, 2.4)
  add(g, new ConeGeometry(3, 2.6, 9), '#e2c27a', [-12, 1.3, 9.4])
  for (const [x, y, c] of [[20, 0, BLUE], [20, 2.7, CLAY]] as [number, number, string][]) { block(g, c, x, 7, 8, 2.6, 3.4, y + 0.1); for (const e of [-2.4, 0, 2.4]) block(g, '#cfe6f5', x + e, 8.75, 1.3, 1.1, 0.1, y + 1) }
  parked(g, ORANGE, 2, 15, 0, true)
  trees(g, [[-28, -21], [28, -21], [28, 21], [-28, 21]])
  return ink(g)
}

function empty() {
  const g = slab('#bcd39a')
  trees(g, [[-27, -20], [-24, -21], [27, -20], [27, 20], [-27, 20], [-26, 16.5], [24, 21]])
  return ink(g)
}

const LANDS: Record<Land, () => Group> = { warehouse: site, farm, solar, building, empty }

/** Throws if the browser cannot show 3D. */
export function makeLand(canvas: HTMLCanvasElement): LandView {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  const renderer = new WebGLRenderer({ canvas, antialias: true })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  const scene = new Scene(), camera = new PerspectiveCamera(32, 1, 1, 300), day = new Color('#a9dcee'), dark = new Color('#1b2a4d')
  const sky = (scene.background = day.clone()), hemi = new HemisphereLight('#e6f0ff', '#8f8ad0', 2.2), sun = new DirectionalLight('#ffe9c4', 2.6)
  sun.position.set(-34, 42, 26)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.05
  Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 36, bottom: -36, near: 5, far: 130 })
  scene.add(hemi, sun, cloud(-36, 10, -26, 1.5), cloud(32, 15, -30, 1.7), cloud(-20, -10, 34, 1.5), cloud(38, -8, 22, 1.2))

  const made = new Map<Land, Group>(), marks = new Group(), { g: drone, blades } = makeDrone(), smoke = makeSmoke(), visitor = person(ORANGE), truck = car(BLUE, true)
  const light = new Mesh(new ConeGeometry(1, 1, 32, 1, true), new MeshBasicMaterial({ color: '#ffe45c', transparent: true, opacity: 0.28, side: DoubleSide, depthWrite: false }))
  drone.scale.setScalar(1.7)
  drone.position.set(-2, 13, 8)
  visitor.scale.setScalar(1.5)
  scene.add(marks, drone, light, smoke.g, visitor, truck)
  visitor.visible = truck.visible = false

  const plates = new Map<string, { g: Group; x: number; z: number; r: number }>()
  const goal = new Vector3(-2, 13, 8), home = goal.clone(), v = new Vector3(), ground = new Plane(new Vector3(0, 1, 0), 0), ray = new Raycaster(), mouse = new Vector2()
  let angle = 0.72, aim = angle, dusk = 0, night = false, busy = false, frame = 0, last = performance.now(), seen = true, width = 1, height = 1, chosen: string | null = null
  const after: (() => void)[] = []

  function draw(time: number) {
    const dt = MathUtils.clamp((time - last) / 1000, 0, 0.05), t = calm ? 0 : time / 1000
    last = time
    angle = calm ? aim : MathUtils.damp(angle, aim, 7, dt)
    dusk = calm ? +night : MathUtils.damp(dusk, +night, 3, dt)
    const far = 1.04 * Math.max(1, 1.75 / camera.aspect)
    camera.position.set(Math.sin(angle) * 60 * far, 46 * far, Math.cos(angle) * 60 * far)
    camera.lookAt(0, 0, 0)
    sky.copy(day).lerp(dark, dusk)
    hemi.intensity = MathUtils.lerp(2.2, 0.9, dusk)
    sun.intensity = MathUtils.lerp(2.6, 0.5, dusk)
    if (!busy) goal.set(home.x + Math.sin(t * 0.3) * 16, home.y, home.z - 8 + Math.cos(t * 0.3) * 11)
    for (const axis of ['x', 'y', 'z'] as const) drone.position[axis] = calm ? goal[axis] : MathUtils.damp(drone.position[axis], goal[axis], 2.4, dt)
    drone.rotation.y = t * 0.3
    blades.forEach((m, n) => (m.rotation.y = t * 34 + n))
    const tall = drone.position.y - 1
    light.position.set(drone.position.x, tall / 2, drone.position.z)
    light.scale.set(tall * 0.34, tall, tall * 0.34)
    if (smoke.g.visible) smoke.move(t)
    plates.forEach(({ g }, id) => { const wall = g.children[2] as Mesh; (wall.material as MeshBasicMaterial).opacity = id === chosen ? 0.4 + (calm ? 0 : Math.sin(t * 3) * 0.1) : 0.16; wall.scale.y = id === chosen ? 1 : 0.45 })
    renderer.render(scene, camera)
    after.forEach((f) => f())
  }
  const redraw = () => { if (calm) draw(performance.now()) }
  const tick = (time: number) => { draw(time); frame = requestAnimationFrame(tick) }
  const play = () => { cancelAnimationFrame(frame); if (seen && !document.hidden && !calm) { last = performance.now(); frame = requestAnimationFrame(tick) } }
  const resize = () => {
    const r = canvas.parentElement!.getBoundingClientRect()
    width = Math.max(1, r.width)
    height = Math.max(1, r.height)
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75))
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    draw(performance.now())
  }
  const watcher = new IntersectionObserver((all) => { seen = all[all.length - 1].isIntersecting; play() }), sizes = new ResizeObserver(resize)
  watcher.observe(canvas)
  sizes.observe(canvas.parentElement!)
  document.addEventListener('visibilitychange', play)

  return {
    show(land) {
      if (!made.has(land)) { const g = LANDS[land](); made.set(land, g); scene.add(g) }
      made.forEach((g, k) => (g.visible = k === land))
      redraw()
    },
    areas(all, id) {
      chosen = id
      marks.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); (o.material as MeshBasicMaterial).dispose() } })
      marks.clear()
      plates.clear()
      for (const a of all) {
        const g = new Group(), look = (opacity: number) => new MeshBasicMaterial({ color: GLOW[a.risk], transparent: true, opacity, side: DoubleSide, depthWrite: false })
        const plate = new Mesh(new CircleGeometry(a.size, 48), look(0.38)), edge = new Mesh(new RingGeometry(a.size - 0.3, a.size, 48), look(1)), wall = new Mesh(new CylinderGeometry(a.size, a.size, 4, 48, 1, true).translate(0, 2, 0), look(0.2))
        plate.rotation.x = edge.rotation.x = -Math.PI / 2
        plate.position.y = 0.2
        edge.position.y = 0.24
        g.add(plate, edge, wall)
        g.position.set(a.x, 0.02, a.z)
        marks.add(g)
        plates.set(a.id, { g, x: a.x, z: a.z, r: a.size })
      }
      redraw()
    },
    send(to, actor, dark) {
      busy = !!to
      night = dark
      if (to) goal.set(to.x, 12, to.z)
      visitor.visible = actor === 'person'
      truck.visible = actor === 'truck'
      smoke.g.visible = actor === 'smoke'
      if (to) { visitor.position.set(to.x, 0.1, to.z); truck.position.set(to.x, 0.1, to.z); smoke.g.position.set(to.x, 0.1, to.z) }
      redraw()
    },
    pick(x, y) {
      mouse.set(x * 2 - 1, 1 - y * 2)
      ray.setFromCamera(mouse, camera)
      if (!ray.ray.intersectPlane(ground, v) || Math.abs(v.x) > 30 || Math.abs(v.z) > 23) return { id: null, ground: null }
      const hit = [...plates].filter(([, p]) => Math.hypot(p.x - v.x, p.z - v.z) <= p.r).sort((a, b) => a[1].r - b[1].r)[0]
      return { id: hit?.[0] ?? null, ground: [v.x, v.z] }
    },
    turn(by) { aim += by; redraw() },
    at(x, y, z) { v.set(x, y, z).project(camera); return { x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height } },
    onDraw(f) { after.push(f); f() },
    stop() { cancelAnimationFrame(frame); watcher.disconnect(); sizes.disconnect(); document.removeEventListener('visibilitychange', play); scene.traverse((o) => { if (o instanceof Mesh && o.geometry !== box) o.geometry.dispose() }); renderer.dispose() },
  }
}
