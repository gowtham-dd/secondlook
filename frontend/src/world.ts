/** The site in 3D: a clay model with a drone. The home page flies through it, the dashboard shows it as a map. */
import {
  AmbientLight, BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, Group, HemisphereLight, IcosahedronGeometry, InstancedMesh, MathUtils, Matrix4, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, PCFShadowMap, PerspectiveCamera, PointLight, RingGeometry, Scene, Vector3, WebGLRenderer,
} from 'three'

type V3 = [number, number, number]
/** One stop of the flight: where the camera and the drone are, what colour the sky has, and on which side the words stand. */
export type Stop = { eye: V3; at: V3; drone: V3; sky: string; side: -1 | 0 | 1; beam?: number; night?: number }

export const STOPS: Stop[] = [
  { eye: [50, 38, 60], at: [1, 1, 1], drone: [4, 15, 10], sky: '#8cc8de', side: -1, beam: 0.25 },
  { eye: [20, 58, 26], at: [14, 0, 2], drone: [17, 24, 8], sky: '#8cc8de', side: 1, beam: 0.35 },
  { eye: [35, 9, 19], at: [24, 3.3, 4], drone: [22, 6.4, 6], sky: '#f2c202', side: -1, beam: 0.9 },
  { eye: [-16, 14, 28], at: [-2, 8.5, 8], drone: [-2, 9.5, 8], sky: '#e9e3d2', side: 1, beam: 0.3 },
  { eye: [30, 12, 12], at: [15, 2, -5], drone: [9, 11, -2], sky: '#f08a3c', side: -1, beam: 0.3 },
  { eye: [-3, 8, 38], at: [7, 2.5, 19], drone: [3, 9, 17], sky: '#101c38', side: 1, beam: 0.9, night: 1 },
  { eye: [-40, 44, 54], at: [0, 0, 2], drone: [-2, 3, 8], sky: '#8cc8de', side: 0, beam: 0 },
]
export const PLACES: Record<string, V3> = { main_gate: [7, 5, 18], garage: [15, 7.5, -8], fence: [26, 4.5, 4], storage: [-19, 10.5, 9] }

const CLAY = '#f4f0ea', STONE = '#dcd8e6', YELLOW = '#f2c202', BLUE = '#1585c0', BROWN = '#43241a', ORANGE = '#d9660a', GREEN = '#4f8f4a'
const box = new BoxGeometry(1, 1, 1)
const paints = new Map<string, MeshLambertMaterial>()
const paint = (c: string) => paints.get(c) ?? (paints.set(c, new MeshLambertMaterial({ color: c, flatShading: true })), paints.get(c)!)

function add(to: Group, geometry: BufferGeometry, color: string, at: V3, size: V3 = [1, 1, 1], turn: V3 = [0, 0, 0]) {
  const m = new Mesh(geometry, paint(color))
  m.position.set(...at)
  m.scale.set(...size)
  m.rotation.set(...turn)
  m.castShadow = m.receiveShadow = true
  to.add(m)
  return m
}
/** A block that stands on the ground. */
const block = (to: Group, color: string, x: number, z: number, w: number, h: number, d: number, y = 0) => add(to, box, color, [x, y + h / 2, z], [w, h, d])

function many(to: Group, geometry: BufferGeometry, color: string, places: { at: V3; size?: V3; turn?: number }[]) {
  const all = new InstancedMesh(geometry, paint(color), places.length), m = new Matrix4(), s = new Matrix4()
  places.forEach(({ at, size = [1, 1, 1], turn = 0 }, i) => all.setMatrixAt(i, m.makeRotationY(turn).setPosition(...at).multiply(s.makeScale(...size))))
  all.castShadow = all.receiveShadow = true
  to.add(all)
}

