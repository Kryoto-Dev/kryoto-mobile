// Kryoto Mobile, before the first frame (mobile.html loads this in <head>):
// the design and Shelf's options as this phone last drew them, the way
// kryo.to's designInitScript and lookInitScript do, so a phone on Classic, or
// on Compact, never shows the other look for a moment. src/mobile/design.tsx
// keeps the same keys and takes over once the app runs. A plain script (the
// app's Content Security Policy allows no inline one), and nothing else here.
;(function () {
  var html = document.documentElement
  var get = function (key) {
    try {
      return localStorage.getItem(key)
    } catch (e) {
      return null
    }
  }
  var design = get('kryo-design') === 'classic' ? 'classic' : 'shelf'
  html.setAttribute('data-design', design)
  // Shelf draws Classic's line icons.
  if (design === 'shelf') html.setAttribute('data-icons', 'classic')
  var options = { 'kryo-density': ['data-density', 'compact'], 'kryo-contrast': ['data-contrast', 'more'], 'kryo-transparency': ['data-transparency', 'solid'] }
  for (var key in options) if (get(key) === options[key][1]) html.setAttribute(options[key][0], options[key][1])
  var size = get('kryo-text-size')
  if (size === '90' || size === '112' || size === '125') html.setAttribute('data-text-size', size)
  // On the phone, Android sizes the words: this times its own font size.
  var bars = window.KryoBars
  if (bars && typeof bars.textZoom === 'function') {
    html.setAttribute('data-text-native', '')
    try {
      bars.textZoom(size === '90' || size === '112' || size === '125' ? Number(size) : 100)
    } catch (e) {
      /* the shell refused: the app tries again */
    }
  }
})()
