import '@fontsource/press-start-2p/latin-400.css'
import '@fontsource-variable/dm-sans/wght.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import '@fontsource/jetbrains-mono/latin-700.css'
import './style.css'
import './home.css'
import './board.css'
import './detail.css'
import './chat.css'
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Chat } from './Chat'
import { Dashboard } from './Dashboard'
import { Home } from './Home'
import { Live } from './Live'
import { Search } from './Search'
import { TryIt } from './TryIt'
import { Watch } from './Watch'

const PAGES = { home: ['Story', Home], dashboard: ['Dashboard', Dashboard], live: ['Live', Live], watch: ['Replay', Watch], search: ['Search', Search], try: ['Try it', TryIt] } as const
type Page = keyof typeof PAGES

const decoded = (part: string) => { try { return decodeURIComponent(part) } catch { return '' } }

function App() {
  const [{ hash, visit }, setAt] = useState({ hash: location.hash, visit: 0 })
  useEffect(() => {
    const changed = () => setAt((old) => ({ hash: location.hash, visit: old.visit + 1 }))
    addEventListener('hashchange', changed)
    return () => removeEventListener('hashchange', changed)
  }, [])
  const parts = hash.replace(/^#\//, '').split('/').map(decoded)
  const page = (parts[0] in PAGES ? parts[0] : 'home') as Page
  const View = PAGES[page][1]
  return (
    <>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus() }}>Skip to content</a>
      <header className="top">
        <a className="brand" href="#/home"><img src="/icon.svg" alt="" width="34" height="34" />SecondLook</a>
        <nav aria-label="Pages">
          {(Object.keys(PAGES) as Page[]).map((p) => <a key={p} href={`#/${p}`} aria-current={p === page ? 'page' : undefined}>{PAGES[p][0]}</a>)}
        </nav>
      </header>
      <main id="main" className={page === 'home' || page === 'dashboard' || page === 'live' ? 'full' : ''} tabIndex={-1} key={page}><View key={page === 'watch' ? page : visit} rest={parts.slice(1)} /></main>
      <footer>
        <div className="ridge" aria-hidden="true" />
        <p className="brand"><img src="/icon.svg" alt="" width="30" height="30" />SecondLook</p>
        <p>Drone video: <a href="https://mevadata.org" target="_blank" rel="noreferrer">MEVA</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>, shortened and made smaller. Telemetry and site rules are simulated.</p>
      </footer>
      <Chat />
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