function person(shirt: string, trousers = BROWN) {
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

function car(color: string, truck = false) {
  const g = new Group(), long = truck ? 5 : 3.8
  block(g, color, 0, 0, long, 0.8, 1.8, 0.45)
  block(g, color, truck ? 0.35 : -0.2, 0, truck ? 1.7 : 2, 0.8, 1.6, 1.25)
  block(g, '#2c3b55', truck ? 0.35 : -0.2, 0, truck ? 1.74 : 2.04, 0.45, 1.64, 1.4)
  if (truck) block(g, '#243049', -1.55, 0, 1.7, 0.1, 1.5, 1.22)
  for (const x of [-long / 3.2, long / 3.2]) for (const z of [-0.85, 0.85]) add(g, new CylinderGeometry(0.42, 0.42, 0.3, 10), BROWN, [x, 0.42, z], [1, 1, 1], [Math.PI / 2, 0, 0])
  return g
}

function makeDrone() {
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

function site() {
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
  // A bin beside the person at the fence: the kind of thing that fools a detector
  add(g, new CylinderGeometry(0.5, 0.42, 1.3, 10), '#8c9098', [24.6, 0.65, 7.4])
  add(g, new CylinderGeometry(0.56, 0.56, 0.16, 10), CLAY, [24.6, 1.36, 7.4])
  return g
}

function cloud(x: number, y: number, z: number, size: number) {
  const g = new Group()
  for (const [cx, cy, w, h] of [[0, 0, 7, 1.4], [-0.8, 1.2, 4.4, 1.5], [1.6, 0.9, 2.4, 1.2], [-0.4, 2.3, 2.2, 1]]) {
    const m = block(g, '#fff8e6', cx, 0, w, h, 2.2, cy)
    m.castShadow = false
  }
  g.position.set(x, y, z)
  g.scale.setScalar(size)
  return g
}

export type World = { go: (progress: number, jump?: boolean) => void; look: (x: number, y: number) => void; place: (at: V3) => { x: number; y: number; seen: boolean }; onDraw: (f: () => void) => void; stop: () => void }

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
  const gateLamps = [2.4, 11.6].map((x) => { const l = new PointLight('#ffc04a', 0, 16, 1.3); l.position.set(x, 5, 21.6); scene.add(l); return l })

  let goal = 0, now = 0, width = 1, height = 1, mouseX = 0, mouseY = 0, easeX = 0, easeY = 0, frame = 0, last = performance.now(), seen = true
  const after: (() => void)[] = []
  const eye = new Vector3(), at = new Vector3(), spot = new Vector3(), a = new Color(), b = new Color(), v = new Vector3()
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
    const dt = Math.min(0.05, (time - last) / 1000), t = calm ? 0 : time / 1000
    last = time
    now = calm ? goal : MathUtils.damp(now, goal, 5, dt)
    easeX = MathUtils.damp(easeX, mouseX, 4, dt)
    easeY = MathUtils.damp(easeY, mouseY, 4, dt)
    const i = Math.min(STOPS.length - 2, Math.floor(now)), one = STOPS[i], two = STOPS[i + 1]
    const k = map ? 0 : MathUtils.smootherstep(now - i, 0.12, 0.88)
    const night = MathUtils.lerp(one.night ?? 0, two.night ?? 0, k), shine = MathUtils.lerp(one.beam ?? 0, two.beam ?? 0, k), narrow = camera.aspect < 0.9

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
    eye.sub(at).multiplyScalar(map ? Math.max(1, 1.7 / camera.aspect) : narrow ? 1.55 : Math.max(1, 1.25 / camera.aspect)).add(at)
    camera.position.copy(eye)
    if (!map) camera.position.add(v.set(easeX * 2.2, -easeY * 1.4, -easeX * 1.2).multiplyScalar(eye.distanceTo(at) / 60))
    camera.lookAt(at)
    const side = map ? 0 : MathUtils.lerp(one.side, two.side, k)
    // The model moves aside for the words: sideways on wide screens, up on narrow ones
    if (narrow && !map) camera.setViewOffset(width, height, 0, height * (now < 1 ? -0.22 + now * 0.42 : 0.2 * Math.min(1, Math.abs(side) + 0.2)), width, height)
    else camera.setViewOffset(width, height, side * width * (now < 1 ? 0.24 - now * 0.04 : 0.2), 0, width, height)
    camera.updateProjectionMatrix()

    if (!map) sky.copy(a.set(one.sky)).lerp(b.set(two.sky), k)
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
    light.opacity = shine * 0.5
    lamp.position.copy(drone.position).setY(Math.max(2, drone.position.y - 2))
    lamp.intensity = night * 30

    const drive = map ? 1 : MathUtils.smoothstep(now, 3.2, 4.1) // the truck comes in while you scroll to the fourth stop
    truck.position.set(MathUtils.lerp(7, 12.6, MathUtils.smoothstep(drive, 0.45, 0.8)), 0.1, drive < 0.6 ? MathUtils.lerp(20, -1, drive / 0.6) : MathUtils.lerp(-1, -6.3, (drive - 0.6) / 0.4))
    truck.rotation.y = drive > 0.5 && drive < 0.72 ? MathUtils.lerp(Math.PI / 2, 0.5, Math.sin(((drive - 0.5) / 0.22) * Math.PI)) : Math.PI / 2
    const pulse = calm ? 0.4 : (time / 1400) % 1
    rings.forEach((ring, n) => {
      const on = map ? 1 : n === 0 ? 1 - Math.min(1, Math.abs(now - 2) * 1.6) : night
      ring.scale.setScalar(0.8 + pulse * 1.5)
      ;(ring.material as MeshBasicMaterial).opacity = Math.max(0, on) * (1 - pulse)
    })
    visitor.position.x = 8.4 + Math.sin(t * 0.7) * 0.35
    clouds.forEach((c, n) => (c.position.x += calm ? 0 : Math.sin(t * 0.1 + n) * 0.004))
    renderer.render(scene, camera)
    after.forEach((f) => f())
  }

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
    onDraw(f) { after.push(f); f() },
    stop() { cancelAnimationFrame(frame); watcher.disconnect(); sizes.disconnect(); document.removeEventListener('visibilitychange', play); scene.traverse((o) => { if (o instanceof Mesh) o.geometry !== box && o.geometry.dispose() }); renderer.dispose() },
  }
}
