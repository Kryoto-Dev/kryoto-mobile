/**
 * A PC and a phone with the same games on them: what connecting is for, above
 * the Library's setup. The cells between the two light in turn, because nothing
 * has joined them yet; with reduced motion they stand lit.
 *
 * On the grid of the shared scenes (ui/pixel-scene.tsx, 48 by 24 cells), three
 * pixels to a cell.
 */
type Block = readonly [x: number, y: number, w: number, h: number]

const path = (blocks: readonly Block[]) => blocks.map(([x, y, w, h]) => `M${x} ${y}h${w}v${h}h-${w}z`).join('')

/** The PC's screen: two rows of four covers. The first is the game that is on the phone too. */
const COVERS: Block[] = [0, 7].flatMap((y) => [0, 6, 12, 18].map((x): Block => [3 + x, 4 + y, 4, 5]))
const PC = path([[1, 1, 26, 1], [0, 2, 1, 16], [27, 2, 1, 16], [1, 18, 26, 1], [11, 19, 6, 2], [8, 21, 12, 1]])
const PHONE = path([[39, 3, 8, 1], [38, 4, 1, 17], [47, 4, 1, 17], [39, 21, 8, 1]])
const SHARED = path([COVERS[0]!, [40, 6, 6, 8]])
const REST = path([...COVERS.slice(1), [40, 16, 4, 1], [40, 18, 6, 1]])

export function ConnectArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 24" width={144} height={72} fill="currentColor" shapeRendering="crispEdges" aria-hidden focusable="false" className={className}>
      <path d={REST} opacity={0.28} />
      <path d={PC} opacity={0.6} />
      <path d={PHONE} />
      <path d={SHARED} />
      {[29, 32, 35].map((x, i) => (
        <rect key={x} x={x} y={11} width={2} height={2} className="m-link-cell" style={{ animationDelay: `${i * 260}ms` }} />
      ))}
    </svg>
  )
}
