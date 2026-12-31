import { useState } from 'react'
import type { Music } from '../hooks/useGameMusic'

export function MusicSettings({ es, games, music, update }: {
  es: boolean
  games: { id: string; name: string }[]
  music: Music
  update: (music: Music) => void
}): React.JSX.Element {
  const t = (a: string, b: string): string => es ? a : b
  const [target, setTarget] = useState('home')
  const [preview, setPreview] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [query, setQuery] = useState('')
  const selected = music.assignments[target]
  const assign = (id: string): void => update({ ...music, assignments: { ...music.assignments, [target]: id } })
  const matches = games.filter(game => game.name.toLowerCase().includes(query.toLowerCase()))
  async function change(removeId?: string): Promise<void> {
    setBusy(true)
    setError('')
    try {
      if (removeId) {
        if (preview === removeId) setPreview('')
        await window.api.removeMusic(removeId)
        update({ ...music, tracks: music.tracks.filter(track => track.id !== removeId),
          assignments: Object.fromEntries(Object.entries(music.assignments).filter(([, id]) => id !== removeId)) })
      } else {
        const tracks = await window.api.importMusic()
        if (tracks.length) update({ ...music, tracks: [...music.tracks, ...tracks] })
      }
    } catch { setError(t('No se pudo actualizar la música.', 'Could not update music.')) }
    finally { setBusy(false) }
  }
  const playing = music.tracks.find(track => track.id === preview)
  return <section className="switch-settings-panel hashi-options">
    <h2>{t('Música de juegos', 'Game music')}</h2>
    <div className="hashi-row">
      <button aria-pressed={music.enabled} disabled={busy} onClick={() => update({ ...music, enabled: !music.enabled })}>
        {t('Reproducir al enfocar', 'Play on focus')} · {music.enabled ? 'ON' : 'OFF'}
      </button>
      <button disabled={busy} onClick={() => change()}>{t('Importar audio', 'Import audio')}</button>
    </div>
    <div className="hashi-row">
      <strong>{t('Volumen', 'Volume')} · {music.volume}%</strong>
      {[-5, 5].map(step => <button key={step} disabled={busy} onClick={() => update({ ...music,
        volume: Math.min(100, Math.max(0, music.volume + step)) })}>{step < 0 ? '−' : '+'}</button>)}
    </div>
    <p>{t('Elige un juego y asígnale una pista. Al eliminarla solo se borra la copia de HASHI y sus asignaciones.',
      'Choose a game and assign a track. Removing a track deletes only the HASHI copy and its assignments.')}</p>
    <input aria-label={t('Buscar juego', 'Search games')} placeholder={t('Buscar juego', 'Search games')}
      value={query} onChange={e => { setQuery(e.target.value); setTarget('home') }} />
    <select aria-label={t('Destino', 'Target')} value={target} onChange={e => setTarget(e.target.value)}>
      <option value="home">{t('Inicio', 'Home')}</option>
      {matches.map(game => <option key={game.id} value={game.id}>{game.name}</option>)}
    </select>
    {selected && <button disabled={busy} onClick={() => assign('')}>{t('Quitar asignación', 'Clear assignment')}</button>}
    {playing && <audio key={playing.id} controls autoPlay src={playing.url}
      ref={el => { if (el) el.volume = music.volume / 100 }}
      onError={() => setError(t('No se pudo reproducir la pista.', 'Could not play track.'))} />}
    {error && <p role="alert">{error}</p>}
    {music.tracks.map(track => <div key={track.id} className="hashi-row">
      <strong>{track.name}</strong>
      <button onClick={() => setPreview(preview === track.id ? '' : track.id)}>
        {preview === track.id ? t('Parar', 'Stop') : t('Escuchar', 'Preview')}
      </button>
      <button aria-pressed={selected === track.id} disabled={busy} onClick={() => assign(track.id)}>
        {selected === track.id ? '✓ ' + t('Asignada', 'Assigned') : t('Asignar', 'Assign')}
      </button>
      <button disabled={busy} onClick={() => change(track.id)}>{t('Eliminar', 'Remove')}</button>
    </div>)}
  </section>
}
