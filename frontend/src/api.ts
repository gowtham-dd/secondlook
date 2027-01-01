import { useEffect, useState } from 'react'

/** A random name for this browser, so that it can see its own AI use. It says nothing about the person. */
export const visitor = (() => {
  const made = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')
  try {
    const kept = localStorage.getItem('visitor') ?? made()
    localStorage.setItem('visitor', kept)
    return kept
  } catch { return made() }
})()

export async function call<T>(path: string, body?: unknown): Promise<T> {
  const answer = await fetch(path, body === undefined ? { headers: { 'X-Visitor': visitor } } : { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Visitor': visitor }, body: JSON.stringify(body) })
  if (answer.ok) return answer.json()
  const detail = (await answer.json().catch(() => null))?.detail
  throw new Error(typeof detail === 'string' ? detail : answer.status === 422 ? 'Something in the form is not filled in correctly.' : 'The server did not answer. Please try again.')
}

/** Loads data and says whether it is still coming or failed. */
export function useData<T>(path: string) {
  const [state, set] = useState<{ path: string; data?: T; error?: string }>({ path })
  useEffect(() => {
    let current = true
    call<T>(path).then((data) => current && set({ path, data }), (e: Error) => current && set({ path, error: e.message }))
    return () => { current = false }
  }, [path])
  return state.path === path ? state : { path }
}

/** Opens a page of this website, also when it is already open. */
export const go = (to: string) => { if (location.hash === to) dispatchEvent(new Event('hashchange')); else location.hash = to }

export const place = (zone: string) => zone.replaceAll('_', ' ')
export const clock = (time: string, seconds = false) => time.slice(11, seconds ? 19 : 16)
export const day = (time: string) => new Date(time.slice(0, 10) + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
export const percent = (x: number) => `${Math.round(x * 100)}%`
export const watch = (source: string, frame?: string) => `#/watch/${source}${frame ? `/${frame}` : ''}`
