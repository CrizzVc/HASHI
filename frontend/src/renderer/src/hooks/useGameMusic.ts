import { useEffect, useState } from 'react'

type Track = Awaited<ReturnType<typeof window.api.importMusic>>[number]
export type Music = { tracks: Track[]; assignments: Record<string, string>; volume: number; enabled: boolean }
const key = 'hashi.gameMusic.v1'
const initial: Music = { tracks: [], assignments: {}, volume: 35, enabled: true }

export function useGameMusic(target: string | null): [Music, (music: Music) => void] {
  const [music, setMusic] = useState<Music>(() => {
    try { return JSON.parse(localStorage.getItem(key) || 'null') || initial }
    catch { return initial }
  })
  const track = target && music.enabled ? music.tracks.find(t => t.id === music.assignments[target]) : null
  const url = track?.url
  const volume = music.volume
  useEffect(() => {
    if (!url || !volume) return
    const audio = new Audio()
    audio.loop = true
    audio.volume = volume / 100
    const stop = (): void => audio.pause()
    const play = (): void => {
      if (document.hidden || !document.hasFocus()) return
      if (!audio.src) audio.src = url
      void audio.play().catch(() => {})
    }
    const visibility = (): void => document.hidden ? stop() : play()
    const timer = window.setTimeout(() => {
      window.addEventListener('blur', stop)
      window.addEventListener('focus', play)
      document.addEventListener('visibilitychange', visibility)
      play()
    }, 350)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('blur', stop)
      window.removeEventListener('focus', play)
      document.removeEventListener('visibilitychange', visibility)
      stop()
      audio.removeAttribute('src')
      audio.load()
    }
  }, [url, volume])
  return [music, next => {
    localStorage.setItem(key, JSON.stringify(next))
    setMusic(next)
  }]
}
