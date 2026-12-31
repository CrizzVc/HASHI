import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { useLaunchSplash } from '../src/renderer/src/components/LaunchSplash'
import { useGameMusic } from '../src/renderer/src/hooks/useGameMusic'
import StoreSettings from '../src/renderer/src/components/StoreSettings'

const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const check = (condition, message) => { if (!condition) throw Error(message) }
let launch, imported
let plays = 0, stops = 0
document.hasFocus = () => true
Object.defineProperty(document, 'hidden', { value: false })
window.Audio = class {
  play() { plays++; return Promise.resolve() }
  pause() { stops++ }
  load() {}
  removeAttribute() {}
}
const game = { id: 'xbox-example', exePath: 'example', name: 'Example' }
window.api = {
  epicAccount: async () => null,
  epicState: async () => ({ options: { detectLocal: true, importInstalled: true } }),
  linkEpic: async () => ({ id: 'fake', name: 'Fixture' }),
  unlinkEpic: async () => null,
  setEpicOptions: async next => next,
  syncEpic: async () => ({ games: [], report: { lastSync: new Date().toISOString(), found: 3, imported: 0, updated: 0, skipped: 3, warnings: [] } }),
  scanStore: async () => [game, { id: 'other', exePath: 'existing' }] }
localStorage.setItem('hashi.gameMusic.v1', JSON.stringify({
  tracks: [{ id: 'sample', url: 'mock' }], volume: 20, enabled: true, assignments: { test: 'sample' }
}))

function Fixture({ target }) {
  const state = useLaunchSplash()
  launch = state.launch
  useGameMusic(target)
  return <>{state.splash}<StoreSettings es games={[{ id: 'local', exePath: 'existing' }]} add={items => { imported = items }} /></>
}

window.finished = (async () => {
  const root = createRoot(document.body)
  const render = target => flushSync(() => root.render(<Fixture target={target} />))
  render('test')
  await wait(80)
  render(null)
  await wait(400)
  check(plays === 0, 'Brief focus should not play')
  render('test')
  await wait(500)
  check(plays === 1, 'Focused game should play')
  render(null)
  check(stops >= 2, 'Audio must pause')
  const click = text => Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes(text)).click()
  click('Vincular cuenta')
  await wait(80)
  check(document.body.textContent.includes('Fixture'), 'Profile must be visible')
  click('Sincronizar biblioteca')
  await wait(80)
  check(document.body.textContent.includes('Encontrados 3'), 'Sync result')
  click('Importar juegos no instalados')
  await wait(80)
  check(document.body.textContent.includes('Elegir catálogo JSON'), 'JSON option')
  click('Desvincular')
  await wait(80)
  check(!document.body.textContent.includes('Fixture'), 'Unlink')
  click('Buscar en Microsoft')
  await wait(100)
  click('Importar ·')
  check(imported.length === 1 && imported[0].id === game.id, 'Duplicate game detected')
  let calls = 0
  const started = performance.now()
  const run = async () => {
    calls++
    const scene = document.querySelector('.hashi-splash-scene')
    check(scene && getComputedStyle(scene).opacity === '0', 'Game should launch at black')
  }
  const first = launch(game, run)
  await launch(game, run)
  await wait(500)
  const scene = document.querySelector('.hashi-splash-scene')
  const style = getComputedStyle(scene)
  check(style.opacity === '1', 'Splash must be visible: ' + [style.opacity, style.animationName, scene.getAnimations()[0]?.currentTime])
  await first
  const elapsed = performance.now() - started
  check(calls === 1 && elapsed >= 1500 && elapsed < 2400, 'Launch sequence or timing failed')
  root.unmount()
  return 'OK: music focus / pause, store import, splash and single launch after ' + Math.round(elapsed) + 'ms'
})()
