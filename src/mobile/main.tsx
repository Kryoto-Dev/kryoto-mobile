import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../styles.css'
import './motion.css'
import '../styles/shelf.css'
import { App } from '@/mobile/App'
import { Boundary } from '@/mobile/Boundary'
import { trackSystemBars } from '@/mobile/bars'
import { PixelIconMotion } from '@/ui/pixel-icons-motion'
import { watchImageStates } from '@/lib/image-states'

trackSystemBars()
// A picture that fails leaves its box, never the broken-image icon (styles/shelf.css).
watchImageStates()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PixelIconMotion />
    {/* The last stop: a fault outside every tab and page starts the app again. */}
    <Boundary onRetry={() => location.reload()}>
      <App />
    </Boundary>
  </StrictMode>,
)
