/** Pixel pictures, drawn from small maps. Each letter is a colour. */
export const COLOURS: Record<string, string> = { k: '#3c1c11', y: '#f2c202', o: '#d9660a', b: '#1585c0', w: '#fffaf0', g: '#00702f', r: '#c9261e', s: '#e8b48c', m: '#a9a2bd', l: '#9bbc0f', c: '#8fd0ee' }
export const MAPS = {
  person: ['....kkk....', '...kkkkk...', '...ksssk...', '...sssss...', '....sss....', '..ooooooo..', '.oo.ooo.oo.', '.s..ooo..s.', '....kkk....', '....k.k....', '...kk.kk...'],
  truck: ['...........', '......kkkk.', '......bwwbk', '......bwwbk', 'bbbbbbbbbbb', 'bbbbbbbbbby', 'bbbbbbbbbbb', '.kkk...kkk.', '.kmk...kmk.', '.kkk...kkk.', '...........'],
  drone: ['kkk.....kkk', '.k.......k.', '.kkk...kkk.', '...kkkkk...', '..kkyyykk..', '..kyyyyyk..', '..kkkkkkk..', '....bbb....', '....bwb....', '....bbb....', '...........'],
  zoom: ['..kkkkk....', '.kwwwwwk...', 'kwwywwwwk..', 'kwwywwwwk..', 'kyyyyywwk..', 'kwwywwwwk..', 'kwwywwwwk..', '.kwwwwwkk..', '..kkkkkkkk.', '.......kkkk', '........kkk'],
  closer: ['.....k.....', '....kkk....', '...kkkkk...', '.....k.....', '.....y.....', '....yyy....', '...yyyyy...', '..yyyyyyy..', '.yyyyyyyyy.', '...........', 'kkkkkkkkkkk'],
  check: ['...........', '.........gg', '........ggg', '.......ggg.', 'gg....ggg..', 'ggg..ggg...', '.gggggg....', '..gggg.....', '...gg......', '...........', '...........'],
  ask: ['.kkkkkkkkk.', 'kwwwwwwwwwk', 'kwwwkkkwwwk', 'kwwkwwwkwwk', 'kwwwwwkwwwk', 'kwwwwkwwwwk', 'kwwwwwwwwwk', 'kwwwwkwwwwk', '.kkkkkkkkk.', '..kk.......', '.kk........'],
  bell: ['....kkk....', '...kyyyk...', '..kyyyyyk..', '.kyywyyyyk.', '.kyywyyyyk.', '.kyywyyyyk.', '.kyyyyyyyk.', 'kyyyyyyyyyk', 'kkkkkkkkkkk', '....rrr....', '.....r.....'],
  moon: ['....yyy....', '..yyyy.....', '.yyyy......', '.yyy.......', 'yyyy.......', 'yyyy.......', 'yyyyy.....y', '.yyyyy..yy.', '.yyyyyyyyy.', '..yyyyyyy..', '....yyy....'],
  clock: ['...kkkkk...', '..kwwwwwk..', '.kwwwkwwwk.', 'kwwwwkwwwwk', 'kwwwwkwwwwk', 'kwwwwkkkwwk', 'kwwwwwwwwwk', 'kwwwwwwwwwk', '.kwwwwwwwk.', '..kwwwwwk..', '...kkkkk...'],
  fire: ['.....r.....', '....rr.....', '...rrr..r..', '..rrrrrrr..', '..rroorrr..', '.rroooorrr.', '.rooyyoorr.', '.rooyyyoor.', '.royyyyoor.', '..ryyyyor..', '...rrrrr...'],
  vent: ['..mmmmmmm..', '..mkkkkkm..', '..mmmmmmm..', '..mkkkkkm..', '..mmmmmmm..', '..mkkkkkm..', '..mmmmmmm..', '...mmmmm...', '...mmmmm...', '.kkkkkkkkk.', '...........'],
  battery: ['...........', '.kkkkkkkkk.', '.kwwwwwwwkk', '.kggwwwwwkk', '.kggwwwwwkk', '.kggwwwwwkk', '.kwwwwwwwkk', '.kkkkkkkkk.', '...........', '...........', '...........'],
  memory: ['.kkkkkkkkk.', '.kbbbbbbbk.', '.kbwwwwwbk.', '.kbwkkkwbk.', '.kbwwwwwbk.', '.kbbbbbbbk.', '.kbbbbbbbk.', '.kbmmmmmbk.', '.kbmkmmmbk.', '.kbmkmmmbk.', '.kkkkkkkkk.'],
  shield: ['.kkkkkkkkk.', '.kggggwwwk.', '.kggggwwwk.', '.kggggwwwk.', '.kwwwwgggk.', '.kwwwwgggk.', '.kwwwwgggk.', '..kwwwggk..', '...kwwgk...', '....kkk....', '.....k.....'],
  chart: ['k..........', 'k.......oo.', 'k.......oo.', 'k....yy.oo.', 'k....yy.oo.', 'k....yy.oo.', 'k.bb.yy.oo.', 'k.bb.yy.oo.', 'k.bb.yy.oo.', 'k.bb.yy.oo.', 'kkkkkkkkkkk'],
  house: ['.....r.....', '....rrr....', '...rrrrr...', '..rrrrrrr..', '.rrrrrrrrr.', '..kwwwwwk..', '..kwbbwwk..', '..kwbbwkk..', '..kwwwwkk..', '..kkkkkkk..', '...........'],
  field: ['...........', 'g..g..g..g.', 'gg.gg.gg.gg', '.g..g..g..g', 'ooooooooooo', 'g..g..g..g.', 'gg.gg.gg.gg', '.g..g..g..g', 'ooooooooooo', '...........', '...........'],
  sun: ['.....y.....', '.y.......y.', '....yyy....', '...yyyyy...', 'y.yyyyyyy.y', '...yyyyy...', '....yyy....', '.y.......y.', '.....y.....', '...........', '...........'],
  crane: ['.yyyyyyyyyk', '.y.y.....kk', '.k.y.......', '.k.y.......', 'ooo.y......', 'ooo.y......', '...yyy.....', '...y.y.....', '...yyy.....', '..kkkkk....', '...........'],
  land: ['...........', '...g.......', '..ggg......', '..ggg...g..', '...k...ggg.', '...k....k..', 'ggggggggggg', 'ooooooooooo', '.ooooooooo.', '...........', '...........'],
  play: ['.kkkkkkkkk.', 'kbbbbbbbbbk', 'kbbwbbbbbbk', 'kbbwwwbbbbk', 'kbbwwwwwbbk', 'kbbwwwwwwbk', 'kbbwwwwwbbk', 'kbbwwwbbbbk', 'kbbwbbbbbbk', 'kbbbbbbbbbk', '.kkkkkkkkk.'],
  chip: ['..k.k.k.k..', '.kkkkkkkkk.', 'kkgggggggkk', '.kgyyyyygk.', 'kkgygggygkk', '.kgygwgygk.', 'kkgygggygkk', '.kgyyyyygk.', 'kkgggggggkk', '.kkkkkkkkk.', '..k.k.k.k..'],
  live: ['...........', '.r.......r.', 'r..r...r..r', 'r.r.....r.r', 'r.r.rrr.r.r', 'r.r.rrr.r.r', 'r.r.rrr.r.r', 'r.r.....r.r', 'r..r...r..r', '.r.......r.', '...........'],
  guard: ['....bbb....', '...bbbbb...', '...ksssk...', '...sssss...', '....sss....', '..bbbbbbb..', '.bb.byb.bb.', '.s..bbb..s.', '....kkk....', '....k.k....', '...kk.kk...'],
  drop: ['.....b.....', '.....b.....', '....bbb....', '....bbb....', '...bbbbb...', '...bbbbb...', '..bbwbbbb..', '..bwbbbbb..', '..bbbbbbb..', '...bbbbb...', '....bbb....'],
  note: ['.kkkkkkkk..', '.kwwwwwwkk.', '.kwwwwwwwk.', '.kwkkkkwwk.', '.kwwwwwwwk.', '.kwkkkkkwk.', '.kwwwwwwwk.', '.kwkkkwwwk.', '.kwwwwwwwk.', '.kkkkkkkkk.', '...........'],
  eye: ['...........', '...kkkkk...', '..kwwwwwk..', '.kwwbbbwwk.', 'kwwbbkbbwwk', 'kwwbkkkbwwk', 'kwwbbkbbwwk', '.kwwbbbwwk.', '..kwwwwwk..', '...kkkkk...', '...........'],
  lock: ['...kkkkk...', '..kk...kk..', '..kk...kk..', '..kk...kk..', '.kkkkkkkkk.', '.kyyyyyyyk.', '.kyyykyyyk.', '.kyyykyyyk.', '.kyyyyyyyk.', '.kkkkkkkkk.', '...........'],
  mic: ['....kkk....', '...krrrk...', '...krwrk...', '...krrrk...', '.k.krrrk.k.', '.k.krrrk.k.', '.k..kkk..k.', '.kk.....kk.', '..kkkkkkk..', '.....k.....', '...kkkkk...'],
  send: ['kk.........', 'kbkk.......', 'kbbbkk.....', '.kbbbbkk...', '.kbbbbbbkk.', '..kkkkkbbbk', '.kbbbbbbkk.', '.kbbbbkk...', 'kbbbkk.....', 'kbkk.......', 'kk.........'],
  close: ['kk.......kk', 'kkk.....kkk', '.kkk...kkk.', '..kkk.kkk..', '...kkkkk...', '....kkk....', '...kkkkk...', '..kkk.kkk..', '.kkk...kkk.', 'kkk.....kkk', 'kk.......kk'],
} as const
export type IconName = keyof typeof MAPS

