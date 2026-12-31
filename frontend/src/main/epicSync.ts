import { dialog, ipcMain, app, safeStorage, BrowserWindow } from 'electron'
import { join, parse } from 'node:path'
import { readFileSync, writeFileSync, renameSync, rmSync, promises as fs } from 'node:fs'
import { randomUUID, createHash } from 'node:crypto'
import { authorizeEpic, redirect } from './epicLink'
import { atomicWrite, EpicAccount } from './epicAccount'
import { epicAppName, mergeEpic, parseCatalog } from './epicCatalog'
import { epicInventory } from './storeGames'

const defaults: EpicOptions = {
  importInstalled: true,
  importUninstalled: false,
  autoSync: false,
  updateMetadata: true,
  detectLocal: true
}

function validate(value: unknown): EpicOptions {
  if (
    !value ||
    typeof value !== 'object' ||
    Object.keys(value).length !== Object.keys(defaults).length ||
    Object.keys(defaults).some(
      (key) => typeof (value as Record<string, unknown>)[key] !== 'boolean'
    )
  )
    throw Error('EPIC_SETTINGS')
  return value as EpicOptions
}

function readGames(path: string): EpicEntry[] {
  try {
    const games = JSON.parse(readFileSync(path, 'utf8'))
    if (
      !Array.isArray(games) ||
      games.some((g) => typeof g?.id !== 'string' || typeof g.exePath !== 'string')
    )
      throw Error()
    return games
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw Error('EPIC_SAVE')
  }
}

export function epicUnavailable(path: string, id: string): boolean {
  try {
    const game = readGames(path).find((g) => g.id === id)
    return game?.source === 'epic' && game.isInstalled === false
  } catch {
    return true
  }
}

