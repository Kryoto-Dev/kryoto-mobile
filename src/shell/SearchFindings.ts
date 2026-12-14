/**
 * Kryoto Mobile's stand-in for Kryoto Desktop's shell/SearchFindings.tsx, for
 * the shared lib/popup.ts: only the type its `showSearch` takes. The phone has
 * no menu view over a Store, so nothing here ever opens one.
 */
export type FindingsView = {
  rows: { key: string }[]
  active: number
  q: string
  empty: string
  label: string
  keys: { move: string; open: string; close: string }
}
