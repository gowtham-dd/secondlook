import '@fontsource/press-start-2p/latin-400.css'
import '@fontsource-variable/dm-sans/wght.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import '@fontsource/jetbrains-mono/latin-700.css'
import './style.css'
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Ask } from './Ask'
import { How } from './How'
import { Search } from './Search'
import { TryIt } from './TryIt'
import { Watch } from './Watch'

const PAGES = { watch: ['Watch', Watch], search: ['Search', Search], ask: ['Ask', Ask], try: ['Try it', TryIt], how: ['How it works', How] } as const
type Page = keyof typeof PAGES

function App() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const changed = () => setHash(location.hash)
    addEventListener('hashchange', changed)
    return () => removeEventListener('hashchange', changed)
  }, [])
  const parts = hash.replace(/^#\//, '').split('/').map(decodeURIComponent)
  const page = (parts[0] in PAGES ? parts[0] : 'watch') as Page
  const View = PAGES[page][1]
  return (
    <>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus() }}>Skip to content</a>
      <header className="top">
        <a className="brand" href="#/watch"><img src="/icon.svg" alt="" width="34" height="34" />SecondLook</a>
        <nav aria-label="Pages">
          {(Object.keys(PAGES) as Page[]).map((p) => <a key={p} href={`#/${p}`} aria-current={p === page ? 'page' : undefined}>{PAGES[p][0]}</a>)}
        </nav>
      </header>
      <main id="main" tabIndex={-1} key={page}><View key={page} rest={parts.slice(1)} /></main>
      <footer>
        <p>Drone video: <a href="https://mevadata.org" target="_blank" rel="noreferrer">MEVA</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>, shortened and made smaller. Telemetry and site rules are simulated.</p>
      </footer>
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
