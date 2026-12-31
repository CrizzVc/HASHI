import { useState } from 'react'
import EpicSettings from './EpicSettings'

type Store = 'epic' | 'microsoft'
export type StoreGame = Awaited<ReturnType<typeof window.api.scanStore>>[number]

export default function StoreSettings({
  es,
  games,
  add,
  applyEpic
}: {
  applyEpic: (games: EpicEntry[]) => void
  es: boolean
  games: StoreGame[]
  add: (games: StoreGame[]) => Promise<void>
}): React.JSX.Element {
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState('')
  const [results, setResults] = useState<StoreGame[]>([])
  const [selected, setSelected] = useState<string[]>([])
  const t = (a: string, b: string): string => (es ? a : b)

  async function scan(store: Store): Promise<void> {
    setBusy(t('Buscando juegos instalados…', 'Scanning installed games…'))
    setResults([])
    setMessage('')
    try {
      const seen = new Set(games.flatMap((g) => [g.id, g.exePath.toLowerCase()]))
      const found = await window.api.scanStore(store)
      const fresh = found.filter(
        (g) =>
          !seen.has(g.id) &&
          !seen.has(g.exePath.toLowerCase()) &&
          (!g.executable || !seen.has(g.executable.toLowerCase()))
      )
      setResults(fresh)
      setSelected(fresh.map((g) => g.id))
      if (!fresh.length)
        setMessage(t('No hay juegos nuevos para importar.', 'No new games to import.'))
    } catch {
      setMessage(
        t('No se pudo consultar la biblioteca de Windows.', 'Could not scan the Windows library.')
      )
    } finally {
      setBusy('')
    }
  }

  return (
    <section className="switch-settings-panel hashi-options">
      <h2>{t('Plataformas', 'Platforms')}</h2>
      <EpicSettings es={es} apply={applyEpic} />
      <div className="hashi-row">
        <button disabled={!!busy} onClick={() => scan('epic')}>
          {t('Elegir instalados de Epic', 'Choose installed Epic games')}
        </button>
        <button disabled={!!busy} onClick={() => scan('microsoft')}>
          {t('Buscar en Microsoft Store y Xbox', 'Scan Microsoft Store and Xbox')}
        </button>
      </div>
      <p role="status">{busy || message}</p>
      {results.length > 0 && (
        <>
          <div className="hashi-row">
            <button onClick={() => setSelected(selected.length ? [] : results.map((g) => g.id))}>
              {selected.length
                ? t('Desmarcar todos', 'Clear all')
                : t('Marcar todos', 'Select all')}
            </button>
            <button
              disabled={!selected.length || !!busy}
              onClick={async () => {
                setBusy(t('Importando…', 'Importing…'))
                try {
                  await add(results.filter((g) => selected.includes(g.id)))
                  setMessage(
                    t('Añadidos a tu biblioteca local', 'Added to local library') +
                      ' · ' +
                      selected.length
                  )
                  setResults([])
                } catch {
                  setMessage(t('No se pudo guardar la biblioteca.', 'Could not save the library.'))
                } finally {
                  setBusy('')
                }
              }}
            >
              {t('Importar', 'Import')} · {selected.length}
            </button>
          </div>
          {results.map((game) => (
            <button
              key={game.id}
              aria-pressed={selected.includes(game.id)}
              onClick={() =>
                setSelected((prev) =>
                  prev.includes(game.id) ? prev.filter((id) => id !== game.id) : [...prev, game.id]
                )
              }
            >
              {selected.includes(game.id) ? '✓  ' : '○  '}
              {game.name}
            </button>
          ))}
        </>
      )}
    </section>
  )
}
