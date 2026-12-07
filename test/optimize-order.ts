/**
 * Paint-order and coordinate-space check for the content-stream optimiser.
 *
 *   npx tsx test/optimize-order.ts
 *
 * The stroke merger holds strokes back so it can emit them under one `S`. Any
 * held stroke must come out (a) before anything that paints after it in the
 * original, and (b) in the coordinate space it was written in. v2.4.0 broke
 * (b): opening a hoisted `q <group> cm` didn't flush the held strokes, so they
 * were written inside the group and drawn under its matrix. On AECOM's Cell 36
 * sheets (C-1003, C-3001) every bubble number vanished, leaving empty circles.
 *
 * Each case runs through a tiny interpreter (q/Q/cm, m/l/h/re, paint ops) that
 * lists every painted subpath in device space. Before and after must agree once
 * runs of consecutive strokes are treated as one stroke.
 */
import { optimizeContentStream } from '../src/renderer/src/pdf/optimize'

type Mat = [number, number, number, number, number, number]
const mul = (m: Mat, c: Mat): Mat => [
  m[0] * c[0] + m[1] * c[2], m[0] * c[1] + m[1] * c[3],
  m[2] * c[0] + m[3] * c[2], m[2] * c[1] + m[3] * c[3],
  m[4] * c[0] + m[5] * c[2] + c[4], m[4] * c[1] + m[5] * c[3] + c[5]
]

/** Painted events in device space: [kind, "x,y x,y …" per subpath]. */
function paints(stream: string): string[] {
  const out: { kind: string; subs: string[] }[] = []
  let ctm: Mat = [1, 0, 0, 1, 0, 0]
  const stack: Mat[] = []
  let subs: string[] = []
  let cur: string[] = []
  let nums: number[] = []
  const pt = (x: number, y: number): string => {
    const X = ctm[0] * x + ctm[2] * y + ctm[4]
    const Y = ctm[1] * x + ctm[3] * y + ctm[5]
    return `${+X.toFixed(3)},${+Y.toFixed(3)}`
  }
  const endSub = (): void => {
    if (cur.length) subs.push(cur.join(' '))
    cur = []
  }
  for (const t of stream.split(/\s+/).filter(Boolean)) {
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(t)) { nums.push(Number(t)); continue }
    switch (t) {
      case 'q': stack.push(ctm); break
      case 'Q': ctm = stack.pop() ?? [1, 0, 0, 1, 0, 0]; break
      case 'cm': ctm = mul(nums as Mat, ctm); break
      case 'm': endSub(); cur.push(pt(nums[0], nums[1])); break
      case 'l': cur.push(pt(nums[0], nums[1])); break
      case 'h': break
      case 're': {
        endSub()
        const [x, y, w, h] = nums
        subs.push([pt(x, y), pt(x + w, y), pt(x + w, y + h), pt(x, y + h)].join(' '))
        break
      }
      default: {
        endSub()
        const kind = t === 's' ? 'S' : t
        // Consecutive strokes paint the same as one stroke of all their subpaths.
        const last = out[out.length - 1]
        if (kind === 'S' && last && last.kind === 'S') last.subs.push(...subs)
        else out.push({ kind, subs })
        subs = []
      }
    }
    nums = []
  }
  return out.map((e) => `${e.kind}: ${e.subs.join(' | ')}`)
}

const CASES: [string, string][] = [
  [
    // The Cell 36 shape: a loose stroke (bubble digit), then a flattenable
    // block that hoists a scale matrix, then a white-filled bubble.
    'held stroke before a hoisted group',
    '0 0 m 10 10 l S q 0.5 0 0 0.5 100 100 cm 0 0 m 40 0 l S Q 1 g 20 20 30 30 re f'
  ],
  [
    'group switch between two hoisted groups',
    'q 2 0 0 2 0 0 cm 0 0 m 5 0 l S Q q 3 0 0 3 0 0 cm 0 0 m 5 0 l S Q 7 7 m 9 9 l S'
  ],
  [
    'stroke then fill then stroke',
    '0 0 m 10 0 l S 0 0 5 5 re f 1 1 m 4 4 l S q 1 0 0 1 50 50 cm 0 0 m 1 1 l S Q'
  ],
  [
    'nested residual matrix inside a group',
    '3 3 m 4 4 l S q 0.12 0 0 0.12 0 0 cm q 1 0 0 1 10 20 cm 0 0 m 100 0 l S Q Q 0 0 m 1 0 l f'
  ]
]

let failed = 0
for (const [name, src] of CASES) {
  const bytes = Uint8Array.from(src, (c) => c.charCodeAt(0))
  const { out } = optimizeContentStream(bytes, { tolerancePt: 0 })
  const got = String.fromCharCode(...out)
  const a = paints(src)
  const b = paints(got)
  const ok = a.length === b.length && a.every((x, i) => x === b[i])
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`)
  if (!ok) {
    failed++
    console.log('  in : ' + src)
    console.log('  out: ' + got.replace(/\s+/g, ' '))
    console.log('  want:\n    ' + a.join('\n    '))
    console.log('  got :\n    ' + b.join('\n    '))
  }
}
if (failed) {
  console.error(`${failed} case(s) changed what gets painted`)
  process.exit(1)
}
console.log('optimiser keeps paint order and coordinate space')
