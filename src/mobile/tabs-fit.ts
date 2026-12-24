import { useLayoutEffect, useState } from 'react'

/**
 * The tab bar's names in a language whose words are longer than English
 * ("Durchsuchen", "Bibliothèque"): when one does not fit beside its icon, the
 * bar is marked `data-tall` and motion.css puts every name under its icon.
 * Measured on the bar itself, so a text size or a narrow phone counts too.
 */
export function useTabsFit(key: string): (bar: HTMLElement | null) => void {
  const [bar, setBar] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => {
    if (!bar) return
    const measure = () => {
      bar.removeAttribute('data-tall')
      const names = [...bar.querySelectorAll<HTMLElement>('.m-tab__name')]
      bar.toggleAttribute('data-tall', names.some((name) => name.scrollWidth > name.clientWidth + 1))
    }
    measure()
    let live = true
    // The names are wider or narrower once the app's own font is in.
    void document.fonts?.ready.then(() => live && measure())
    const watch = new ResizeObserver(measure)
    watch.observe(bar)
    return () => {
      live = false
      watch.disconnect()
    }
  }, [bar, key])
  return setBar
}
