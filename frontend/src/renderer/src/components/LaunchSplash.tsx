import { useCallback, useRef, useState } from 'react'
import './launcherExtras.css'

type SplashGame = {
  name: string
  heroImageUrl?: string | null
  gridImageUrl?: string | null
  logoImageUrl?: string | null
  iconDataUrl?: string | null
}

export function useLaunchSplash(): {
  splash: React.JSX.Element | null
  launch: (target: SplashGame, run: () => Promise<unknown>) => Promise<void>
  pending: React.RefObject<boolean>
} {
  const [game, setGame] = useState<SplashGame | null>(null)
  const pending = useRef(false)
  const finish = useRef<(() => void) | null>(null)
  const launch = useCallback(async (target: SplashGame, run: () => Promise<unknown>) => {
    if (pending.current) return
    pending.current = true
    try {
      await new Promise<void>(resolve => {
        const timer = window.setTimeout(resolve, 2400)
        finish.current = () => { window.clearTimeout(timer); resolve() }
        setGame(target)
      })
      await run()
    } finally {
      finish.current = null
      pending.current = false
      setGame(null)
    }
  }, [])
  const art = game?.heroImageUrl || game?.gridImageUrl
  const logo = game?.logoImageUrl || game?.iconDataUrl
  const splash = game && <div className="hashi-splash" role="status" aria-label={game.name}>
    <div className="hashi-splash-scene" onAnimationEnd={event => {
      if (event.target === event.currentTarget) finish.current?.()
    }}>
      {art && <img className="hashi-splash-art" src={art} alt="" onError={e => { e.currentTarget.hidden = true }} />}
      {logo && <img className="hashi-splash-logo" src={logo} alt="" onError={e => { e.currentTarget.hidden = true }} />}
      <strong>{game.name}</strong>
      <span>H A S H I</span>
    </div>
  </div>
  return { splash, launch, pending }
}
