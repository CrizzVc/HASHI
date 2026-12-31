import { win32 } from 'node:path'

const clean = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')
const image = (url: unknown): string =>
  /^https:\/\/[^/\s]+\/\S+$/i.test(clean(url)) ? clean(url) : ''
export function epicAppName(path: string): string {
  const part = /^com\.epicgames\.launcher:\/\/apps\/([^?]+)/i.exec(path)?.[1]
  if (!part) return ''
  try {
    return decodeURIComponent(part).split(':').pop() || ''
  } catch {
    return ''
  }
}

// Formato de intercambio local de HASHI. No se considera una prueba de propiedad.
export function parseCatalog(input: unknown): EpicEntry[] {
  if (!Array.isArray(input)) throw Error('EPIC_CATALOG')
  const entries = new Map<string, EpicEntry>()
  for (const row of input) {
    const a = row?.asset
    const c = row?.catalog
    const appName = clean(a?.appName)
    const namespace = clean(a?.namespace)
    const catalogItemId = clean(a?.catalogItemId)
    if (
      !appName ||
      !namespace ||
      !catalogItemId ||
      !c ||
      !Array.isArray(c.categories) ||
      !clean(c.title) ||
      (c.id && c.id !== catalogItemId) ||
      (c.namespace && c.namespace !== namespace)
    ) {
      throw Error('EPIC_CATALOG')
    }
    const types = new Set(c.categories.map((v: { path: string }) => clean(v?.path).toLowerCase()))
    if (
      namespace === 'ue' ||
      a.sandboxType === 'PRIVATE' ||
      !types.has('applications') ||
      ((c.mainGameItem || types.has('addons')) && !types.has('addons/launchable')) ||
      ['digitalextras', 'plugins', 'plugins/engine', 'tools', 'editors', 'applications/tools'].some(
        (t) => types.has(t)
      ) ||
      c.customAttributes?.ThirdPartyManagedApp ||
      c.customAttributes?.partnerLinkType
    )
      continue
    const images = Array.isArray(c.keyImages) ? c.keyImages : []
    const get = (type: string): string =>
      image(images.find((v: { type: string }) => v?.type === type)?.url)
    entries.set(appName, {
      id: 'epic-' + appName,
      appName,
      namespace,
      catalogItemId,
      sandboxType: clean(a.sandboxType),
      name: clean(c.title),
      description: clean(c.description),
      releaseDate: clean(c.releaseDate),
      gridImageUrl: get('DieselGameBoxTall') || get('OfferImageTall') || image(c.cover),
      heroImageUrl: get('DieselGameBox') || get('OfferImageWide') || image(c.background),
      exePath: '',
      isInstalled: false
    })
  }
  return [...entries.values()]
}

function normalize(path: string): string {
  return path ? win32.normalize(path).toLowerCase() : ''
}

export function mergeEpic(
  games: EpicEntry[],
  installed: EpicEntry[],
  catalog: EpicEntry[],
  missing: Set<string>,
  options: EpicOptions,
  now = new Date().toISOString()
): EpicSyncResult {
  const result = games.slice()
  const report: EpicReport = {
    found: 0,
    imported: 0,
    updated: 0,
    skipped: 0,
    warnings: [],
    lastSync: now
  }
  const byApp = new Map<string, number>()
  const byPath = new Map<string, number>()
  const byCatalog = new Map<string, number>()
  const keys = new Set<string>()
  const catalogKey = (g: EpicEntry): string => JSON.stringify([g.namespace, g.catalogItemId])
  function index(g: EpicEntry, i: number): void {
    keys.add(g.id)
    if (
      g.isSteam ||
      g.steamAppId ||
      /^(steam|xbox)-/.test(g.id) ||
      (g.source && g.source !== 'epic' && g.source !== 'manual')
    )
      return
    const app =
      g.appName || epicAppName(g.exePath) || (g.id.startsWith('epic-') ? g.id.slice(5) : '')
    if (app) byApp.set(app, i)
    if (g.namespace && g.catalogItemId) byCatalog.set(catalogKey(g), i)
    if (g.exePath && !app) byPath.set(normalize(g.exePath), i)
  }
  games.forEach(index)
  const rows = new Map<string, EpicEntry>()
  for (const entry of catalog) if (entry.appName) rows.set(entry.appName, entry)
  for (const entry of installed) {
    if (entry.appName) rows.set(entry.appName, { ...rows.get(entry.appName), ...entry })
  }
  report.found = rows.size
  for (const app of missing) {
    const i = byApp.get(app)
    if (i !== undefined && !rows.has(app))
      rows.set(app, { ...games[i], appName: app, isInstalled: false })
  }
  for (const [app, row] of rows) {
    const idx =
      byApp.get(app) ??
      (row.namespace && row.catalogItemId ? byCatalog.get(catalogKey(row)) : undefined) ??
      (row.executable ? byPath.get(normalize(row.executable)) : undefined)
    const old = idx === undefined ? undefined : result[idx]
    if (
      !old &&
      (keys.has(row.id) || !(row.isInstalled ? options.importInstalled : options.importUninstalled))
    ) {
      report.skipped++
      continue
    }
    const local = row.isInstalled === true
    const current: EpicEntry = old
      ? { ...old }
      : {
          id: row.id,
          name: row.name,
          exePath: row.exePath,
          createdAt: now,
          lastPlayed: null,
          playtimeMinutes: 0,
          iconDataUrl: null,
          color: '#506483'
        }
    const manual = !!old?.exePath && !epicAppName(old.exePath)
    current.source = 'epic'
    current.platformId = 'Epic'
    current.appName = app
    current.namespace = row.namespace || old?.namespace
    current.catalogItemId = row.catalogItemId || old?.catalogItemId
    current.sandboxType = row.sandboxType || old?.sandboxType
    if (local) {
      current.installDir = row.installDir
      current.executable = row.executable
      if (!manual) current.exePath = row.exePath
    }
    current.isInstalled =
      local || (!missing.has(app) && !!old && (old.isInstalled ?? !!old.exePath))
    if (!old || options.updateMetadata) {
      const metadata = { ...old?.epicMetadata }
      for (const field of [
        'name',
        'description',
        'releaseDate',
        'gridImageUrl',
        'heroImageUrl'
      ] as const) {
        const value = row[field]
        if (value && (!old || !current[field] || current[field] === metadata[field])) {
          current[field] = value
          metadata[field] = value
        }
      }
      current.epicMetadata = metadata
    }
    if (!old || idx === undefined) {
      current.lastSyncedAt = now
      index(current, result.length)
      result.push(current)
      report.imported++
    } else if (JSON.stringify(current) !== JSON.stringify(old)) {
      current.lastSyncedAt = now
      result[idx] = current
      report.updated++
    } else report.skipped++
  }
  return { games: result, report }
}