export const Icon = ({ name, size = 44, label }: { name: IconName; size?: number; label?: string }) => (
  <svg className="icon" viewBox="0 0 11 11" width={size} height={size} shapeRendering="crispEdges" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    {MAPS[name].flatMap((row, y) => [...row].map((c, x) => (c === '.' ? null : <rect key={`${x}-${y}`} x={x} y={y} width="1.02" height="1.02" fill={COLOURS[c]} />)))}
  </svg>
)

/** The logo: a small drone with two lenses. The first look glances, the second one is focused. */
export const MARK = ['kkkkkk......kkkkkk', '..kk..........kk..', '..kkkkkkkkkkkkkk..', '.kkyyyyyyyyyyyykk.', 'kkyyyyyyyyyyyyyykk', 'kyykkkkyyyykkkkyyk', 'kykwwwwkyykcccckyk', 'kykwwbbkyykcbbckyk', 'kykwwbbkyykcbbckyk', 'kykwwwwkyykcccckyk', 'kyykkkkyyyykkkkyyk', 'kkyyyyyyyyyyyyyykk', '.kkkkkkkkkkkkkkkk.']
const LENSES = [['.kkkkk.', 'kwwwwwk', 'kwwwbbk', 'kwwwbbk', 'kwwwwwk', 'kwwwwwk', '.kkkkk.'], ['.kkkkk.', 'kyyyyyk', 'kybbbyk', 'kybwbyk', 'kybbbyk', 'kyyyyyk', '.kkkkk.']]
const Pixels = ({ map, height }: { map: string[]; height: number }) => (
  <svg viewBox={`0 0 ${map[0].length} ${map.length}`} height={height} width={(height * map[0].length) / map.length} shapeRendering="crispEdges" aria-hidden="true">
    {map.flatMap((row, y) => [...row].map((c, x) => (c === '.' ? null : <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={COLOURS[c]} />)))}
  </svg>
)
export const Mark = ({ height = 30 }: { height?: number }) => <Pixels map={MARK} height={height} />

/** The name, where the two o of "Look" are the two lenses. */
export const Logo = ({ size = 16 }: { size?: number }) => (
  <span className="logo" role="img" aria-label="SecondLook" style={{ fontSize: size }}>
    <Mark height={size * 1.9} /><span aria-hidden="true">Second<b>L{LENSES.map((l, i) => <Pixels key={i} map={l} height={size * 0.95} />)}k</b></span>
  </span>
)

/** Drifting pixel clouds. They move slower than the page. */
export const Clouds = ({ tone = '#fff6dc' }: { tone?: string }) => (
  <div className="clouds" aria-hidden="true">
    {[0, 1, 2, 3].map((i) => <svg key={i} viewBox="0 0 24 10" shapeRendering="crispEdges" fill={tone}><path d="M5 2h6v-2h5v2h3v3h3v3H0V5h5z" /></svg>)}
  </div>
)
