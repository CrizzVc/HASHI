import { useEffect, useState } from 'react'
import { translations } from '../translations'
import logo from '../assets/tiendas/EpicLogo.png'

export default function EpicSettings({
  es,
  apply
}: {
  es: boolean
  apply: (games: EpicEntry[]) => void
}): React.JSX.Element {
  const t = translations[es ? 'es' : 'en'].epic
  const [profile, setProfile] = useState<EpicProfile | null>(null)
  const [state, setState] = useState<EpicState | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [locked, setLocked] = useState(true)
  const code = (error: unknown): string =>
    String(error).match(/EPIC_[A-Z_]+/)?.[0] || 'EPIC_RESPONSE'
  useEffect(() => {
    let active = true
    localStorage.removeItem('hashi.epic.profile')
    window.api
      .epicState()
      .then((value) => {
        if (active) setState(value)
      })
      .catch((err) => {
        if (active) setError(code(err))
      })
    Promise.resolve()
      .then(() => (active ? window.api.epicAccount() : null))
      .then((value) => {
        if (active) setProfile(value)
      })
      .catch((err) => {
        if (active) setError(code(err))
      })
      .finally(() => {
        if (active) setLocked(false)
      })
    return () => {
      active = false
    }
  }, [])

  const disconnect = !!profile || error === 'EPIC_STORAGE'
  async function run(action: 'account' | 'manual' | 'file' | keyof EpicOptions): Promise<void> {
    setBusy(action)
    setError('')
    try {
      if (action === 'account') {
        setProfile(disconnect ? await window.api.unlinkEpic() : await window.api.linkEpic())
      } else if (action === 'manual' || action === 'file') {
        const result = await window.api.syncEpic(action)
        if (result) {
          if (result.report.imported || result.report.updated) apply(result.games)
          setState((prev) => prev && { ...prev, report: result.report })
        }
      } else if (state) {
        const options = await window.api.setEpicOptions({
          ...state.options,
          [action]: !state.options[action]
        })
        setState({ ...state, options })
      }
    } catch (err) {
      if (code(err) === 'EPIC_REVOKE') setProfile(null)
      setError(code(err))
    } finally {
      setBusy('')
    }
  }

  const missing = state?.missingConfig ?? []
  const report = state?.report
  return (
    <>
      <div className="hashi-row">
        <img alt="Epic Games" src={logo} width={44} />
        <strong>
          Epic Games ·{' '}
          {profile ? profile.name + ' · ' + (profile.warning ? t.offline : t.online) : t.unlinked}
        </strong>
        <button disabled={!!busy || locked || (!disconnect && missing.length > 0)} onClick={() => run('account')}>
          {disconnect ? t.unlink : t.link}
        </button>
      </div>
      {missing.length > 0 && (
        <div role="status">
          <strong>{t.EPIC_CONFIG} {missing.join(', ')}.</strong>
          <p>{t.configHelp} <code>npm.cmd run dev:epic</code></p>
        </div>
      )}
      <p>{t.info}</p>
      {state && (
        <>
          {(
            [
              'detectLocal',
              'importInstalled',
              'importUninstalled',
              'updateMetadata',
              'autoSync'
            ] as const
          ).map((key) => (
            <button
              key={key}
              disabled={!!busy}
              aria-pressed={state.options[key]}
              onClick={() => run(key)}
            >
              {state.options[key] ? '✓ ' : '○ '}
              {t[key]}
            </button>
          ))}
          <div className="hashi-row">
            <button
              disabled={!!busy || (!state.options.detectLocal && !state.options.importUninstalled)}
              onClick={() => run('manual')}
            >
              {t.sync}
            </button>
            {state.options.importUninstalled && (
              <button disabled={!!busy} onClick={() => run('file')}>
                {t.file}
              </button>
            )}
          </div>
        </>
      )}
      <div role="status">
        {busy && (
          <p>
            <progress /> {busy === 'account' && !disconnect ? t.waiting : t.busy}
          </p>
        )}
        {(error || profile?.warning) && <p>{t[error || profile!.warning!] || t.EPIC_RESPONSE}</p>}
        {report && (
          <>
            <p>
              {t.last} · {new Date(report.lastSync).toLocaleString(es ? 'es' : 'en')}
            </p>
            <p>
              {t.found} {report.found} · {t.imported} {report.imported} · {t.updated}{' '}
              {report.updated} · {t.skipped} {report.skipped}
            </p>
            {report.warnings.map((w) => (
              <p key={w}>{t[w]}</p>
            ))}
          </>
        )}
      </div>
    </>
  )
}