export function registerEpic(
  window: () => BrowserWindow | null,
  path: string,
  renderer: string
): void {
  const root = app.getPath('userData')
  const folder = join(
    app.getPath('appData'),
    '.eas-profiles',
    createHash('sha256').update(root).digest('hex')
  )
  const client = process.env.HASHI_EPIC_CLIENT_ID?.trim()
  const secret = process.env.HASHI_EPIC_CLIENT_SECRET?.trim()
  const deployment = process.env.HASHI_EPIC_DEPLOYMENT_ID?.trim()
  // Evita que los juegos y otros procesos iniciados después hereden el secreto.
  delete process.env.HASHI_EPIC_CLIENT_SECRET
  const missingConfig = [
    ...(!client ? ['Client ID'] : []),
    ...(!secret ? ['Client Secret'] : []),
    ...(!deployment ? ['Deployment ID'] : [])
  ]
  const account = new EpicAccount(
    join(folder, 'session.bin'),
    safeStorage,
    {
      client, secret, deployment, redirect
    },
    authorizeEpic
  )
  const settings = join(root, 'epic-options.json')
  const cache = join(root, 'epic-metadata.json')
  const last = join(root, 'epic-report.json')
  let syncing = false

  function options(): EpicOptions {
    try {
      return validate(JSON.parse(readFileSync(settings, 'utf8')))
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return defaults
      throw Error('EPIC_SETTINGS')
    }
  }
  function state(): EpicState {
    let report = null
    try {
      report = JSON.parse(readFileSync(last, 'utf8'))
    } catch {
      /* primer inicio */
    }
    return { options: options(), report, syncing, missingConfig }
  }
  async function sync(mode: unknown): Promise<EpicSyncResult | null> {
    if (syncing) throw Error('EPIC_PENDING')
    const opts = options()
    if (mode === 'startup' && !opts.autoSync) return null
    if (mode !== 'startup' && mode !== 'manual' && mode !== 'file') throw Error('EPIC_SETTINGS')
    syncing = true
    try {
      const warnings: string[] = []
      let catalog: EpicEntry[] = []
      if (mode === 'file') {
        if (!opts.importUninstalled) throw Error('EPIC_SETTINGS')
        const selected = await dialog.showOpenDialog({
          properties: ['openFile'],
          filters: [{ name: 'JSON', extensions: ['json'] }]
        })
        if (selected.canceled) return null
        try {
          const file = selected.filePaths[0]
          if ((await fs.stat(file)).size > 32 * 1024 * 1024) throw Error()
          catalog = parseCatalog(
            JSON.parse((await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, ''))
          )
        } catch {
          throw Error('EPIC_CATALOG')
        }
        if (!catalog.length) throw Error('EPIC_EMPTY')
        await atomicWrite(cache, JSON.stringify(catalog))
      } else if (opts.importUninstalled) {
        try {
          const parsed = JSON.parse(await fs.readFile(cache, 'utf8'))
          if (
            !Array.isArray(parsed) ||
            parsed.some(
              (g) => typeof g?.appName !== 'string' || g.exePath !== '' || g.isInstalled !== false
            )
          )
            throw Error()
          catalog = parsed
        } catch {
          warnings.push('EPIC_CATALOG')
        }
      }
      const local = opts.detectLocal ? await epicInventory() : null
      if (local) warnings.push(...local.warnings)
      const missing = new Set<string>()
      if (local?.complete) {
        const found = new Set(local.games.map((g) => g.appName))
        for (const g of readGames(path)) {
          const name = g.appName || epicAppName(g.exePath)
          if (!name || found.has(name) || local.listed.has(name) || !g.executable) continue
          try {
            await fs.access(g.executable)
          } catch (err) {
            if ((err as NodeJS.ErrnoException).code !== 'ENOENT') continue
            try {
              await fs.access(parse(g.executable).root)
              missing.add(name)
            } catch {
              warnings.push('EPIC_MANIFEST')
            }
          }
        }
      }
      // Releer justo antes de guardar para conservar cambios durante el escaneo.
      const result = mergeEpic(readGames(path), local?.games || [], catalog, missing, opts)
      const { report } = result
      if (!report.found) warnings.push('EPIC_EMPTY')
      report.warnings = [...new Set(warnings)]
      if (report.imported || report.updated) {
        const temp = path + '.' + randomUUID()
        try {
          writeFileSync(temp, JSON.stringify(result.games, null, 2), { flag: 'wx' })
          renameSync(temp, path)
        } catch {
          rmSync(temp, { force: true })
          throw Error('EPIC_SAVE')
        }
      }
      try {
        writeFileSync(last, JSON.stringify(report))
      } catch {
        report.warnings.push('EPIC_SAVE')
      }
      return result
    } finally {
      syncing = false
    }
  }
  function handle(channel: string, fn: (arg: unknown) => unknown): void {
    ipcMain.handle('epic:' + channel, async (event, arg) => {
      const contents = window()?.webContents
      if (!contents || event.sender !== contents || event.senderFrame !== contents.mainFrame)
        throw Error('EPIC_DENIED')
      const current = new URL(contents.getURL())
      const trusted = new URL(renderer)
      if (
        current.protocol !== trusted.protocol ||
        current.host !== trusted.host ||
        (trusted.protocol === 'file:' && current.pathname !== trusted.pathname)
      )
        throw Error('EPIC_DENIED')
      try {
        return await fn(arg)
      } catch (err) {
        const code = err instanceof Error ? err.message : ''
        throw Error(/^EPIC_[A-Z_]+$/.test(code) ? code : 'EPIC_RESPONSE')
      }
    })
  }
  handle('get-account-status', () => account.run('status'))
  handle('login', () => account.run('login'))
  handle('logout', () => account.run('logout'))
  handle('get-sync-status', state)
  handle('get-library-settings', options)
  handle('update-library-settings', async (value) => {
    const next = validate(value)
    if (syncing) throw Error('EPIC_PENDING')
    await atomicWrite(settings, JSON.stringify(next))
    return next
  })
  handle('sync-library', sync)
}
